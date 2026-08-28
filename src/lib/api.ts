import { NextResponse, type NextRequest } from "next/server";
import { z, type ZodTypeAny } from "zod";
import {
  AuthError,
  requireMinRole,
  requirePermission,
  requireSession,
  type Session,
} from "@/lib/auth";
import type { Permission, Role } from "@/lib/permissions";

/**
 * Helpers for building consistent JSON API route handlers with baked-in auth
 * enforcement. Feature route handlers should compose these instead of
 * re-implementing auth logic.
 */

export type ApiHandler<Ctx = unknown> = (
  req: NextRequest,
  ctx: Ctx,
) => Promise<Response> | Response;

export type AuthedApiHandler<Ctx = unknown> = (
  req: NextRequest,
  ctx: Ctx & { session: Session },
) => Promise<Response> | Response;

/** Standard JSON error responses. */
export function jsonError(
  status: number,
  message: string,
  extra?: Record<string, unknown>,
): NextResponse {
  return NextResponse.json({ error: { message, ...extra } }, { status });
}

export function jsonOk<T extends object>(data: T, status = 200): NextResponse {
  return NextResponse.json(data, { status });
}

/**
 * Wrap a route handler so it always returns JSON errors — the outer boundary
 * for any auth / validation / runtime failures.
 */
export function withApi<Ctx>(handler: ApiHandler<Ctx>): ApiHandler<Ctx> {
  return async (req, ctx) => {
    try {
      return await handler(req, ctx);
    } catch (err) {
      if (err instanceof AuthError) {
        return jsonError(err.code === "UNAUTHENTICATED" ? 401 : 403, err.message);
      }
      if (err instanceof z.ZodError) {
        return jsonError(400, "Invalid request", { issues: err.issues });
      }
      console.error("[api:error]", err);
      const message =
        process.env.NODE_ENV === "production"
          ? "Internal server error"
          : err instanceof Error
            ? err.message
            : "Internal server error";
      return jsonError(500, message);
    }
  };
}

/** Require an authenticated session. Returns 401 JSON when signed out. */
export function withAuth<Ctx>(handler: AuthedApiHandler<Ctx>): ApiHandler<Ctx> {
  return withApi(async (req, ctx) => {
    const session = await requireSession({ mode: "throw" });
    return handler(req, { ...(ctx as Ctx), session });
  });
}

/** Require the user to have at least `min` role. Returns 401/403 on failure. */
export function withMinRole<Ctx>(
  min: Role,
  handler: AuthedApiHandler<Ctx>,
): ApiHandler<Ctx> {
  return withApi(async (req, ctx) => {
    const session = await requireMinRole(min, { mode: "throw" });
    return handler(req, { ...(ctx as Ctx), session });
  });
}

/** Require a specific permission from the permissions matrix. */
export function withPermission<Ctx>(
  permission: Permission,
  handler: AuthedApiHandler<Ctx>,
): ApiHandler<Ctx> {
  return withApi(async (req, ctx) => {
    const session = await requirePermission(permission, { mode: "throw" });
    return handler(req, { ...(ctx as Ctx), session });
  });
}

/**
 * Parse + validate a JSON request body against a Zod schema. Throws a ZodError
 * on failure, which `withApi` turns into a 400 response.
 */
export async function parseJson<S extends ZodTypeAny>(
  req: NextRequest,
  schema: S,
): Promise<z.infer<S>> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    throw new z.ZodError([
      {
        code: z.ZodIssueCode.custom,
        message: "Request body must be valid JSON",
        path: [],
      },
    ]);
  }
  return schema.parse(raw);
}

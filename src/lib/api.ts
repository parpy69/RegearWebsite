import { NextResponse, type NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { z, type ZodTypeAny } from "zod";
import {
  AuthError,
  requireActiveSession,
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

/** Safe-ish Prisma errors so prod stops hiding "table does not exist". */
function prismaErrorMessage(err: unknown): string | null {
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === "P2021") {
      const table =
        (typeof err.meta?.modelName === "string" && err.meta.modelName) ||
        (typeof err.meta?.table === "string" && err.meta.table) ||
        "a table";
      return `Database is missing ${table}. Run \`prisma db push\` against prod.`;
    }
    if (err.code === "P2022") {
      return "Database is missing a column. Run `prisma db push` against prod.";
    }
    if (err.code === "P2028" || err.code === "P2034") {
      return "Database transaction failed. DATABASE_URL must be the Neon unpooled host (no -pooler).";
    }
    return err.message;
  }
  if (err instanceof Prisma.PrismaClientInitializationError) {
    return "Database connection failed.";
  }
  return null;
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
        const status =
          err.code === "UNAUTHENTICATED"
            ? 401
            : err.code === "INACTIVE"
              ? 403
              : 403;
        return jsonError(status, err.message, { code: err.code });
      }
      if (err instanceof z.ZodError) {
        return jsonError(400, "Invalid request", { issues: err.issues });
      }
      console.error("[api:error]", err);
      const prismaMessage = prismaErrorMessage(err);
      const message =
        prismaMessage ??
        (process.env.NODE_ENV === "production"
          ? "Internal server error"
          : err instanceof Error
            ? err.message
            : "Internal server error");
      return jsonError(500, message);
    }
  };
}

/**
 * Require an authenticated session. Returns 401 JSON when signed out.
 *
 * ⚠ This does NOT enforce account status. It's for endpoints that must
 * remain reachable to non-ACTIVE users (e.g. `/api/auth/logout`,
 * `/api/auth/me`). For anything regear-related use `withAuth` instead —
 * it additionally requires `status === ACTIVE`.
 */
export function withSession<Ctx>(handler: AuthedApiHandler<Ctx>): ApiHandler<Ctx> {
  return withApi(async (req, ctx) => {
    const session = await requireSession({ mode: "throw" });
    return handler(req, { ...(ctx as Ctx), session });
  });
}

/**
 * Require an authenticated session AND `status === ACTIVE`. Returns 401 for
 * unauthenticated and 403 with `code: "INACTIVE"` for PENDING/SUSPENDED/etc.
 * accounts. This is the default gate for regear API routes.
 */
export function withAuth<Ctx>(handler: AuthedApiHandler<Ctx>): ApiHandler<Ctx> {
  return withApi(async (req, ctx) => {
    const session = await requireActiveSession({ mode: "throw" });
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

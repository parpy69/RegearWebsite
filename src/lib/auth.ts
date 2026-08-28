import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { UserRole, UserStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/session";
import { can, hasAtLeastRole, type Permission, type Role } from "@/lib/permissions";

/**
 * When a caller expects an authenticated session but doesn't have one, we
 * either send them straight to /login (no cookie at all) OR bounce through
 * /api/auth/logout to physically clear a stale cookie (JWT verifies but DB
 * row is gone — e.g. user was deleted by a smoke test). Skipping this second
 * path causes an infinite loop against the edge middleware which trusts the
 * JWT for its fast-path decisions.
 */
async function unauthenticatedRedirectTarget(fallback: string): Promise<string> {
  const store = await cookies();
  const hasStale = !!store.get(SESSION_COOKIE)?.value;
  if (!hasStale) return fallback;
  const next = fallback.startsWith("/") ? fallback : "/login";
  return `/api/auth/logout?next=${encodeURIComponent(next)}`;
}

/**
 * Server-side auth helpers.
 *
 * IMPORTANT: All permission checks in server code MUST go through this module.
 * Client-side gates are cosmetic only — the source of truth for what a user
 * can do is enforced here (and by the middleware for coarse route protection).
 *
 * Two orthogonal axes of access:
 *   - `role`   (MEMBER / OFFICER / ADMIN / OWNER) — what powers you have.
 *   - `status` (PENDING / ACTIVE / SUSPENDED / REMOVED / REJECTED) — whether
 *     you can use the app at all. Only ACTIVE users pass `requireActiveSession`.
 */

export interface SessionUser {
  id: string;
  albionName: string;
  role: UserRole;
  status: UserStatus;
}

export interface Session {
  user: SessionUser;
  expiresAt: Date;
}

/** Convert a user row (or selected fields) into a serialisable session user. */
export function toSessionUser(user: SessionUser): SessionUser {
  return {
    id: user.id,
    albionName: user.albionName,
    role: user.role,
    status: user.status,
  };
}

/**
 * Read the current session from the request cookies. Returns null when the
 * user is signed out, the token is invalid, expired, or the underlying user
 * no longer exists.
 *
 * Request-scoped via `React.cache` so layout + page + header share one DB
 * lookup per render (JWT still only identifies `sub`; role/status always
 * come from Postgres so admin changes apply immediately).
 */
export const getSession = cache(async (): Promise<Session | null> => {
  const store = await cookies();
  const raw = store.get(SESSION_COOKIE)?.value;
  const payload = await verifySessionToken(raw);
  if (!payload) return null;

  const user = await prisma.user.findUnique({
    where: { id: payload.sub },
    select: { id: true, albionName: true, role: true, status: true },
  });
  if (!user) return null;

  const expMs = typeof payload.exp === "number" ? payload.exp * 1000 : Date.now();
  return { user: toSessionUser(user), expiresAt: new Date(expMs) };
});


/**
 * Require an authenticated session. In a Server Component / server action /
 * route handler this will `redirect()` to /login when unauthenticated, which
 * throws internally — callers can treat it as returning `Session`.
 *
 * Pass `mode: "throw"` to get an AuthError instead of a redirect (useful for
 * API routes that should return JSON errors instead of HTML redirects).
 *
 * NOTE: This does NOT enforce account status. Signed-in but PENDING /
 * SUSPENDED / etc. users still pass. Use `requireActiveSession` (or one of
 * the `requireActive*` variants) for regear functionality.
 */
export async function requireSession(
  options: { mode?: "redirect" | "throw"; redirectTo?: string } = {},
): Promise<Session> {
  const session = await getSession();
  if (session) return session;

  if (options.mode === "throw") {
    throw new AuthError("Authentication required", "UNAUTHENTICATED");
  }
  const fallback = options.redirectTo ?? "/login";
  redirect(await unauthenticatedRedirectTarget(fallback));
}

/**
 * Require an authenticated session AND an ACTIVE account status. This is the
 * gate for every regear-related route. Redirects PENDING / REJECTED /
 * SUSPENDED / REMOVED users to /verify so they see why they can't get in.
 */
export async function requireActiveSession(
  options: { mode?: "redirect" | "throw" } = {},
): Promise<Session> {
  const session = await requireSession(options);
  if (session.user.status !== "ACTIVE") {
    if (options.mode === "throw") {
      throw new AuthError("Account not active", "INACTIVE");
    }
    redirect("/verify");
  }
  return session;
}

/** Require the current user to have `role` (or one of the listed roles). */
export async function requireRole(
  role: Role | Role[],
  options: { mode?: "redirect" | "throw" } = {},
): Promise<Session> {
  const session = await requireActiveSession(options);
  const allowed = Array.isArray(role) ? role : [role];
  if (!allowed.includes(session.user.role)) {
    if (options.mode === "throw") {
      throw new AuthError("Forbidden", "FORBIDDEN");
    }
    redirect("/forbidden");
  }
  return session;
}

/** Require the current user to have at least this role in the hierarchy. */
export async function requireMinRole(
  min: Role,
  options: { mode?: "redirect" | "throw" } = {},
): Promise<Session> {
  const session = await requireActiveSession(options);
  if (!hasAtLeastRole(session.user.role, min)) {
    if (options.mode === "throw") {
      throw new AuthError("Forbidden", "FORBIDDEN");
    }
    redirect("/forbidden");
  }
  return session;
}

/** Require a specific permission (from the permissions matrix). */
export async function requirePermission(
  permission: Permission,
  options: { mode?: "redirect" | "throw" } = {},
): Promise<Session> {
  const session = await requireActiveSession(options);
  if (!can(session.user.role, permission)) {
    if (options.mode === "throw") {
      throw new AuthError("Forbidden", "FORBIDDEN");
    }
    redirect("/forbidden");
  }
  return session;
}

export type AuthErrorCode = "UNAUTHENTICATED" | "FORBIDDEN" | "INACTIVE";

export class AuthError extends Error {
  code: AuthErrorCode;
  constructor(message: string, code: AuthErrorCode) {
    super(message);
    this.name = "AuthError";
    this.code = code;
  }
}

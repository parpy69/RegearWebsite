import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { User, UserRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/session";
import { can, hasAtLeastRole, type Permission, type Role } from "@/lib/permissions";

/**
 * Server-side auth helpers.
 *
 * IMPORTANT: All permission checks in server code MUST go through this module.
 * Client-side gates are cosmetic only — the source of truth for what a user
 * can do is enforced here (and by the middleware for coarse route protection).
 */

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  albionName: string;
  role: UserRole;
}

export interface Session {
  user: SessionUser;
  expiresAt: Date;
}

/** Convert a Prisma `User` row into a serialisable session user. */
export function toSessionUser(user: User): SessionUser {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    albionName: user.albionName,
    role: user.role,
  };
}

/**
 * Read the current session from the request cookies. Returns null when the
 * user is signed out, the token is invalid, expired, or the underlying user
 * no longer exists.
 *
 * Note: This deliberately re-fetches the user row on every call so role
 * changes (e.g. an admin promoting/demoting someone) take effect immediately
 * — the JWT is only used to identify who's asking, not what they can do.
 */
export async function getSession(): Promise<Session | null> {
  const store = await cookies();
  const raw = store.get(SESSION_COOKIE)?.value;
  const payload = await verifySessionToken(raw);
  if (!payload) return null;

  const user = await prisma.user.findUnique({ where: { id: payload.sub } });
  if (!user) return null;

  const expMs = typeof payload.exp === "number" ? payload.exp * 1000 : Date.now();
  return { user: toSessionUser(user), expiresAt: new Date(expMs) };
}

/**
 * Require an authenticated session. In a Server Component / server action /
 * route handler this will `redirect()` to /login when unauthenticated, which
 * throws internally — callers can treat it as returning `Session`.
 *
 * Pass `mode: "throw"` to get an AuthError instead of a redirect (useful for
 * API routes that should return JSON errors instead of HTML redirects).
 */
export async function requireSession(
  options: { mode?: "redirect" | "throw"; redirectTo?: string } = {},
): Promise<Session> {
  const session = await getSession();
  if (session) return session;

  if (options.mode === "throw") {
    throw new AuthError("Authentication required", "UNAUTHENTICATED");
  }
  const target = options.redirectTo ?? "/login";
  redirect(target);
}

/** Require the current user to have `role` (or one of the listed roles). */
export async function requireRole(
  role: Role | Role[],
  options: { mode?: "redirect" | "throw" } = {},
): Promise<Session> {
  const session = await requireSession(options);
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
  const session = await requireSession(options);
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
  const session = await requireSession(options);
  if (!can(session.user.role, permission)) {
    if (options.mode === "throw") {
      throw new AuthError("Forbidden", "FORBIDDEN");
    }
    redirect("/forbidden");
  }
  return session;
}

export type AuthErrorCode = "UNAUTHENTICATED" | "FORBIDDEN";

export class AuthError extends Error {
  code: AuthErrorCode;
  constructor(message: string, code: AuthErrorCode) {
    super(message);
    this.name = "AuthError";
    this.code = code;
  }
}

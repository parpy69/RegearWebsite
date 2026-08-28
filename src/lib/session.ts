import { SignJWT, jwtVerify, type JWTPayload } from "jose";
import type { UserRole } from "@prisma/client";

/** Cookie name used to store the session JWT. */
export const SESSION_COOKIE = "regear_session";

/** Payload embedded in the session JWT. Kept minimal so it fits in one cookie. */
export interface SessionTokenPayload extends JWTPayload {
  sub: string; // user id
  role: UserRole;
  albionName: string;
}

function getSecret(secret?: string): Uint8Array {
  const value = secret ?? process.env.AUTH_SECRET;
  if (!value || value.length < 16) {
    throw new Error("AUTH_SECRET is missing or too short (>=16 chars required)");
  }
  return new TextEncoder().encode(value);
}

/**
 * Sign a session token for the given user.
 * `maxAgeSeconds` and `secret` are injectable to make unit tests deterministic.
 */
export async function signSessionToken(
  payload: {
    userId: string;
    role: UserRole;
    albionName: string;
  },
  options: {
    maxAgeSeconds?: number;
    secret?: string;
  } = {},
): Promise<{ token: string; expiresAt: Date }> {
  const maxAge = options.maxAgeSeconds ?? readMaxAge();
  const now = Math.floor(Date.now() / 1000);
  const exp = now + maxAge;

  const token = await new SignJWT({
    role: payload.role,
    albionName: payload.albionName,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(payload.userId)
    .setIssuedAt(now)
    .setExpirationTime(exp)
    .setIssuer("regear")
    .sign(getSecret(options.secret));

  return { token, expiresAt: new Date(exp * 1000) };
}

/** Verify a session JWT. Returns null when invalid/expired/tampered. */
export async function verifySessionToken(
  token: string | undefined | null,
  options: { secret?: string } = {},
): Promise<SessionTokenPayload | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, getSecret(options.secret), {
      issuer: "regear",
      algorithms: ["HS256"],
    });
    if (
      typeof payload.sub !== "string" ||
      typeof payload.role !== "string" ||
      typeof payload.albionName !== "string"
    ) {
      return null;
    }
    return payload as SessionTokenPayload;
  } catch {
    return null;
  }
}

function readMaxAge(): number {
  const raw = process.env.SESSION_MAX_AGE;
  const parsed = raw ? Number.parseInt(raw, 10) : NaN;
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 60 * 60 * 24 * 7;
}

export function cookieOptions(maxAgeSeconds: number) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: maxAgeSeconds,
  };
}

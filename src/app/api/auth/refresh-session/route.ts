import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  SESSION_COOKIE,
  cookieOptions,
  signSessionToken,
  verifySessionToken,
} from "@/lib/session";
import { jsonError, jsonOk, withApi } from "@/lib/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function safeNext(raw: string | null): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) return "/regear";
  return raw;
}

/**
 * Re-issue the session cookie from the live DB row.
 *
 * Needed after an admin approves / changes role while the user still holds
 * a JWT minted at register/login time (status=PENDING, role=MEMBER).
 *
 *   POST → JSON { ok: true }  (used by SessionSync client)
 *   GET  → 307 redirect to ?next=  (used by /verify when already ACTIVE)
 */
async function refresh(req: NextRequest) {
  const token = req.cookies.get(SESSION_COOKIE)?.value;
  const payload = await verifySessionToken(token);
  if (!payload) {
    return { error: jsonError(401, "Not signed in") as NextResponse, jar: null };
  }

  const user = await prisma.user.findUnique({ where: { id: payload.sub } });
  if (!user) {
    return { error: jsonError(401, "Not signed in") as NextResponse, jar: null };
  }

  const { token: fresh, expiresAt } = await signSessionToken({
    userId: user.id,
    role: user.role,
    status: user.status,
    albionName: user.albionName,
  });
  const maxAge = Math.max(
    1,
    Math.floor((expiresAt.getTime() - Date.now()) / 1000),
  );

  return {
    error: null,
    jar: { token: fresh, maxAge, user },
  };
}

export const POST = withApi(async (req) => {
  const result = await refresh(req);
  if (result.error) return result.error;
  const res = jsonOk({ ok: true, user: {
    id: result.jar!.user.id,
    albionName: result.jar!.user.albionName,
    role: result.jar!.user.role,
    status: result.jar!.user.status,
  }});
  res.cookies.set(
    SESSION_COOKIE,
    result.jar!.token,
    cookieOptions(result.jar!.maxAge),
  );
  return res;
});

export const GET = withApi(async (req) => {
  const result = await refresh(req);
  if (result.error) {
    const login = new URL("/login", req.url);
    return NextResponse.redirect(login, 307);
  }
  const next = safeNext(req.nextUrl.searchParams.get("next"));
  const dest = new URL(next, req.url);
  const res = NextResponse.redirect(dest, 307);
  res.cookies.set(
    SESSION_COOKIE,
    result.jar!.token,
    cookieOptions(result.jar!.maxAge),
  );
  return res;
});

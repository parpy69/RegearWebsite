import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, cookieOptions } from "@/lib/session";
import { jsonOk, withApi } from "@/lib/api";

export const runtime = "nodejs";

function clearedCookie() {
  return { ...cookieOptions(0), maxAge: 0 };
}

/**
 * Logout endpoint — supports both:
 *
 *   - `POST` from the sign-out button, returns `{ ok: true }` JSON.
 *   - `GET  /api/auth/logout?next=/login` from a server-side `redirect()` in
 *     `requireSession`, when we detect a stale JWT (valid signature, DB user
 *     gone). Clears the cookie and 307s to `next`, breaking the redirect loop
 *     the browser would otherwise get into between the middleware (JWT valid
 *     → treat as signed in) and the page (`getSession` returns null → send
 *     me to /login).
 */
export const POST = withApi(async () => {
  const store = await cookies();
  store.set(SESSION_COOKIE, "", clearedCookie());
  return jsonOk({ ok: true });
});

export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const rawNext = url.searchParams.get("next") ?? "/login";
  // Only allow same-origin paths as redirect targets — refuse anything
  // starting with `//` or a protocol so we're not an open redirector.
  const safeNext =
    rawNext.startsWith("/") && !rawNext.startsWith("//") ? rawNext : "/login";

  const dest = new URL(safeNext, url);
  const res = NextResponse.redirect(dest, 307);
  res.cookies.set(SESSION_COOKIE, "", clearedCookie());
  return res;
}

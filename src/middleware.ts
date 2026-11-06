import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/session";
import { isThreadCategorySlug } from "@/lib/category-seeds";
import { todayYmd } from "@/lib/date";

/**
 * Edge middleware — coarse auth presence + URL normalisation.
 *
 * Intentionally does NOT gate on JWT `status` / `role`. Those claims go stale
 * the moment an admin approves someone or changes their role; trusting them
 * here caused an infinite /verify ↔ /regear redirect loop (and the
 * "Preparing regear" flicker). Authoritative checks live in
 * `requireActiveSession` / `requireMinRole`, which always re-read the DB.
 *
 * What this still does:
 *   - Unauthenticated users on protected routes → /login
 *   - Signed-in users on /login|/register → /regear (pages bounce inactive
 *     users to /verify via requireActiveSession)
 *   - `/regear/<known-slug>` → 307 to today's canonical URL (real HTTP
 *     redirect before streaming starts)
 */

const protectedPrefixes = [
  "/dashboard",
  "/submit",
  "/submissions",
  "/regear",
  "/overview",
  "/bracket",
  "/comps",
  "/officer",
  "/admin",
  "/verify",
] as const;

const authPages = new Set(["/login", "/register", "/forgot"]);

function isProtected(pathname: string): boolean {
  return protectedPrefixes.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`),
  );
}

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  const token = req.cookies.get(SESSION_COOKIE)?.value;
  const session = await verifySessionToken(token);

  if (session && authPages.has(pathname)) {
    const url = req.nextUrl.clone();
    // Always send to /regear — if they're still PENDING, the page's
    // requireActiveSession will bounce them to /verify with a fresh DB read.
    // Avoids using a stale JWT status claim here.
    url.pathname = "/regear";
    url.search = "";
    return NextResponse.redirect(url);
  }

  if (isProtected(pathname) && !session) {
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }

  // /regear/<slug>  →  /regear/<slug>/<today>  (real HTTP 307)
  const dateless = /^\/regear\/([^/]+)\/?$/.exec(pathname);
  if (dateless) {
    const slug = dateless[1];
    if (isThreadCategorySlug(slug)) {
      const today = todayYmd(process.env.GUILD_TIMEZONE ?? "UTC");
      const url = req.nextUrl.clone();
      url.pathname = `/regear/${slug}/${today}`;
      url.search = "";
      return NextResponse.redirect(url);
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/((?!api|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};

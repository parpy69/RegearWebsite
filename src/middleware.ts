import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/session";
import { hasAtLeastRole, type Role } from "@/lib/permissions";
import { isKnownCategorySlug } from "@/lib/category-seeds";
import { todayYmd } from "@/lib/date";

/**
 * Edge middleware — first layer of route protection AND URL normalisation.
 *
 * Auth gating (authoritative check is still server-side in route handlers /
 * layouts via `requireSession` etc.):
 *   - Unauthenticated users hitting a protected route → /login.
 *   - Insufficient role → /forbidden.
 *   - Signed-in users on /login|/register → /regear.
 *
 * URL normalisation for /regear:
 *   - `/regear/<known-slug>` → 307 redirect to today's canonical URL. Runs
 *     BEFORE the async (app) layout starts streaming, so we get a real HTTP
 *     redirect instead of Next's <meta refresh> fallback.
 *
 * Invalid slugs / dates are handled server-side in the page via `notFound()`.
 * Because the parent async layout has already started streaming by then, the
 * response is 200 with the not-found body inline — same page users see for a
 * real 404, just without the status header. Acceptable trade-off for an
 * internal tool (robots are already excluded via metadata).
 */

interface RouteGuard {
  match: (pathname: string) => boolean;
  minRole?: Role;
}

const guards: RouteGuard[] = [
  { match: (p) => p === "/dashboard" || p.startsWith("/dashboard/") },
  { match: (p) => p === "/submit" || p.startsWith("/submit/") },
  { match: (p) => p === "/submissions" || p.startsWith("/submissions/") },
  { match: (p) => p === "/regear" || p.startsWith("/regear/") },
  { match: (p) => p === "/officer" || p.startsWith("/officer/"), minRole: "OFFICER" },
  { match: (p) => p === "/admin" || p.startsWith("/admin/"), minRole: "ADMIN" },
];

const authPages = new Set(["/login", "/register"]);

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  const token = req.cookies.get(SESSION_COOKIE)?.value;
  const session = await verifySessionToken(token);

  // Signed-in users don't need the auth pages.
  if (session && authPages.has(pathname)) {
    const url = req.nextUrl.clone();
    url.pathname = "/regear";
    url.search = "";
    return NextResponse.redirect(url);
  }

  // Auth guard first — no point normalising /regear URLs if the user
  // can't reach them.
  const guard = guards.find((g) => g.match(pathname));
  if (guard) {
    if (!session) {
      const url = req.nextUrl.clone();
      url.pathname = "/login";
      url.searchParams.set("next", pathname);
      return NextResponse.redirect(url);
    }
    if (guard.minRole && !hasAtLeastRole(session.role, guard.minRole)) {
      const url = req.nextUrl.clone();
      url.pathname = "/forbidden";
      url.search = "";
      return NextResponse.redirect(url);
    }
  }

  // /regear/<slug>  →  /regear/<slug>/<today>  (real HTTP 307)
  const dateless = /^\/regear\/([^\/]+)\/?$/.exec(pathname);
  if (dateless) {
    const slug = dateless[1];
    if (isKnownCategorySlug(slug)) {
      const today = todayYmd(process.env.GUILD_TIMEZONE ?? "UTC");
      const url = req.nextUrl.clone();
      url.pathname = `/regear/${slug}/${today}`;
      url.search = "";
      return NextResponse.redirect(url);
    }
    // Unknown slug falls through to the page, which renders notFound().
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    // Skip Next internals, static files, and API routes (API auth is enforced
    // per-route with `withAuth`/`withMinRole`, which returns JSON errors).
    "/((?!api|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};

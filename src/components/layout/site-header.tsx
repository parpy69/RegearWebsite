import Link from "next/link";
import { UserRole } from "@prisma/client";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { countUnseenDashboardReviews } from "@/lib/dashboard-notifications";
import { primaryNav, officerNav, type NavItem } from "@/lib/nav";
import { Brand } from "./brand";
import { NavLink } from "./nav-link";
import { MobileNav } from "./mobile-nav";
import { GlobalUserSearch } from "./global-user-search";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { SessionSync } from "@/components/auth/session-sync";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { hasAtLeastRole } from "@/lib/permissions";

function filterForRole(items: NavItem[], role: UserRole | null): NavItem[] {
  return items.filter((item) => {
    if (!item.roles) return true;
    if (!role) return false;
    return item.roles.includes(role);
  });
}

const REQUESTS_HREF = "/admin/requests";
const REQUESTS_COUNT_URL = "/api/admin/membership-requests/count";
const DASHBOARD_HREF = "/dashboard";
const DASHBOARD_COUNT_URL = "/api/me/dashboard-notifications";

export async function SiteHeader() {
  const session = await getSession();
  const role = session?.user.role ?? null;
  const isActive = session?.user.status === "ACTIVE";

  const primary = isActive ? filterForRole(primaryNav, role) : [];
  const officer = isActive ? filterForRole(officerNav, role) : [];
  const allHrefs = [...primary, ...officer].map((n) => n.href);

  const showRequestsBadge =
    isActive && role != null && hasAtLeastRole(role, "OFFICER");
  const isAdminStaff =
    isActive && role != null && hasAtLeastRole(role, "ADMIN");
  const showMemberSearch =
    isActive && role != null && hasAtLeastRole(role, "OFFICER");
  const pendingRequests = showRequestsBadge
    ? await Promise.all([
        isAdminStaff
          ? prisma.guildMembershipRequest.count({
              where: { status: "PENDING" },
            })
          : Promise.resolve(0),
        prisma.passwordResetRequest.count({
          where: { status: "PENDING" },
        }),
      ]).then(([membership, resets]) => membership + resets)
    : 0;

  const dashboardUnread =
    isActive && session ? await countUnseenDashboardReviews(session.user.id) : 0;

  return (
    <header className="sticky top-0 z-30 border-b border-border/70 bg-background/80 backdrop-blur">
      <SessionSync enabled={!!session} />
      <div className="mx-auto flex h-[4.25rem] w-full max-w-[96rem] items-center gap-3 px-3 sm:px-5 lg:px-8">
        {/* Left: brand + nav — can shrink / scroll; never eats the account cluster */}
        <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
          <Brand />

          <nav className="hidden min-w-0 items-center gap-0.5 overflow-x-auto md:flex lg:gap-1">
            {primary.map((item) => (
              <NavLink
                key={item.href}
                {...item}
                siblings={allHrefs}
                viewport="desktop"
                initialBadge={
                  item.href === DASHBOARD_HREF ? dashboardUnread : undefined
                }
                liveBadgeUrl={
                  item.href === DASHBOARD_HREF ? DASHBOARD_COUNT_URL : undefined
                }
              />
            ))}
            {officer.length > 0 ? (
              <div className="mx-1.5 h-6 w-px shrink-0 bg-border" aria-hidden />
            ) : null}
            {officer.map((item) => (
              <NavLink
                key={item.href}
                {...item}
                siblings={allHrefs}
                viewport="desktop"
                initialBadge={
                  item.href === REQUESTS_HREF ? pendingRequests : undefined
                }
                liveBadgeUrl={
                  item.href === REQUESTS_HREF && showRequestsBadge
                    ? REQUESTS_COUNT_URL
                    : undefined
                }
              />
            ))}
          </nav>
        </div>

        {/* Right: search + account — pinned, separated from Users */}
        <div className="flex shrink-0 items-center gap-2 border-l border-border pl-3 sm:gap-2.5 sm:pl-4">
          {showMemberSearch ? (
            <GlobalUserSearch className="hidden md:block" />
          ) : null}
          <ThemeToggle />
          {session ? (
            <div className="hidden items-center gap-2 md:flex lg:gap-3">
              <Link
                href={isActive ? "/dashboard" : "/verify"}
                className="rounded-md px-2 py-1 text-right leading-tight transition-colors hover:bg-surface-raised/60"
              >
                <div className="text-sm font-medium text-foreground">
                  {session.user.albionName}
                </div>
                <div className="text-[0.65rem] uppercase tracking-widest text-primary/80">
                  {isActive
                    ? session.user.role.toLowerCase()
                    : session.user.status.toLowerCase()}
                </div>
              </Link>
              <SignOutButton />
            </div>
          ) : (
            <Link
              href="/login"
              className="inline-flex h-9 items-center justify-center rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground shadow-glow transition-colors hover:bg-primary/90"
            >
              Sign in
            </Link>
          )}

          <MobileNav
            primary={primary}
            officer={officer}
            pendingRequests={pendingRequests}
            showRequestsBadge={showRequestsBadge}
            dashboardUnread={dashboardUnread}
            showMemberSearch={showMemberSearch}
          />
        </div>
      </div>
    </header>
  );
}

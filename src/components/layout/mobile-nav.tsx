"use client";

import { useEffect, useState } from "react";
import { Menu, X } from "lucide-react";
import type { NavItem } from "@/lib/nav";
import { NavLink } from "./nav-link";
import { GlobalUserSearch } from "./global-user-search";
import { cn } from "@/lib/utils";

const REQUESTS_HREF = "/admin/requests";
const REQUESTS_COUNT_URL = "/api/admin/membership-requests/count";
const DASHBOARD_HREF = "/dashboard";
const DASHBOARD_COUNT_URL = "/api/me/dashboard-notifications";

export function MobileNav({
  primary,
  officer,
  pendingRequests = 0,
  showRequestsBadge = false,
  dashboardUnread = 0,
  showMemberSearch = false,
}: {
  primary: NavItem[];
  officer: NavItem[];
  pendingRequests?: number;
  showRequestsBadge?: boolean;
  dashboardUnread?: number;
  showMemberSearch?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const allHrefs = [...primary, ...officer].map((n) => n.href);
  const menuBadge =
    dashboardUnread + (showRequestsBadge ? pendingRequests : 0);

  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);

  return (
    <div className="md:hidden">
      <button
        type="button"
        aria-label="Toggle menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="relative inline-flex h-10 w-10 items-center justify-center rounded-md border border-border bg-surface text-foreground hover:bg-surface-raised"
      >
        {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        {menuBadge > 0 && !open ? (
          <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[0.6rem] font-bold text-destructive-foreground">
            {menuBadge > 99 ? "99+" : menuBadge}
          </span>
        ) : null}
      </button>

      <div
        className={cn(
          "fixed inset-x-0 top-[4.25rem] z-40 origin-top border-b border-border bg-background/95 backdrop-blur transition-all",
          open
            ? "translate-y-0 opacity-100"
            : "pointer-events-none -translate-y-2 opacity-0",
        )}
      >
        <nav className="mx-auto flex max-w-7xl flex-col gap-1 px-4 py-4">
          {showMemberSearch ? (
            <div className="mb-3 px-1">
              <p className="mb-1.5 px-2 text-[0.65rem] font-semibold uppercase tracking-[0.2em] text-primary/70">
                Find member
              </p>
              <GlobalUserSearch
                className="w-full [&_input]:w-full"
                onNavigate={() => setOpen(false)}
              />
            </div>
          ) : null}
          {primary.map((item) => (
            <NavLink
              key={item.href}
              {...item}
              siblings={allHrefs}
              viewport="mobile"
              onClick={() => setOpen(false)}
              initialBadge={
                item.href === DASHBOARD_HREF ? dashboardUnread : undefined
              }
              liveBadgeUrl={
                item.href === DASHBOARD_HREF ? DASHBOARD_COUNT_URL : undefined
              }
            />
          ))}
          {officer.length > 0 ? (
            <>
              <div className="mt-3 px-3 text-[0.65rem] font-semibold uppercase tracking-[0.2em] text-primary/70">
                Officer
              </div>
              {officer.map((item) => (
                <NavLink
                  key={item.href}
                  {...item}
                  siblings={allHrefs}
                  viewport="mobile"
                  onClick={() => setOpen(false)}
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
            </>
          ) : null}
        </nav>
      </div>
    </div>
  );
}

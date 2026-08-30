"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "@/components/ui/icon";
import { cn } from "@/lib/utils";

/**
 * Match rule:
 *   - `/`       → only when pathname is exactly "/"
 *   - `/foo`    → exact "/foo" OR any subroute "/foo/…"
 *   - `siblings`→ if any sibling nav href is a longer prefix of the current
 *                 pathname, this link is NOT active. That's how we stop
 *                 `/officer` (Queue) from lighting up on `/officer/tally`.
 */
function isActive(href: string, pathname: string, siblings: readonly string[]): boolean {
  if (href === "/") return pathname === "/";
  const matches = pathname === href || pathname.startsWith(href + "/");
  if (!matches) return false;
  for (const other of siblings) {
    if (other === href) continue;
    if (other.length <= href.length) continue;
    if (pathname === other || pathname.startsWith(other + "/")) return false;
  }
  return true;
}

const POLL_MS = 15_000;

export function NavLink({
  href,
  label,
  icon,
  onClick,
  siblings = [],
  initialBadge = 0,
  liveBadgeUrl,
}: {
  href: string;
  label: string;
  icon?: IconName;
  onClick?: () => void;
  siblings?: readonly string[];
  /** SSR seed for the notification pill. */
  initialBadge?: number;
  /** When set, polls this JSON `{ count: number }` endpoint for a live badge. */
  liveBadgeUrl?: string;
}) {
  const pathname = usePathname() ?? "";
  const active = isActive(href, pathname, siblings);
  const [badge, setBadge] = useState(initialBadge);

  const refreshBadge = useCallback(async () => {
    if (!liveBadgeUrl) return;
    try {
      const res = await fetch(liveBadgeUrl, { cache: "no-store" });
      if (!res.ok) return;
      const body = (await res.json()) as { count?: number; data?: { count?: number } };
      // jsonOk wraps as { data: ... } or flat — support both
      const count =
        typeof body.count === "number"
          ? body.count
          : typeof body.data?.count === "number"
            ? body.data.count
            : null;
      if (count !== null) setBadge(count);
    } catch {
      // ignore transient network blips
    }
  }, [liveBadgeUrl]);

  useEffect(() => {
    setBadge(initialBadge);
  }, [initialBadge]);

  useEffect(() => {
    if (!liveBadgeUrl) return;

    void refreshBadge();
    const id = window.setInterval(() => void refreshBadge(), POLL_MS);

    const onFocus = () => void refreshBadge();
    const onVis = () => {
      if (document.visibilityState === "visible") void refreshBadge();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVis);

    return () => {
      window.clearInterval(id);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [liveBadgeUrl, refreshBadge]);

  // Re-check when leaving/entering the requests page (approve/reject → refresh).
  useEffect(() => {
    if (!liveBadgeUrl) return;
    void refreshBadge();
  }, [pathname, liveBadgeUrl, refreshBadge]);

  const showBadge = badge > 0;

  return (
    <Link
      href={href}
      onClick={onClick}
      className={cn(
        "group relative inline-flex shrink-0 items-center gap-1.5 rounded-md px-2 py-2 text-sm font-medium transition-colors lg:gap-2 lg:px-2.5",
        "text-muted-foreground hover:bg-surface-raised/60 hover:text-foreground",
        active && "bg-surface-raised/70 text-foreground",
      )}
    >
      {icon ? (
        <Icon
          name={icon}
          className={cn(
            "h-4 w-4 transition-colors",
            active ? "text-primary" : "text-muted-foreground group-hover:text-primary/80",
          )}
        />
      ) : null}
      <span>{label}</span>
      {showBadge ? (
        <span
          className="ml-0.5 inline-flex min-w-[1.15rem] items-center justify-center rounded-full bg-destructive px-1.5 py-0.5 text-[0.65rem] font-bold leading-none text-destructive-foreground"
          aria-label={`${badge} pending`}
        >
          {badge > 99 ? "99+" : badge}
        </span>
      ) : null}
    </Link>
  );
}

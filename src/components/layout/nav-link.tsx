"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "@/components/ui/icon";
import { useMinWidthMd } from "@/lib/use-min-width-md";
import { useVisibilityInterval } from "@/lib/use-visibility-interval";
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

/** Focus + route changes refresh instantly; this is just the idle fallback. */
const POLL_MS = 90_000;

export function NavLink({
  href,
  label,
  icon,
  onClick,
  siblings = [],
  initialBadge = 0,
  liveBadgeUrl,
  viewport,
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
  /**
   * Header and mobile menu both mount the same links. Only the copy for the
   * current viewport polls, so each badge costs one request, not two.
   */
  viewport?: "desktop" | "mobile";
}) {
  const pathname = usePathname() ?? "";
  const active = isActive(href, pathname, siblings);
  const [badge, setBadge] = useState(initialBadge);
  const isMd = useMinWidthMd();
  const onScreen =
    !viewport || (isMd !== null && isMd === (viewport === "desktop"));
  const polls = Boolean(liveBadgeUrl) && onScreen;

  const refreshBadge = useCallback(async () => {
    if (!liveBadgeUrl || !onScreen) return;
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
  }, [liveBadgeUrl, onScreen]);

  useEffect(() => {
    setBadge(initialBadge);
  }, [initialBadge]);

  useVisibilityInterval(() => void refreshBadge(), POLL_MS, polls);

  useEffect(() => {
    if (!polls) return;
    const onFocus = () => void refreshBadge();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [polls, refreshBadge]);

  // Re-check on navigation (approve/reject on the requests page → refresh).
  // The SSR seed already covers the first paint, so this skips the mount.
  const lastPath = useRef(pathname);
  useEffect(() => {
    if (!polls || lastPath.current === pathname) return;
    lastPath.current = pathname;
    void refreshBadge();
  }, [pathname, polls, refreshBadge]);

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

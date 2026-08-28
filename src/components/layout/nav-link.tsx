"use client";

import Link from "next/link";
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

export function NavLink({
  href,
  label,
  icon,
  onClick,
  siblings = [],
}: {
  href: string;
  label: string;
  icon?: IconName;
  onClick?: () => void;
  siblings?: readonly string[];
}) {
  const pathname = usePathname() ?? "";
  const active = isActive(href, pathname, siblings);

  return (
    <Link
      href={href}
      onClick={onClick}
      className={cn(
        "group inline-flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition-colors",
        "text-muted-foreground hover:text-foreground hover:bg-surface-raised/60",
        active && "text-foreground bg-surface-raised/70",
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
    </Link>
  );
}

"use client";

import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { UserStatus } from "@prisma/client";
import { cn } from "@/lib/utils";

export const USER_SORT_OPTIONS = [
  { value: "name-asc", label: "A–Z" },
  { value: "name-desc", label: "Z–A" },
  { value: "created-desc", label: "Latest → Oldest" },
  { value: "created-asc", label: "Oldest → Latest" },
] as const;

export type UserSortValue = (typeof USER_SORT_OPTIONS)[number]["value"];

export const DEFAULT_USER_SORT: UserSortValue = "name-asc";

const STATUS_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "all", label: "All statuses" },
  { value: UserStatus.ACTIVE, label: "Active" },
  { value: UserStatus.PENDING, label: "Pending" },
  { value: UserStatus.SUSPENDED, label: "Suspended" },
  { value: UserStatus.REJECTED, label: "Rejected" },
  { value: UserStatus.REMOVED, label: "Removed" },
];

const selectClass = (active: boolean) =>
  cn(
    "h-8 rounded-md border border-border bg-surface/70 px-2 text-xs font-semibold uppercase tracking-wider text-foreground",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50",
    active && "border-primary/50 text-primary",
  );

/**
 * Users roster controls: status filter + IGN / registration sort via URL params.
 */
export function UsersFilterBar({
  status,
  sort,
}: {
  status: string;
  sort: UserSortValue;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  function patch(update: { status?: string; sort?: string }) {
    const params = new URLSearchParams(searchParams.toString());
    if (update.status !== undefined) {
      if (update.status === "all") params.delete("status");
      else params.set("status", update.status);
    }
    if (update.sort !== undefined) {
      if (update.sort === DEFAULT_USER_SORT) params.delete("sort");
      else params.set("sort", update.sort);
    }
    const qs = params.toString();
    router.push(qs ? `${pathname}?${qs}` : pathname);
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <label className="inline-flex items-center gap-1.5">
        <span className="sr-only">Filter by status</span>
        <select
          value={status}
          onChange={(e) => patch({ status: e.target.value })}
          aria-label="Filter by status"
          className={cn(selectClass(status !== "all"), "min-w-[9rem]")}
        >
          {STATUS_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </label>
      <label className="inline-flex items-center gap-1.5">
        <span className="sr-only">Sort users</span>
        <select
          value={sort}
          onChange={(e) => patch({ sort: e.target.value })}
          aria-label="Sort users"
          className={cn(
            selectClass(sort !== DEFAULT_USER_SORT),
            "min-w-[11rem]",
          )}
        >
          {USER_SORT_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}

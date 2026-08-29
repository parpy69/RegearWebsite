"use client";

import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { UserStatus } from "@prisma/client";
import { cn } from "@/lib/utils";

const OPTIONS: Array<{ value: string; label: string }> = [
  { value: "all", label: "All" },
  { value: UserStatus.ACTIVE, label: "Active" },
  { value: UserStatus.PENDING, label: "Pending" },
  { value: UserStatus.SUSPENDED, label: "Suspended" },
  { value: UserStatus.REJECTED, label: "Rejected" },
  { value: UserStatus.REMOVED, label: "Removed" },
];

/**
 * Status column filter — updates `?status=` and re-renders the server table.
 */
export function UserStatusFilter({ current }: { current: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  function onChange(next: string) {
    const params = new URLSearchParams(searchParams.toString());
    if (next === "all") params.delete("status");
    else params.set("status", next);
    const qs = params.toString();
    router.push(qs ? `${pathname}?${qs}` : pathname);
  }

  return (
    <label className="inline-flex items-center gap-1.5">
      <span className="sr-only">Filter by status</span>
      <select
        value={current}
        onChange={(e) => onChange(e.target.value)}
        aria-label="Filter users by status"
        className={cn(
          "h-7 max-w-[7.5rem] rounded-md border border-border bg-surface/70 px-1.5 text-[0.65rem] font-semibold uppercase tracking-wider text-foreground",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50",
          current !== "all" && "border-primary/50 text-primary",
        )}
      >
        {OPTIONS.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { ChevronDown } from "lucide-react";
import { UserStatus } from "@prisma/client";
import {
  DEFAULT_USER_SORT,
  USER_SORT_OPTIONS,
  type UserSortValue,
} from "@/lib/users-filter";
import { cn } from "@/lib/utils";

const ALL_STATUSES = { value: "all", label: "All statuses" };
const STATUS_OPTIONS: Array<{ value: UserStatus; label: string }> = [
  { value: UserStatus.ACTIVE, label: "Active" },
  { value: UserStatus.PENDING, label: "Pending" },
  { value: UserStatus.SUSPENDED, label: "Suspended" },
  { value: UserStatus.REJECTED, label: "Rejected" },
  { value: UserStatus.REMOVED, label: "Removed" },
];

const triggerClass = (active: boolean) =>
  cn(
    "inline-flex h-8 min-w-[9rem] items-center justify-between gap-2 rounded-md border border-border bg-surface/70 px-2 text-xs font-semibold uppercase tracking-wider text-foreground",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50",
    active && "border-primary/50 text-primary",
  );

/**
 * Users roster controls: status filter + IGN / registration sort via URL params.
 *
 * Custom listboxes (not native <select>) — Chromium + letter-spacing on
 * <select> eats clicks on the first options (All / Active).
 */
export function UsersFilterBar({
  status,
  statuses,
  sort,
  role,
  roleOptions,
}: {
  status: string;
  /** Statuses that belong to the open tab. */
  statuses: UserStatus[];
  sort: UserSortValue;
  role: string;
  roleOptions: Array<{ value: string; label: string }>;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  function patch(update: { status?: string; sort?: string; role?: string }) {
    const params = new URLSearchParams(searchParams.toString());
    if (update.status !== undefined) {
      // Keep `status=all` in the URL so Next always treats it as a param change
      // (deleting the key from ?status=PENDING can no-op the RSC refresh).
      if (update.status === "all") params.set("status", "all");
      else params.set("status", update.status);
    }
    if (update.role !== undefined) {
      if (update.role === "all") params.delete("role");
      else params.set("role", update.role);
    }
    if (update.sort !== undefined) {
      if (update.sort === DEFAULT_USER_SORT) params.delete("sort");
      else params.set("sort", update.sort);
    }
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname);
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <FilterListbox
        ariaLabel="Filter by status"
        value={status}
        options={[
          ALL_STATUSES,
          ...STATUS_OPTIONS.filter((o) => statuses.includes(o.value)),
        ]}
        active={status !== "all"}
        minWidth="min-w-[9rem]"
        onChange={(v) => patch({ status: v })}
      />
      <FilterListbox
        ariaLabel="Filter by role"
        value={role}
        options={roleOptions}
        active={role !== "all"}
        minWidth="min-w-[9rem]"
        onChange={(v) => patch({ role: v })}
      />
      <FilterListbox
        ariaLabel="Sort users"
        value={sort}
        options={USER_SORT_OPTIONS.map((o) => ({
          value: o.value,
          label: o.label,
        }))}
        active={sort !== DEFAULT_USER_SORT}
        minWidth="min-w-[11rem]"
        onChange={(v) => patch({ sort: v })}
      />
    </div>
  );
}

function FilterListbox({
  ariaLabel,
  value,
  options,
  active,
  minWidth,
  onChange,
}: {
  ariaLabel: string;
  value: string;
  options: Array<{ value: string; label: string }>;
  active: boolean;
  minWidth: string;
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const current = options.find((o) => o.value === value)?.label ?? value;

  useEffect(() => {
    function onDoc(e: MouseEvent) {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-haspopup="listbox"
        onClick={() => setOpen((v) => !v)}
        className={cn(triggerClass(active), minWidth)}
      >
        <span>{current}</span>
        <ChevronDown
          className={cn("h-3.5 w-3.5 shrink-0 opacity-70", open && "rotate-180")}
          aria-hidden
        />
      </button>
      {open ? (
        <ul
          role="listbox"
          aria-label={ariaLabel}
          className="absolute left-0 z-50 mt-1 min-w-full rounded-md border border-border bg-background py-1 shadow-lg"
        >
          {options.map((o) => {
            const selected = o.value === value;
            return (
              <li key={o.value} role="option" aria-selected={selected}>
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    if (o.value !== value) onChange(o.value);
                  }}
                  className={cn(
                    "flex w-full whitespace-nowrap px-3 py-1.5 text-left text-xs font-semibold uppercase tracking-wider",
                    selected
                      ? "bg-primary/15 text-primary"
                      : "text-foreground hover:bg-surface-raised/70",
                  )}
                >
                  {o.label}
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}

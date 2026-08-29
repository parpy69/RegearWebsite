"use client";

import { useMemo, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Calendar, X } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Client-side date range picker for the Tally page.
 *
 * URL is the source of truth — `?from=YYYY-MM-DD&to=YYYY-MM-DD`. The
 * component reads its current state from `useSearchParams` and pushes
 * new values via `router.replace`, then the (server) page re-fetches and
 * re-renders with the new totals.
 *
 *   - Blank from + to  → all-time
 *   - from only        → from that date onwards
 *   - to only          → up to and including that date
 *   - both             → inclusive [from, to]
 *
 * Non-contiguous multi-select isn't offered — for tally purposes any missing
 * days in a range contribute zero, so a range covers the "pick these 3 days"
 * use case with a nicer UX than a checkbox calendar.
 */
export interface TallyRangePickerProps {
  /** Today (guild timezone) as YYYY-MM-DD — used to compute preset ranges. */
  today: string;
  /** Current effective range, echoed back from the server for display. */
  current: { from: string | null; to: string | null };
  /** Path to rewrite when the range changes (default: /officer/tally). */
  basePath?: string;
}

interface Preset {
  id: string;
  label: string;
  compute: (today: string) => { from: string | null; to: string | null };
}

function daysAgo(ymd: string, n: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d - n));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

const PRESETS: Preset[] = [
  { id: "today", label: "Today", compute: (t) => ({ from: t, to: t }) },
  {
    id: "yesterday",
    label: "Yesterday",
    compute: (t) => ({ from: daysAgo(t, 1), to: daysAgo(t, 1) }),
  },
  {
    id: "7d",
    label: "Last 7 days",
    compute: (t) => ({ from: daysAgo(t, 6), to: t }),
  },
  {
    id: "30d",
    label: "Last 30 days",
    compute: (t) => ({ from: daysAgo(t, 29), to: t }),
  },
  {
    id: "month",
    label: "This month",
    compute: (t) => {
      const [y, m] = t.split("-");
      return { from: `${y}-${m}-01`, to: t };
    },
  },
  { id: "all", label: "All time", compute: () => ({ from: null, to: null }) },
];

export function TallyRangePicker({
  today,
  current,
  basePath = "/officer/tally",
}: TallyRangePickerProps) {
  const router = useRouter();
  const params = useSearchParams();
  const [isPending, startTransition] = useTransition();

  const activePresetId = useMemo(() => {
    for (const p of PRESETS) {
      const r = p.compute(today);
      if (r.from === current.from && r.to === current.to) return p.id;
    }
    return "custom";
  }, [current, today]);

  function applyRange(from: string | null, to: string | null) {
    const next = new URLSearchParams(params.toString());
    if (from) next.set("from", from);
    else next.delete("from");
    if (to) next.set("to", to);
    else next.delete("to");
    const qs = next.toString();
    startTransition(() => {
      router.replace(qs ? `${basePath}?${qs}` : basePath);
    });
  }

  function onFromChange(v: string) {
    const from = v || null;
    let to = current.to;
    // Auto-clamp: if to < new from, snap to = from.
    if (from && to && to < from) to = from;
    applyRange(from, to);
  }

  function onToChange(v: string) {
    const to = v || null;
    let from = current.from;
    if (from && to && to < from) from = to;
    applyRange(from, to);
  }

  return (
    <div
      className={cn(
        "rounded-md border border-border/70 bg-surface/40 p-3",
        isPending && "opacity-70",
      )}
    >
      <div className="mb-3 flex items-center gap-2 text-[0.65rem] uppercase tracking-widest text-muted-foreground">
        <Calendar className="h-3.5 w-3.5" />
        Date range
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {PRESETS.map((p) => {
          const active = p.id === activePresetId;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                const r = p.compute(today);
                applyRange(r.from, r.to);
              }}
              className={cn(
                "inline-flex h-8 items-center rounded-md border px-3 text-xs font-medium transition-colors",
                active
                  ? "border-primary/60 bg-primary/15 text-primary"
                  : "border-border bg-surface/60 text-muted-foreground hover:bg-surface-raised/70 hover:text-foreground",
              )}
            >
              {p.label}
            </button>
          );
        })}
      </div>

      <div className="mt-3 flex flex-wrap items-end gap-3">
        <label className="flex flex-col text-xs">
          <span className="mb-1 text-[0.6rem] uppercase tracking-widest text-muted-foreground">
            From
          </span>
          <input
            type="date"
            max={today}
            value={current.from ?? ""}
            onChange={(e) => onFromChange(e.target.value)}
            className="h-9 rounded-md border border-border bg-background px-2 text-sm text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
        </label>
        <label className="flex flex-col text-xs">
          <span className="mb-1 text-[0.6rem] uppercase tracking-widest text-muted-foreground">
            To
          </span>
          <input
            type="date"
            max={today}
            value={current.to ?? ""}
            onChange={(e) => onToChange(e.target.value)}
            className="h-9 rounded-md border border-border bg-background px-2 text-sm text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
        </label>
        {(current.from || current.to) && (
          <button
            type="button"
            onClick={() => applyRange(null, null)}
            className="inline-flex h-9 items-center gap-1 rounded-md border border-border bg-surface/60 px-3 text-xs text-muted-foreground hover:bg-surface-raised/70 hover:text-foreground"
          >
            <X className="h-3.5 w-3.5" />
            Clear
          </button>
        )}
      </div>
    </div>
  );
}

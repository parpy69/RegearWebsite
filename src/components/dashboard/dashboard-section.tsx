"use client";

import { useMemo, useState, type ReactNode } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";

export interface DashboardSectionItem {
  id: string;
  /** Thread day, YYYY-MM-DD (used for the date-range filter). */
  dateIso: string;
  node: ReactNode;
}

const COLLAPSE_AFTER = 10;

/**
 * A dashboard list that shows the newest 10 rows and can be expanded.
 * Once a list is longer than 10 rows a From/To date filter appears.
 */
export function DashboardSection({
  title,
  subtitle,
  empty,
  items,
}: {
  title: string;
  subtitle: string;
  empty?: string;
  items: DashboardSectionItem[];
}) {
  const [expanded, setExpanded] = useState(false);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  const filtered = useMemo(
    () =>
      items.filter(
        (it) => (!from || it.dateIso >= from) && (!to || it.dateIso <= to),
      ),
    [items, from, to],
  );
  const filterActive = Boolean(from || to);
  const showControls = items.length > COLLAPSE_AFTER;
  const visible = expanded ? filtered : filtered.slice(0, COLLAPSE_AFTER);
  const hidden = filtered.length - visible.length;

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-semibold tracking-wide text-foreground">
            {title}
            {showControls ? (
              <span className="ml-2 text-sm font-normal text-muted-foreground">
                {filterActive
                  ? `${filtered.length} of ${items.length}`
                  : items.length}
              </span>
            ) : null}
          </h2>
          <p className="text-sm text-muted-foreground">{subtitle}</p>
        </div>
        {showControls ? (
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <label className="flex items-center gap-1.5">
              From
              <input
                type="date"
                value={from}
                max={to || undefined}
                onChange={(e) => setFrom(e.target.value)}
                className="h-8 rounded-md border border-border bg-surface/70 px-2 text-xs text-foreground"
              />
            </label>
            <label className="flex items-center gap-1.5">
              To
              <input
                type="date"
                value={to}
                min={from || undefined}
                onChange={(e) => setTo(e.target.value)}
                className="h-8 rounded-md border border-border bg-surface/70 px-2 text-xs text-foreground"
              />
            </label>
            {filterActive ? (
              <button
                type="button"
                onClick={() => {
                  setFrom("");
                  setTo("");
                }}
                className="h-8 rounded-md border border-border px-2 font-semibold uppercase tracking-wider hover:bg-surface-raised/70"
              >
                Clear
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      <div className="surface-panel divide-y divide-border overflow-hidden">
        {visible.length > 0 ? (
          visible.map((it) => <div key={it.id}>{it.node}</div>)
        ) : (
          <p className="px-5 py-8 text-center text-sm text-muted-foreground">
            {filterActive
              ? "Nothing in this date range."
              : (empty ?? "Nothing here.")}
          </p>
        )}
        {filtered.length > COLLAPSE_AFTER ? (
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="flex w-full items-center justify-center gap-1.5 px-5 py-3 text-xs font-semibold uppercase tracking-wider text-primary transition-colors hover:bg-surface-raised/50"
          >
            {expanded ? (
              <>
                Show less <ChevronUp className="h-3.5 w-3.5" />
              </>
            ) : (
              <>
                Show {hidden} more <ChevronDown className="h-3.5 w-3.5" />
              </>
            )}
          </button>
        ) : null}
      </div>
    </section>
  );
}

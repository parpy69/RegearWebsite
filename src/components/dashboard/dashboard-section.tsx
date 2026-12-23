"use client";

import {
  createContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { ChevronDown, ChevronUp } from "lucide-react";

export interface DashboardSectionItem {
  id: string;
  /** Thread day, YYYY-MM-DD (used for the date-range filter). */
  dateIso: string;
  node: ReactNode;
}

const COLLAPSE_AFTER = 10;

/** "Expand all / Collapse all" for the request boxes inside one section. */
export const SectionOpenContext = createContext<{
  version: number;
  open: boolean;
}>({ version: 0, open: false });

/**
 * A dashboard list of request boxes. Shows the newest 10 and can be expanded;
 * once a list is longer than 10 a From/To date filter appears. Every list has
 * an Expand all / Collapse all button for its boxes.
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
  const [openAll, setOpenAll] = useState({ version: 0, open: false });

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
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          {showControls ? (
            <>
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
            </>
          ) : null}
          {visible.length > 0 ? (
            <button
              type="button"
              onClick={() =>
                setOpenAll((v) => ({ version: v.version + 1, open: !v.open }))
              }
              className="h-8 rounded-md border border-border bg-surface/70 px-2.5 font-semibold hover:bg-surface-raised/70"
            >
              {openAll.open ? "Collapse all" : "Expand all"}
            </button>
          ) : null}
        </div>
      </div>

      {visible.length > 0 ? (
        <SectionOpenContext.Provider value={openAll}>
          <div className="grid grid-cols-1 items-start gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {visible.map((it) => (
              <div key={it.id}>{it.node}</div>
            ))}
          </div>
        </SectionOpenContext.Provider>
      ) : (
        <p className="surface-panel px-5 py-8 text-center text-sm text-muted-foreground">
          {filterActive
            ? "Nothing in this date range."
            : (empty ?? "Nothing here.")}
        </p>
      )}
      {filtered.length > COLLAPSE_AFTER ? (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="surface-panel flex w-full items-center justify-center gap-1.5 px-5 py-3 text-xs font-semibold uppercase tracking-wider text-primary transition-colors hover:bg-surface-raised/50"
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
    </section>
  );
}

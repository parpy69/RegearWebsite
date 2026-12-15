"use client";

import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { cn } from "@/lib/utils";
import type { GearUsageItem } from "@/lib/gear-usage";

/**
 * Admin-only gear usage view: ranked item list on the left, role + tier
 * breakdown of the selected item on the right. Light pastel bars.
 */
export function GearUsagePanel({ items }: { items: GearUsageItem[] }) {
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(
    items[0]?.itemId ?? null,
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? items.filter((i) => i.name.toLowerCase().includes(q)) : items;
  }, [items, query]);

  const selected =
    items.find((i) => i.itemId === selectedId) ?? filtered[0] ?? null;
  const topQty = filtered[0]?.quantity ?? 1;

  if (items.length === 0) {
    return (
      <div className="surface-panel border border-dashed border-border/70 p-8 text-center text-sm text-muted-foreground">
        No approved items in this range.
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <section className="surface-panel space-y-3 border border-border/70 p-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-display text-base font-semibold tracking-wide text-foreground">
            Most requested items
          </h2>
          <span className="text-xs text-muted-foreground">
            {filtered.length} item{filtered.length === 1 ? "" : "s"}
          </span>
        </div>
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search item…"
            className="h-9 w-full rounded-md border border-border/70 bg-surface/50 pl-8 pr-3 text-sm outline-none focus:border-primary/60"
          />
        </div>
        <ul className="max-h-[32rem] space-y-1 overflow-y-auto pr-1">
          {filtered.map((it, idx) => {
            const active = it.itemId === selected?.itemId;
            return (
              <li key={it.itemId}>
                <button
                  type="button"
                  onClick={() => setSelectedId(it.itemId)}
                  className={cn(
                    "w-full rounded-md border px-2.5 py-1.5 text-left transition-colors",
                    active
                      ? "border-amber-300/80 bg-amber-100/50 dark:bg-amber-400/10"
                      : "border-transparent hover:bg-surface-raised/50",
                  )}
                >
                  <div className="flex items-baseline justify-between gap-2 text-sm">
                    <span className="truncate text-foreground">
                      <span className="mr-1.5 font-mono text-xs text-muted-foreground">
                        {idx + 1}.
                      </span>
                      {it.name}
                    </span>
                    <span className="font-mono text-xs tabular-nums text-muted-foreground">
                      {it.quantity}
                    </span>
                  </div>
                  <div className="mt-1 h-1.5 rounded-full bg-border/40">
                    <div
                      className="h-1.5 rounded-full bg-violet-200 dark:bg-violet-400/40"
                      style={{ width: `${Math.max(3, (it.quantity / topQty) * 100)}%` }}
                    />
                  </div>
                </button>
              </li>
            );
          })}
          {filtered.length === 0 && (
            <li className="px-2 py-4 text-center text-sm text-muted-foreground">
              No item matches “{query}”.
            </li>
          )}
        </ul>
      </section>

      <section className="surface-panel space-y-4 border border-border/70 p-4">
        {selected ? (
          <>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-display text-xl font-semibold tracking-wide text-foreground">
                {selected.name}
              </h2>
              <span className="text-xs text-muted-foreground">
                {selected.quantity} piece{selected.quantity === 1 ? "" : "s"} ·{" "}
                {selected.requests} request{selected.requests === 1 ? "" : "s"} ·{" "}
                {selected.people} player{selected.people === 1 ? "" : "s"}
              </span>
            </div>

            <div>
              <p className="mb-2 text-xs uppercase tracking-widest text-muted-foreground">
                Who uses it, by role
              </p>
              <ul className="space-y-2">
                {selected.roles.map((r) => {
                  const pct = Math.round((r.quantity / selected.quantity) * 100);
                  return (
                    <li
                      key={r.role}
                      className="grid grid-cols-[6.5rem_1fr_5rem] items-center gap-2 text-sm"
                    >
                      <span className="truncate text-foreground">{r.role}</span>
                      <div className="h-2 rounded-full bg-border/40">
                        <div
                          className="h-2 rounded-full bg-sky-200 dark:bg-sky-400/40"
                          style={{
                            width: `${Math.max(3, (r.quantity / selected.roles[0].quantity) * 100)}%`,
                          }}
                        />
                      </div>
                      <span className="text-right font-mono text-xs tabular-nums text-muted-foreground">
                        {r.quantity} · {pct}%
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>

            <div>
              <p className="mb-2 text-xs uppercase tracking-widest text-muted-foreground">
                By tier
              </p>
              <div className="flex flex-wrap gap-1.5">
                {selected.tiers.map((t) => (
                  <span
                    key={t.tier}
                    className="rounded-md bg-emerald-100/70 px-2 py-0.5 text-xs text-emerald-900 dark:bg-emerald-400/15 dark:text-emerald-300"
                  >
                    T{t.tier} · {t.quantity}
                  </span>
                ))}
              </div>
            </div>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">Pick an item on the left.</p>
        )}
      </section>
    </div>
  );
}

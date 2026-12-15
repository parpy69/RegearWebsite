"use client";

import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { cn } from "@/lib/utils";
import type { GearUsageItem } from "@/lib/gear-usage";

type SortKey = "quantity" | "requests";

/** Soft pastel per role slot, cycled by rank so neighbouring roles differ. */
const ROLE_TONES = [
  { bar: "bg-sky-200 dark:bg-sky-400/40", dot: "bg-sky-300" },
  { bar: "bg-violet-200 dark:bg-violet-400/40", dot: "bg-violet-300" },
  { bar: "bg-emerald-200 dark:bg-emerald-400/40", dot: "bg-emerald-300" },
  { bar: "bg-amber-200 dark:bg-amber-400/40", dot: "bg-amber-300" },
  { bar: "bg-rose-200 dark:bg-rose-400/40", dot: "bg-rose-300" },
  { bar: "bg-teal-200 dark:bg-teal-400/40", dot: "bg-teal-300" },
];

const RANK_TONES = [
  "bg-amber-200/80 text-amber-900",
  "bg-slate-200/90 text-slate-700",
  "bg-orange-200/70 text-orange-900",
];

function Stat({
  label,
  value,
  emphasis,
}: {
  label: string;
  value: number | string;
  emphasis?: boolean;
}) {
  return (
    <div className="rounded-md border border-border/60 bg-surface/50 px-2 py-2 text-center">
      <div className="text-[0.6rem] uppercase tracking-widest text-muted-foreground">
        {label}
      </div>
      <div
        className={cn(
          "mt-0.5 font-mono text-lg tabular-nums text-foreground",
          emphasis && "text-primary",
        )}
      >
        {value}
      </div>
    </div>
  );
}

/**
 * Admin-only gear usage view: ranked item list on the left, role + tier
 * breakdown of the selected item on the right.
 */
export function GearUsagePanel({ items }: { items: GearUsageItem[] }) {
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortKey>("quantity");
  const [selectedId, setSelectedId] = useState<string | null>(
    items[0]?.itemId ?? null,
  );

  const totals = useMemo(
    () => ({
      items: items.length,
      pieces: items.reduce((n, i) => n + i.quantity, 0),
      requests: items.reduce((n, i) => n + i.requests, 0),
    }),
    [items],
  );

  const ranked = useMemo(
    () =>
      [...items].sort(
        (a, b) => b[sort] - a[sort] || a.name.localeCompare(b.name),
      ),
    [items, sort],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? ranked.filter((i) => i.name.toLowerCase().includes(q)) : ranked;
  }, [ranked, query]);

  const selected =
    items.find((i) => i.itemId === selectedId) ?? filtered[0] ?? null;
  const top = filtered[0]?.[sort] ?? 1;

  if (items.length === 0) {
    return (
      <div className="surface-panel border border-dashed border-border/70 p-8 text-center text-sm text-muted-foreground">
        No approved items in this range.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-2 sm:max-w-md">
        <Stat label="Items" value={totals.items.toLocaleString()} />
        <Stat label="Pieces" value={totals.pieces.toLocaleString()} emphasis />
        <Stat label="Requests" value={totals.requests.toLocaleString()} />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
        <section className="surface-panel space-y-3 border border-border/70 p-4 lg:col-span-2">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-base font-semibold tracking-wide text-foreground">
              Most requested
            </h2>
            <div className="flex rounded-md border border-border/70 p-0.5 text-xs">
              {(
                [
                  ["quantity", "Pieces"],
                  ["requests", "Requests"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setSort(key)}
                  className={cn(
                    "rounded px-2 py-1 transition-colors",
                    sort === key
                      ? "bg-amber-100 text-amber-900 dark:bg-amber-400/20 dark:text-amber-200"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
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

          <ul className="max-h-[34rem] space-y-1 overflow-y-auto pr-1">
            {filtered.map((it, idx) => {
              const active = it.itemId === selected?.itemId;
              const value = it[sort];
              return (
                <li key={it.itemId}>
                  <button
                    type="button"
                    onClick={() => setSelectedId(it.itemId)}
                    className={cn(
                      "w-full rounded-md border px-2.5 py-2 text-left transition-colors",
                      active
                        ? "border-amber-300/80 bg-amber-100/50 dark:bg-amber-400/10"
                        : "border-transparent hover:bg-surface-raised/50",
                    )}
                  >
                    <div className="flex items-center gap-2.5">
                      <span
                        className={cn(
                          "grid h-6 w-6 shrink-0 place-items-center rounded-full font-mono text-[0.7rem]",
                          !query && idx < 3
                            ? RANK_TONES[idx]
                            : "bg-border/40 text-muted-foreground",
                        )}
                      >
                        {idx + 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline justify-between gap-2 text-sm">
                          <span className="truncate text-foreground">
                            {it.name}
                          </span>
                          <span className="font-mono text-xs tabular-nums text-muted-foreground">
                            {value.toLocaleString()}
                          </span>
                        </div>
                        <div className="mt-1 h-1.5 rounded-full bg-border/40">
                          <div
                            className="h-1.5 rounded-full bg-violet-200 dark:bg-violet-400/40"
                            style={{
                              width: `${Math.max(3, (value / top) * 100)}%`,
                            }}
                          />
                        </div>
                      </div>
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

        <section className="surface-panel space-y-5 border border-border/70 p-5 lg:col-span-3">
          {selected ? (
            <>
              <div>
                <p className="text-[0.65rem] font-semibold uppercase tracking-[0.25em] text-muted-foreground">
                  Item
                </p>
                <h2 className="mt-1 font-display text-2xl font-semibold tracking-wide text-foreground">
                  {selected.name}
                </h2>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <Stat
                  label="Pieces"
                  value={selected.quantity.toLocaleString()}
                  emphasis
                />
                <Stat
                  label="Requests"
                  value={selected.requests.toLocaleString()}
                />
                <Stat
                  label="Players"
                  value={selected.people.toLocaleString()}
                />
              </div>

              <div>
                <p className="mb-2 text-[0.65rem] font-semibold uppercase tracking-[0.25em] text-muted-foreground">
                  Who uses it
                </p>
                <div className="flex h-3 overflow-hidden rounded-full bg-border/40">
                  {selected.roles.map((r, i) => (
                    <div
                      key={r.role}
                      title={`${r.role}: ${r.quantity}`}
                      className={ROLE_TONES[i % ROLE_TONES.length].bar}
                      style={{ width: `${(r.quantity / selected.quantity) * 100}%` }}
                    />
                  ))}
                </div>
                <ul className="mt-3 space-y-2">
                  {selected.roles.map((r, i) => {
                    const pct = Math.round((r.quantity / selected.quantity) * 100);
                    return (
                      <li
                        key={r.role}
                        className="grid grid-cols-[1fr_auto] items-center gap-3 rounded-md border border-border/50 bg-surface/40 px-3 py-2"
                      >
                        <div className="flex items-center gap-2 text-sm text-foreground">
                          <span
                            className={cn(
                              "h-2.5 w-2.5 shrink-0 rounded-full",
                              ROLE_TONES[i % ROLE_TONES.length].dot,
                            )}
                          />
                          <span className="truncate">{r.role}</span>
                          <span className="text-xs text-muted-foreground">
                            {r.people} player{r.people === 1 ? "" : "s"}
                          </span>
                        </div>
                        <div className="text-right font-mono text-sm tabular-nums text-foreground">
                          {r.quantity.toLocaleString()}
                          <span className="ml-2 text-xs text-muted-foreground">
                            {pct}%
                          </span>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>

              <div>
                <p className="mb-2 text-[0.65rem] font-semibold uppercase tracking-[0.25em] text-muted-foreground">
                  By tier
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {selected.tiers.map((t) => (
                    <span
                      key={t.tier}
                      className="rounded-md bg-emerald-100/70 px-2.5 py-1 text-xs text-emerald-900 dark:bg-emerald-400/15 dark:text-emerald-300"
                    >
                      T{t.tier} · {t.quantity.toLocaleString()}
                    </span>
                  ))}
                </div>
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">
              Pick an item on the left.
            </p>
          )}
        </section>
      </div>
    </div>
  );
}

"use client";

import { useState, useTransition } from "react";
import { Check } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type {
  ItemAggregateWithItem,
  AggregateSummary,
} from "@/lib/aggregation";
import { summarize } from "@/lib/aggregation";

export type DropKey = `${string}#${number}`;

export function dropKey(itemId: string, tier: number): DropKey {
  return `${itemId}#${tier}`;
}

interface Props {
  title: string;
  eyebrow?: string;
  aggregates: ItemAggregateWithItem[];
  emptyLabel?: string;
  className?: string;
  /** When set, show the Dropped column. */
  drop?: {
    categorySlug: string;
    rangeKey: string;
    /** Initial dropped item#tier keys for this range. */
    initialDropped: DropKey[];
    /** Admins get checkboxes; officers only see Yes / —. */
    canToggle: boolean;
  };
}

/**
 * Officer-facing item tally. Shared by thread page, overview, and category tally.
 * Dropped column is optional (category tally only).
 */
export function TallyTable({
  title,
  eyebrow,
  aggregates,
  emptyLabel = "Nothing to tally yet.",
  className,
  drop,
}: Props) {
  const summary = summarize(aggregates);
  const [dropped, setDropped] = useState(() => new Set(drop?.initialDropped ?? []));
  const [error, setError] = useState<string | null>(null);
  const [pendingKey, setPendingKey] = useState<DropKey | null>(null);
  const [, startTransition] = useTransition();

  async function toggleDrop(itemId: string, tier: number, next: boolean) {
    if (!drop?.canToggle) return;
    const key = dropKey(itemId, tier);
    setError(null);
    setPendingKey(key);
    const prev = new Set(dropped);
    const optimistic = new Set(dropped);
    if (next) optimistic.add(key);
    else optimistic.delete(key);
    setDropped(optimistic);

    const res = await fetch("/api/officer/tally/drop", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        categorySlug: drop.categorySlug,
        itemId,
        tier,
        rangeKey: drop.rangeKey,
        dropped: next,
      }),
    });
    setPendingKey(null);
    if (!res.ok) {
      setDropped(prev);
      const body = await res.json().catch(() => ({}));
      setError(body?.error?.message ?? "Failed to update Dropped.");
      return;
    }
    startTransition(() => {
      /* keep optimistic state; no full refresh needed */
    });
  }

  const showDropped = Boolean(drop);

  return (
    <Card className={className}>
      <CardContent className="space-y-4 py-4">
        <header className="flex flex-wrap items-center justify-between gap-2">
          <div>
            {eyebrow ? (
              <div className="text-xs uppercase tracking-widest text-muted-foreground">
                {eyebrow}
              </div>
            ) : null}
            <div className="text-sm font-semibold text-foreground">{title}</div>
          </div>
          <SummaryStrip summary={summary} />
        </header>

        {error ? (
          <p className="text-xs text-destructive">{error}</p>
        ) : null}

        {aggregates.length === 0 ? (
          <p className="rounded-md border border-dashed border-border/60 bg-surface/40 px-3 py-4 text-center text-xs text-muted-foreground">
            {emptyLabel}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table
              className={cn(
                "w-full text-sm",
                showDropped ? "min-w-[520px]" : "min-w-[440px]",
              )}
            >
              <thead>
                <tr className="text-left text-[0.65rem] uppercase tracking-widest text-muted-foreground">
                  <th className="pb-2 pr-3 font-medium">Item</th>
                  <ColHead label="Requested" />
                  <ColHead label="Approved" emphasis />
                  <ColHead label="Delivered" delivered />
                  {showDropped ? <ColHead label="Dropped" /> : null}
                </tr>
              </thead>
              <tbody>
                {aggregates.map((row) => {
                  const key = dropKey(row.itemId, row.tier);
                  const isDropped = dropped.has(key);
                  return (
                    <TallyRow
                      key={key}
                      row={row}
                      showDropped={showDropped}
                      isDropped={isDropped}
                      canToggle={Boolean(drop?.canToggle)}
                      busy={pendingKey === key}
                      onToggle={(next) =>
                        void toggleDrop(row.itemId, row.tier, next)
                      }
                    />
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function ColHead({
  label,
  emphasis,
  delivered,
}: {
  label: string;
  emphasis?: boolean;
  delivered?: boolean;
}) {
  return (
    <th
      className={cn(
        "pb-2 pl-3 font-medium tabular-nums",
        emphasis && "text-primary",
        delivered && "text-emerald-400/90",
      )}
    >
      {label}
    </th>
  );
}

function TallyRow({
  row,
  showDropped,
  isDropped,
  canToggle,
  busy,
  onToggle,
}: {
  row: ItemAggregateWithItem;
  showDropped: boolean;
  isDropped: boolean;
  canToggle: boolean;
  busy: boolean;
  onToggle: (next: boolean) => void;
}) {
  return (
    <tr className="border-t border-border/40">
      <td className="py-2 pr-3">
        <div className="flex flex-col">
          <span className="truncate text-foreground">{row.item.name}</span>
          <span className="text-[0.65rem] font-mono uppercase tracking-widest text-muted-foreground/70">
            {[`T${row.tier}`, row.item.enchantment ? `.${row.item.enchantment}` : null]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </div>
      </td>
      <NumCell value={row.requested} />
      <NumCell
        value={row.approved}
        className={cn("font-semibold", row.approved > 0 && "text-primary")}
      />
      <NumCell
        value={row.regeared}
        className={cn(row.regeared > 0 && "font-semibold text-emerald-400")}
      />
      {showDropped ? (
        <td className="py-2 pl-3">
          {canToggle ? (
            <label
              className={cn(
                "inline-flex cursor-pointer items-center gap-2 text-xs",
                busy && "opacity-50",
              )}
            >
              <input
                type="checkbox"
                className="h-4 w-4 accent-primary"
                checked={isDropped}
                disabled={busy}
                onChange={(e) => onToggle(e.target.checked)}
              />
              <span className={isDropped ? "text-foreground" : "text-muted-foreground"}>
                {isDropped ? "Yes" : "No"}
              </span>
            </label>
          ) : isDropped ? (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-400">
              <Check className="h-3.5 w-3.5" />
              Yes
            </span>
          ) : (
            <span className="text-xs text-muted-foreground">—</span>
          )}
        </td>
      ) : null}
    </tr>
  );
}

function NumCell({
  value,
  className,
}: {
  value: number;
  className?: string;
}) {
  return (
    <td
      className={cn(
        "py-2 pl-3 font-mono tabular-nums text-foreground",
        className,
      )}
    >
      {value}
    </td>
  );
}

function SummaryStrip({ summary }: { summary: AggregateSummary }) {
  if (summary.uniqueItems === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-[0.7rem]">
      <Badge tone="muted">{summary.uniqueItems} items</Badge>
    </div>
  );
}

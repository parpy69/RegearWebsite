"use client";

import { useEffect, useState, useTransition } from "react";
import { Check } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type {
  ItemAggregateWithItem,
  AggregateSummary,
} from "@/lib/aggregation";
import { summarize } from "@/lib/aggregation";
import { dropKey, type DropKey } from "@/lib/tally-drop";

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

  // Soft nav (range change) reuses this client component — reset Dropped to
  // whatever the server loaded for the *current* rangeKey, not the previous one.
  const rangeKey = drop?.rangeKey ?? "";
  const initialDroppedSig = (drop?.initialDropped ?? []).join("\0");
  useEffect(() => {
    setDropped(new Set(drop?.initialDropped ?? []));
    setError(null);
    setPendingKey(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- sync on range / server drop set only
  }, [rangeKey, initialDroppedSig]);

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
      <CardContent className="space-y-3 py-4">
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
                "w-full table-fixed text-sm",
                showDropped ? "min-w-[520px]" : "min-w-[440px]",
              )}
            >
              <colgroup>
                <col className={showDropped ? "w-[22%]" : "w-[28%]"} />
                <col className="w-[10%]" />
                <col className={showDropped ? "w-[17%]" : "w-[18%]"} />
                <col className={showDropped ? "w-[17%]" : "w-[18%]"} />
                <col className={showDropped ? "w-[17%]" : "w-[18%]"} />
                {showDropped ? <col className="w-[17%]" /> : null}
              </colgroup>
              <thead>
                <tr className="text-[0.65rem] uppercase tracking-widest text-muted-foreground">
                  <th className="pb-1.5 pr-3 text-left font-medium">Item</th>
                  <ColHead label="Tier" />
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
        "px-2 pb-1.5 text-center font-medium tabular-nums",
        emphasis && "text-primary",
        delivered && "text-emerald-800 dark:text-emerald-400/90",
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
  const tierLabel = [
    `T${row.tier}`,
    row.item.enchantment ? `.${row.item.enchantment}` : null,
  ]
    .filter(Boolean)
    .join("");

  return (
    <tr className="border-t border-border/40">
      <td className="truncate py-1.5 pr-3 text-foreground">{row.item.name}</td>
      <td className="px-2 py-1.5 text-center font-mono text-xs uppercase tracking-wider text-muted-foreground">
        {tierLabel}
      </td>
      <NumCell value={row.requested} />
      <NumCell
        value={row.approved}
        className={cn("font-semibold", row.approved > 0 && "text-primary")}
      />
      <NumCell
        value={row.regeared}
        className={cn(row.regeared > 0 && "font-semibold text-emerald-800 dark:text-emerald-400")}
      />
      {showDropped ? (
        <td className="px-2 py-1.5 text-center">
          {canToggle ? (
            <label
              className={cn(
                "inline-flex cursor-pointer items-center justify-center gap-1.5 text-xs",
                busy && "opacity-50",
              )}
            >
              <input
                type="checkbox"
                className="h-3.5 w-3.5 accent-primary"
                checked={isDropped}
                disabled={busy}
                onChange={(e) => onToggle(e.target.checked)}
              />
              <span className={isDropped ? "text-foreground" : "text-muted-foreground"}>
                {isDropped ? "Yes" : "No"}
              </span>
            </label>
          ) : isDropped ? (
            <span className="inline-flex items-center justify-center gap-1 text-xs font-medium text-emerald-800 dark:text-emerald-400">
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
        "px-2 py-1.5 text-center font-mono tabular-nums text-foreground",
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

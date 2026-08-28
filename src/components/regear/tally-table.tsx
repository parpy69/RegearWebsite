import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type {
  ItemAggregateWithItem,
  AggregateSummary,
} from "@/lib/aggregation";
import { summarize } from "@/lib/aggregation";

interface Props {
  title: string;
  eyebrow?: string;
  aggregates: ItemAggregateWithItem[];
  emptyLabel?: string;
  className?: string;
}

/**
 * Officer-facing Requested / Approved / Regeared / Remaining breakdown.
 * Shared by the thread page, the officer dashboard and any category summary
 * — all four callers just pass a pre-computed list from `@/lib/aggregation`.
 */
export function TallyTable({
  title,
  eyebrow,
  aggregates,
  emptyLabel = "Nothing to tally yet.",
  className,
}: Props) {
  const summary = summarize(aggregates);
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

        {aggregates.length === 0 ? (
          <p className="rounded-md border border-dashed border-border/60 bg-surface/40 px-3 py-4 text-center text-xs text-muted-foreground">
            {emptyLabel}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-sm">
              <thead>
                <tr className="text-left text-[0.65rem] uppercase tracking-widest text-muted-foreground">
                  <th className="pb-2 pr-3 font-medium">Item</th>
                  <ColHead label="Requested" />
                  <ColHead label="Approved" />
                  <ColHead label="Regeared" />
                  <ColHead label="Remaining" emphasis />
                </tr>
              </thead>
              <tbody>
                {aggregates.map((row) => (
                  <TallyRow key={row.itemId} row={row} />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function ColHead({ label, emphasis }: { label: string; emphasis?: boolean }) {
  return (
    <th
      className={cn(
        "pb-2 pl-3 font-medium tabular-nums",
        emphasis && "text-primary",
      )}
    >
      {label}
    </th>
  );
}

function TallyRow({ row }: { row: ItemAggregateWithItem }) {
  const done = row.remaining === 0 && row.approved > 0;
  return (
    <tr className="border-t border-border/40">
      <td className="py-2 pr-3">
        <div className="flex flex-col">
          <span className="truncate text-foreground">{row.item.name}</span>
          <span className="text-[0.65rem] font-mono uppercase tracking-widest text-muted-foreground/70">
            {[
              row.item.tier != null ? `T${row.item.tier}` : null,
              row.item.enchantment ? `.${row.item.enchantment}` : null,
              row.item.slot,
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </div>
      </td>
      <NumCell value={row.requested} />
      <NumCell value={row.approved} />
      <NumCell value={row.regeared} />
      <NumCell
        value={row.remaining}
        className={cn(
          "font-semibold",
          row.remaining > 0 && "text-primary",
          done && "text-emerald-400",
        )}
      />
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
      <Badge tone="muted">
        <span className="font-mono">req {summary.totalRequested}</span>
      </Badge>
      <Badge tone="primary">
        <span className="font-mono">rem {summary.totalRemaining}</span>
      </Badge>
    </div>
  );
}

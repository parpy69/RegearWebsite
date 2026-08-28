import { Package, CheckCircle2, Clock } from "lucide-react";
import type { ItemAggregateWithItem } from "@/lib/aggregation";
import { summarize } from "@/lib/aggregation";
import { cn } from "@/lib/utils";

interface Props {
  aggregates: ItemAggregateWithItem[];
}

/**
 * Officer "what do we need to craft" board. Optimised for skimming while
 * chatting with crafters — big columns for Approved / Regeared / Remaining,
 * outstanding items float to the top, done items grey out.
 */
export function ItemRequirements({ aggregates }: Props) {
  const summary = summarize(aggregates);

  if (aggregates.length === 0) {
    return (
      <div className="rounded-md border border-dashed border-border/60 bg-surface/40 p-6 text-center text-sm text-muted-foreground">
        <Package className="mx-auto mb-2 h-6 w-6 opacity-50" />
        Nothing to regear yet. Approve some submissions to build the list.
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-md border border-border/70 bg-surface/40">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 bg-surface/60 px-4 py-2">
        <div className="flex items-center gap-2">
          <Package className="h-4 w-4 text-primary" />
          <span className="text-xs font-semibold uppercase tracking-widest text-foreground">
            Item requirements
          </span>
          <span className="text-xs text-muted-foreground">
            · {summary.uniqueItems} unique
          </span>
        </div>
        <div className="flex items-center gap-3 font-mono text-[0.7rem] uppercase tracking-widest text-muted-foreground">
          <span>App {summary.totalApproved}</span>
          <span>Reg {summary.totalRegeared}</span>
          <span className="text-primary">Rem {summary.totalRemaining}</span>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[560px] text-sm">
          <thead>
            <tr className="text-left text-[0.65rem] uppercase tracking-widest text-muted-foreground">
              <th className="px-4 py-2 font-medium">Item</th>
              <th className="px-3 py-2 text-right font-medium">Approved</th>
              <th className="px-3 py-2 text-right font-medium">Regeared</th>
              <th className="px-4 py-2 text-right font-medium">Remaining</th>
            </tr>
          </thead>
          <tbody>
            {aggregates.map((row) => {
              const done = row.remaining === 0 && row.approved > 0;
              return (
                <tr
                  key={row.itemId}
                  className={cn(
                    "border-t border-border/40 transition-colors hover:bg-surface/60",
                    done && "text-muted-foreground/70",
                  )}
                >
                  <td className="px-4 py-2">
                    <div className="flex flex-col">
                      <span
                        className={cn(
                          "font-medium text-foreground",
                          done && "text-muted-foreground/70 line-through decoration-1",
                        )}
                      >
                        {row.item.name}
                      </span>
                      <span className="text-[0.65rem] font-mono uppercase tracking-widest text-muted-foreground/70">
                        {[
                          row.item.tier != null ? `T${row.item.tier}` : null,
                          row.item.enchantment ? `.${row.item.enchantment}` : null,
                          row.item.slot,
                        ]
                          .filter(Boolean)
                          .join(" · ") || "—"}
                      </span>
                    </div>
                  </td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums">
                    {row.approved}
                  </td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums">
                    {row.regeared}
                  </td>
                  <td
                    className={cn(
                      "px-4 py-2 text-right font-mono font-semibold tabular-nums",
                      row.remaining > 0 ? "text-primary" : "text-emerald-400",
                    )}
                  >
                    <span className="inline-flex items-center justify-end gap-1">
                      {done ? (
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      ) : row.remaining > 0 ? (
                        <Clock className="h-3.5 w-3.5" />
                      ) : null}
                      {row.remaining}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

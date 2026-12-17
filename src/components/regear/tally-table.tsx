"use client";

import { useEffect, useState, useTransition } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, Check, ChevronRight } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type {
  ItemAggregateWithItem,
  AggregateSummary,
} from "@/lib/aggregation";
import { summarize } from "@/lib/aggregation";
import { dropKey, TALLY_DROP_BOARD_REFRESH, type DropKey } from "@/lib/tally-drop";
import type { TallyRequester } from "@/lib/tally-requesters";
import { sortItemsByGearSlot } from "@/lib/item-slot-order";

type SortKey =
  | "item"
  | "tier"
  | "approved"
  | "dropped"
  | "droppedCount"
  | "requested"
  | "delivered";
type SortDir = "asc" | "desc";

interface Props {
  title: string;
  eyebrow?: string;
  aggregates: ItemAggregateWithItem[];
  /** Who is behind each approved row; click an item to see them. */
  requesters?: Record<DropKey, TallyRequester[]>;
  emptyLabel?: string;
  className?: string;
  /** When set, show the Dropped column. */
  drop?: {
    categorySlug: string;
    rangeKey: string;
    fromIso: string | null;
    toIso: string | null;
    /** Initial dropped item#tier keys for this range. */
    initialDropped: DropKey[];
    /**
     * Approved qty already marked dropped on *other* rangeKeys that overlap
     * this view (e.g. 3 daily ticks inside Last 7 days). Checkbox on this
     * range still means "whole view" → display approved.
     */
    baseDroppedCount: Record<DropKey, number>;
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
  requesters,
  emptyLabel = "Nothing to tally yet.",
  className,
  drop,
}: Props) {
  const summary = summarize(aggregates);
  const baseRows = sortItemsByGearSlot(aggregates);
  const [sort, setSort] = useState<{ key: SortKey; dir: SortDir } | null>(null);
  const [dropped, setDropped] = useState(() => new Set(drop?.initialDropped ?? []));
  const [open, setOpen] = useState<Set<DropKey>>(() => new Set());
  const [error, setError] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [pendingKey, setPendingKey] = useState<DropKey | null>(null);
  const [dispatching, setDispatching] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [, startTransition] = useTransition();

  // Soft nav (range change) reuses this client component — reset Dropped to
  // whatever the server loaded for the *current* rangeKey, not the previous one.
  const rangeKey = drop?.rangeKey ?? "";
  const initialDroppedSig = (drop?.initialDropped ?? []).join("\0");
  useEffect(() => {
    setDropped(new Set(drop?.initialDropped ?? []));
    setError(null);
    setNoticeMsg(null);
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

  async function setAllDropped(next: boolean) {
    if (!drop?.canToggle || aggregates.length === 0) return;
    setError(null);
    setBulkBusy(true);
    const prev = new Set(dropped);
    const keys = aggregates.map((a) => dropKey(a.itemId, a.tier));
    const optimistic = new Set(dropped);
    for (const k of keys) {
      if (next) optimistic.add(k);
      else optimistic.delete(k);
    }
    setDropped(optimistic);
    const res = await fetch("/api/officer/tally/drop", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        categorySlug: drop.categorySlug,
        rangeKey: drop.rangeKey,
        dropped: next,
        items: aggregates.map((a) => ({ itemId: a.itemId, tier: a.tier })),
      }),
    });
    setBulkBusy(false);
    if (!res.ok) {
      setDropped(prev);
      const body = await res.json().catch(() => ({}));
      setError(body?.error?.message ?? "Failed to update Dropped.");
    }
  }

  async function sendToDropBoard() {
    if (!drop?.canToggle) return;
    if (!allDropped) {
      setError(`Mark every item dropped first (${undroppedCount} left).`);
      return;
    }
    setError(null);
    setNoticeMsg(null);
    setDispatching(true);
    const res = await fetch("/api/officer/tally/notice", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        categorySlug: drop.categorySlug,
        rangeKey: drop.rangeKey,
        fromIso: drop.fromIso,
        toIso: drop.toIso,
      }),
    });
    setDispatching(false);
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      setError(body?.error?.message ?? "Failed to send to drop board.");
      return;
    }
    setNoticeMsg("Sent to the drop board — officers can see this range.");
    window.dispatchEvent(new Event(TALLY_DROP_BOARD_REFRESH));
  }

  const showDropped = Boolean(drop);
  const allDropped =
    aggregates.length > 0 &&
    aggregates.every((a) => dropped.has(dropKey(a.itemId, a.tier)));
  const undroppedCount = aggregates.filter(
    (a) => !dropped.has(dropKey(a.itemId, a.tier)),
  ).length;

  // Click a header: ascending, then descending, then back to the default
  // (gear-slot) order. Ties keep the default order (Array.sort is stable).
  function toggleSort(key: SortKey) {
    setSort((cur) => {
      if (!cur || cur.key !== key) return { key, dir: "asc" };
      if (cur.dir === "asc") return { key, dir: "desc" };
      return null;
    });
  }

  function sortValue(row: ItemAggregateWithItem, key: SortKey): number | string {
    const dk = dropKey(row.itemId, row.tier);
    const isDropped = dropped.has(dk);
    switch (key) {
      case "item":
        return row.item.name.toLowerCase();
      case "tier":
        return row.tier * 10 + (row.item.enchantment ?? 0);
      case "approved":
        return row.approved;
      case "dropped":
        return isDropped ? 1 : 0;
      case "droppedCount":
        return isDropped ? row.approved : (drop?.baseDroppedCount[dk] ?? 0);
      case "requested":
        return row.requested;
      case "delivered":
        return row.regeared;
    }
  }

  const rows = sort
    ? [...baseRows].sort((a, b) => {
        const va = sortValue(a, sort.key);
        const vb = sortValue(b, sort.key);
        const cmp =
          typeof va === "string" && typeof vb === "string"
            ? va.localeCompare(vb)
            : (va as number) - (vb as number);
        return sort.dir === "asc" ? cmp : -cmp;
      })
    : baseRows;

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
          <div className="flex flex-wrap items-center gap-2">
            {drop?.canToggle && aggregates.length > 0 ? (
              <button
                type="button"
                onClick={() =>
                  void setAllDropped(
                    !aggregates.every((a) => dropped.has(dropKey(a.itemId, a.tier))),
                  )
                }
                disabled={bulkBusy}
                className="inline-flex h-8 items-center rounded-md border border-border bg-surface/60 px-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground transition-colors hover:bg-surface-raised/70 hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40"
              >
                {bulkBusy
                  ? "Updating…"
                  : aggregates.every((a) => dropped.has(dropKey(a.itemId, a.tier)))
                    ? "Clear all"
                    : "Mark all dropped"}
              </button>
            ) : null}
            {drop?.canToggle ? (
              <button
                type="button"
                onClick={() => void sendToDropBoard()}
                disabled={dispatching || bulkBusy || !allDropped}
                title={
                  allDropped
                    ? "Post this range to the officer drop board"
                    : `Mark every item dropped first (${undroppedCount} left)`
                }
                className={cn(
                  "inline-flex h-8 items-center rounded-md border px-3 text-xs font-semibold uppercase tracking-wider transition-colors",
                  "border-primary/50 bg-primary/15 text-primary hover:bg-primary/25",
                  "disabled:cursor-not-allowed disabled:opacity-40",
                )}
              >
                {dispatching ? "Sending…" : "Send to drop board"}
              </button>
            ) : null}
            <SummaryStrip summary={summary} />
          </div>
        </header>

        {error ? (
          <p className="text-xs text-destructive">{error}</p>
        ) : null}
        {noticeMsg ? (
          <p className="text-xs text-primary">{noticeMsg}</p>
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
                showDropped ? "min-w-[560px]" : "min-w-[440px]",
              )}
            >
              <colgroup>
                {showDropped ? <col className="w-[6%]" /> : null}
                <col className={showDropped ? "w-[28%]" : "w-[28%]"} />
                <col className="w-[10%]" />
                <col className={showDropped ? "w-[15%]" : "w-[18%]"} />
                {showDropped ? <col className="w-[21%]" /> : <col className="w-[18%]" />}
                <col className={showDropped ? "w-[20%]" : "w-[18%]"} />
              </colgroup>
              <thead>
                <tr className="text-[0.65rem] uppercase tracking-widest text-muted-foreground">
                  {showDropped ? (
                    <ColHead label="" title="Sort by dropped" sortKey="dropped" sort={sort} onSort={toggleSort} />
                  ) : null}
                  <ColHead label="Item" sortKey="item" sort={sort} onSort={toggleSort} left />
                  <ColHead label="Tier" sortKey="tier" sort={sort} onSort={toggleSort} />
                  <ColHead label="Approved" sortKey="approved" sort={sort} onSort={toggleSort} emphasis />
                  {showDropped ? (
                    <ColHead label="Dropped count" sortKey="droppedCount" sort={sort} onSort={toggleSort} />
                  ) : (
                    <ColHead label="Requested" sortKey="requested" sort={sort} onSort={toggleSort} />
                  )}
                  <ColHead label="Delivered" sortKey="delivered" sort={sort} onSort={toggleSort} delivered />
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const key = dropKey(row.itemId, row.tier);
                  const isDropped = dropped.has(key);
                  const droppedCount = isDropped
                    ? row.approved
                    : (drop?.baseDroppedCount[key] ?? 0);
                  return (
                    <TallyRow
                      key={key}
                      who={requesters?.[key]}
                      expanded={open.has(key)}
                      onExpand={() =>
                        setOpen((cur) => {
                          const next = new Set(cur);
                          if (next.has(key)) next.delete(key);
                          else next.add(key);
                          return next;
                        })
                      }
                      row={row}
                      showDropped={showDropped}
                      isDropped={isDropped}
                      droppedCount={droppedCount}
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
  left,
  title,
  sortKey,
  sort,
  onSort,
}: {
  label: string;
  emphasis?: boolean;
  delivered?: boolean;
  left?: boolean;
  title?: string;
  sortKey: SortKey;
  sort: { key: SortKey; dir: SortDir } | null;
  onSort: (key: SortKey) => void;
}) {
  const active = sort?.key === sortKey;
  const Icon = !active ? ArrowUpDown : sort.dir === "asc" ? ArrowUp : ArrowDown;
  return (
    <th
      aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}
      className={cn(
        "pb-1.5 font-medium tabular-nums",
        left ? "pr-3 text-left" : "px-2 text-center",
        emphasis && "text-primary",
        delivered && "text-emerald-800 dark:text-emerald-400/90",
      )}
    >
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        title={title ?? `Sort by ${label.toLowerCase()}`}
        aria-label={title ?? `Sort by ${label.toLowerCase()}`}
        className="inline-flex items-center gap-1 uppercase tracking-widest hover:text-foreground"
      >
        {label}
        <Icon className={cn("h-3 w-3", active ? "opacity-100" : "opacity-40")} />
      </button>
    </th>
  );
}

function TallyRow({
  who,
  expanded,
  onExpand,
  row,
  showDropped,
  isDropped,
  droppedCount,
  canToggle,
  busy,
  onToggle,
}: {
  who?: TallyRequester[];
  expanded: boolean;
  onExpand: () => void;
  row: ItemAggregateWithItem;
  showDropped: boolean;
  isDropped: boolean;
  droppedCount: number;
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

  const pendingCount = who ? who.filter((w) => w.status === "PENDING").length : 0;

  return (
    <>
    <tr className="border-t border-border/40">
      {showDropped ? (
          <td className="px-2 py-1 text-center">
            {canToggle ? (
              <label
                className={cn(
                  "inline-flex cursor-pointer items-center justify-center",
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
              </label>
            ) : isDropped ? (
              <Check className="mx-auto h-3.5 w-3.5 text-emerald-800 dark:text-emerald-400" />
            ) : (
              <span className="text-xs text-muted-foreground">—</span>
            )}
          </td>
      ) : null}
      <td className="truncate py-1 pr-3 text-foreground">
        {who && who.length > 0 ? (
          <button
            type="button"
            onClick={onExpand}
            aria-expanded={expanded}
            title="Show who requested this"
            className="inline-flex max-w-full items-center gap-1 text-left hover:text-primary"
          >
            <ChevronRight
              className={cn(
                "h-3 w-3 shrink-0 text-muted-foreground transition-transform",
                expanded && "rotate-90",
              )}
            />
            <span className="truncate">{row.item.name}</span>
            {pendingCount > 0 ? (
              <span className="ml-1 shrink-0 rounded bg-amber-100 px-1.5 py-px text-[0.6rem] font-medium uppercase tracking-wide text-amber-900 dark:bg-amber-400/20 dark:text-amber-200">
                {pendingCount === who!.length
                  ? "Pending"
                  : `+${pendingCount} pending`}
              </span>
            ) : null}
          </button>
        ) : (
          row.item.name
        )}
      </td>
      <td className="px-2 py-1 text-center font-mono text-xs uppercase tracking-wider text-muted-foreground">
        {tierLabel}
      </td>
      <NumCell
        value={row.approved}
        className={cn("font-semibold", row.approved > 0 && "text-primary")}
      />
      {showDropped ? (
        <>
          <NumCell
            value={droppedCount}
            className={cn(
              droppedCount > 0
                ? "font-semibold text-foreground"
                : "text-muted-foreground",
            )}
          />
        </>
      ) : (
        <NumCell value={row.requested} />
      )}
      <NumCell
        value={row.regeared}
        className={cn(row.regeared > 0 && "font-semibold text-emerald-800 dark:text-emerald-400")}
      />
    </tr>
    {expanded && who && who.length > 0 ? (
      <tr className="bg-surface/40">
        <td />
        <td colSpan={5} className="pb-2 pr-3 pt-0.5">
          <ul className="space-y-0.5 text-xs">
            {who.map((w) => (
              <li
                key={w.submissionId}
                className="flex flex-wrap items-baseline gap-x-2"
              >
                <a
                  href={w.href}
                  className="font-medium text-foreground underline-offset-2 hover:text-primary hover:underline"
                >
                  {w.name}
                </a>
                <span className="font-mono text-muted-foreground">×{w.quantity}</span>
                {w.status === "PENDING" ? (
                  <span className="rounded bg-amber-100 px-1.5 py-px text-[0.6rem] font-medium uppercase tracking-wide text-amber-900 dark:bg-amber-400/20 dark:text-amber-200">
                    Pending
                  </span>
                ) : null}
                <span className="text-muted-foreground">
                  {w.dateIso}
                  {w.approvedBy ? ` · approved by ${w.approvedBy}` : ""}
                  {w.status === "REGEARED" ? " · delivered" : ""}
                </span>
              </li>
            ))}
          </ul>
        </td>
      </tr>
    ) : null}
    </>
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
        "px-2 py-1 text-center font-mono tabular-nums text-foreground",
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

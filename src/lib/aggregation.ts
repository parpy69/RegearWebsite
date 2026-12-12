/**
 * Regear tally / aggregation.
 *
 * All counts flow through this one module so the officer dashboard, the
 * thread page, the category summary and any future export share identical
 * numbers.
 *
 * Status semantics (spec):
 *
 *   PENDING   — visible to officers, does NOT count toward the official tally
 *   APPROVED  — counts toward the required regear tally
 *   REJECTED  — never counted
 *   REGEARED  — counts as completed, remains in historical totals
 *
 * Derived buckets returned to callers:
 *
 *   requested = PENDING + APPROVED + REGEARED   (asked for by players)
 *   approved  = APPROVED + REGEARED             (officially agreed to)
 *   regeared  = REGEARED                        (already handed out)
 *   remaining = approved - regeared             (still to craft & deliver)
 *
 * The core function `aggregateRows` is pure — it takes any iterable of
 * `{itemId, quantity, status}` and folds them. The DB-facing wrappers
 * `aggregateWhere` / `threadTotals` / `categoryTotals` / `globalTotals`
 * simply build a Prisma `where` and pipe results through the same fold.
 */

import type { Prisma, SubmissionStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";

// -----------------------------------------------------------------------------
// Types
// -----------------------------------------------------------------------------

export type CountingStatus = Exclude<SubmissionStatus, "REJECTED">;

/**
 * Aggregation is keyed by (itemId, tier). "Cleric Cowl T7" and "Cleric Cowl
 * T8" are separate rows in every officer view so the crafter knows exactly
 * which tier to make.
 */
export interface ItemBuckets {
  itemId: string;
  tier: number;
  pending: number;
  approved: number;
  regeared: number;
}

/** Fully-derived per-(item, tier) aggregate returned to callers. */
export interface ItemAggregate {
  itemId: string;
  tier: number;
  requested: number;
  approved: number;
  regeared: number;
  remaining: number;
}

/** Aggregate + resolved item metadata (name, base tier, ...). */
export interface ItemAggregateWithItem extends ItemAggregate {
  item: {
    id: string;
    name: string;
    tier: number | null;
    enchantment: number | null;
    itemType: string | null;
    slot: string | null;
  };
}

/** Compose the Map key used by `aggregateRows`. Exported for tests. */
export function aggregateKey(itemId: string, tier: number): string {
  return `${itemId}#${tier}`;
}

/** Roll-up totals across the whole result set. */
export interface AggregateSummary {
  uniqueItems: number;
  totalRequested: number;
  totalApproved: number;
  totalRegeared: number;
  totalRemaining: number;
}

// -----------------------------------------------------------------------------
// Pure fold — the heart of the aggregation. Unit tested exhaustively.
// -----------------------------------------------------------------------------

export interface AggregationRow {
  itemId: string;
  tier: number;
  quantity: number;
  status: SubmissionStatus;
}

/**
 * Fold a stream of submission-item rows into per-(item, tier) buckets.
 * Rejected submissions are silently dropped. Non-integer / negative
 * quantities (or invalid tiers) are treated as 0 defensively — the DB
 * constraints already reject them, but this keeps the pure function safe
 * for arbitrary inputs (e.g. tests).
 */
export function aggregateRows(rows: Iterable<AggregationRow>): Map<string, ItemBuckets> {
  const acc = new Map<string, ItemBuckets>();
  for (const row of rows) {
    if (!row || !row.itemId) continue;
    if (row.status === "REJECTED") continue;
    const tier = Number.isFinite(row.tier) ? Math.floor(row.tier) : NaN;
    if (!Number.isFinite(tier) || tier <= 0) continue;
    const qty = Number.isFinite(row.quantity) && row.quantity > 0 ? Math.floor(row.quantity) : 0;
    if (qty === 0) continue;
    const key = aggregateKey(row.itemId, tier);
    const cur =
      acc.get(key) ??
      ({ itemId: row.itemId, tier, pending: 0, approved: 0, regeared: 0 } as ItemBuckets);
    switch (row.status) {
      case "PENDING":
        cur.pending += qty;
        break;
      case "APPROVED":
        cur.approved += qty;
        break;
      case "REGEARED":
        cur.regeared += qty;
        break;
    }
    acc.set(key, cur);
  }
  return acc;
}

/** Derive Requested/Approved/Regeared/Remaining from raw buckets. */
export function bucketsToAggregate(b: ItemBuckets): ItemAggregate {
  const requested = b.pending + b.approved + b.regeared;
  const approved = b.approved + b.regeared;
  const regeared = b.regeared;
  const remaining = Math.max(0, approved - regeared);
  return { itemId: b.itemId, tier: b.tier, requested, approved, regeared, remaining };
}

/**
 * Roll the buckets map into a fully-derived array. Sort defaults to "most
 * work still to do" first (remaining desc), then requested desc, then by
 * item id and tier — callers that have item metadata can re-sort.
 */
export function foldToAggregate(
  buckets: Map<string, ItemBuckets>,
): ItemAggregate[] {
  return [...buckets.values()]
    .map((b) => bucketsToAggregate(b))
    .sort(
      (a, b) =>
        b.remaining - a.remaining ||
        b.requested - a.requested ||
        a.itemId.localeCompare(b.itemId) ||
        b.tier - a.tier,
    );
}

export function summarize(aggregates: ItemAggregate[]): AggregateSummary {
  const s: AggregateSummary = {
    uniqueItems: aggregates.length,
    totalRequested: 0,
    totalApproved: 0,
    totalRegeared: 0,
    totalRemaining: 0,
  };
  for (const a of aggregates) {
    s.totalRequested += a.requested;
    s.totalApproved += a.approved;
    s.totalRegeared += a.regeared;
    s.totalRemaining += a.remaining;
  }
  return s;
}

// -----------------------------------------------------------------------------
// DB-backed queries — thin wrappers around a single core `aggregateWhere`.
// -----------------------------------------------------------------------------

/**
 * Aggregate every submission item whose parent submission matches `where`,
 * bucketed by status. Callers pass the exact Prisma filter they want —
 * `threadTotals`, `categoryTotals`, `globalTotals` are just three prebaked
 * filters over this same function.
 */
export async function aggregateWhere(
  where: Prisma.RegearSubmissionWhereInput,
): Promise<ItemAggregateWithItem[]> {
  // One round trip: pull every scoped SubmissionItem with the item metadata
  // and the parent submission's status. Postgres will use the
  // (regearThreadId, status) indexes on RegearSubmission plus the
  // (itemId) index on SubmissionItem.
  const rows = await prisma.submissionItem.findMany({
    where: { submission: where, notReturned: false },
    select: {
      itemId: true,
      tier: true,
      quantity: true,
      submission: { select: { status: true } },
      item: {
        select: {
          id: true,
          name: true,
          tier: true,
          enchantment: true,
          itemType: true,
          slot: true,
        },
      },
    },
  });

  const buckets = aggregateRows(
    rows.map((r) => ({
      itemId: r.itemId,
      tier: r.tier,
      quantity: r.quantity,
      status: r.submission.status,
    })),
  );

  const itemById = new Map(rows.map((r) => [r.itemId, r.item]));
  return foldToAggregate(buckets)
    .map((agg) => {
      const item = itemById.get(agg.itemId);
      if (!item) return null;
      return { ...agg, item };
    })
    .filter((x): x is ItemAggregateWithItem => x !== null)
    .sort(
      (a, b) =>
        b.remaining - a.remaining ||
        b.requested - a.requested ||
        a.item.name.localeCompare(b.item.name) ||
        b.tier - a.tier,
    );
}

/** Every submission in a single daily thread. */
export function threadTotals(threadId: string): Promise<ItemAggregateWithItem[]> {
  return aggregateWhere({ regearThreadId: threadId });
}

/**
 * Every submission in a category (all daily threads), optionally bounded to
 * a date range. `dateFrom` / `dateTo` are inclusive dates already
 * pre-normalised to guild-local calendar-day midnights.
 */
export function categoryTotals(
  categorySlug: string,
  opts: { from?: Date; to?: Date } = {},
): Promise<ItemAggregateWithItem[]> {
  const dateFilter: Prisma.DateTimeFilter = {};
  if (opts.from) dateFilter.gte = opts.from;
  if (opts.to) dateFilter.lte = opts.to;
  const threadWhere: Prisma.RegearThreadWhereInput = {
    category: { slug: categorySlug },
    ...(opts.from || opts.to ? { date: dateFilter } : {}),
  };
  return aggregateWhere({ regearThread: threadWhere });
}

/** Guild-wide aggregate. */
export function globalTotals(
  opts: { from?: Date; to?: Date } = {},
): Promise<ItemAggregateWithItem[]> {
  const dateFilter: Prisma.DateTimeFilter = {};
  if (opts.from) dateFilter.gte = opts.from;
  if (opts.to) dateFilter.lte = opts.to;
  if (opts.from || opts.to) {
    return aggregateWhere({ regearThread: { date: dateFilter } });
  }
  return aggregateWhere({});
}

// -----------------------------------------------------------------------------
// Submission counts (small companion helper for officer dashboards).
// -----------------------------------------------------------------------------

export interface SubmissionStatusCounts {
  pending: number;
  approved: number;
  regeared: number;
  rejected: number;
  total: number;
}

export async function submissionStatusCounts(
  where: Prisma.RegearSubmissionWhereInput = {},
): Promise<SubmissionStatusCounts> {
  const grouped = await prisma.regearSubmission.groupBy({
    by: ["status"],
    where,
    _count: { _all: true },
  });
  const counts: SubmissionStatusCounts = {
    pending: 0,
    approved: 0,
    regeared: 0,
    rejected: 0,
    total: 0,
  };
  for (const row of grouped) {
    const n = row._count._all;
    counts.total += n;
    switch (row.status) {
      case "PENDING":
        counts.pending += n;
        break;
      case "APPROVED":
        counts.approved += n;
        break;
      case "REGEARED":
        counts.regeared += n;
        break;
      case "REJECTED":
        counts.rejected += n;
        break;
    }
  }
  return counts;
}

/**
 * One round-trip for the overview "per category · today" grid: fold every
 * submission-item on `date` into a Map keyed by categoryId.
 */
export async function categoryTotalsByCategoryIdForDate(
  date: Date,
): Promise<Map<string, ItemAggregateWithItem[]>> {
  return categoryTotalsByCategoryId({ from: date, to: date });
}

/**
 * Guild-wide per-category aggregates for an optional inclusive date range.
 * Used by Overview (today) and Tally (range / all-time).
 */
export async function categoryTotalsByCategoryId(
  opts: { from?: Date; to?: Date } = {},
): Promise<Map<string, ItemAggregateWithItem[]>> {
  const dateFilter: Prisma.DateTimeFilter = {};
  if (opts.from) dateFilter.gte = opts.from;
  if (opts.to) dateFilter.lte = opts.to;
  const threadWhere: Prisma.RegearThreadWhereInput =
    opts.from || opts.to ? { date: dateFilter } : {};

  const rows = await prisma.submissionItem.findMany({
    where: {
      notReturned: false,
      submission:
        Object.keys(threadWhere).length > 0
          ? { regearThread: threadWhere }
          : {},
    },
    select: {
      itemId: true,
      tier: true,
      quantity: true,
      submission: {
        select: {
          status: true,
          regearThread: { select: { categoryId: true } },
        },
      },
      item: {
        select: {
          id: true,
          name: true,
          tier: true,
          enchantment: true,
          itemType: true,
          slot: true,
        },
      },
    },
  });

  const rowsByCat = new Map<string, AggregationRow[]>();
  const itemById = new Map<string, (typeof rows)[number]["item"]>();
  for (const r of rows) {
    itemById.set(r.itemId, r.item);
    const catId = r.submission.regearThread.categoryId;
    const list = rowsByCat.get(catId) ?? [];
    list.push({
      itemId: r.itemId,
      tier: r.tier,
      quantity: r.quantity,
      status: r.submission.status,
    });
    rowsByCat.set(catId, list);
  }

  const out = new Map<string, ItemAggregateWithItem[]>();
  for (const [catId, aggRows] of rowsByCat) {
    const aggregates = foldToAggregate(aggregateRows(aggRows))
      .map((agg) => {
        const item = itemById.get(agg.itemId);
        if (!item) return null;
        return { ...agg, item };
      })
      .filter((x): x is ItemAggregateWithItem => x !== null)
      .sort(
        (a, b) =>
          b.remaining - a.remaining ||
          b.requested - a.requested ||
          a.item.name.localeCompare(b.item.name) ||
          b.tier - a.tier,
      );
    out.set(catId, aggregates);
  }
  return out;
}

/** Pending submission counts for every category on a given calendar day. */
export async function pendingCountsByCategoryIdForDate(
  date: Date,
): Promise<Map<string, number>> {
  const rows = await prisma.regearSubmission.findMany({
    where: { status: "PENDING", regearThread: { date } },
    select: { regearThread: { select: { categoryId: true } } },
  });
  const out = new Map<string, number>();
  for (const r of rows) {
    const id = r.regearThread.categoryId;
    out.set(id, (out.get(id) ?? 0) + 1);
  }
  return out;
}


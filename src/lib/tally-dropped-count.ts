/**
 * Dropped-count rollup for the category tally.
 *
 * `CategoryTallyDrop` is stored per rangeKey (Today, Last 7 days, …). The
 * Approved column already sums the whole view. Dropped count must do the
 * same for *any* drop ticks that overlap the view — e.g. 3 daily ticks
 * inside a Last-7-days filter still show those 3 days' approved qty.
 */

import type { SubmissionStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { dropKey, type DropKey } from "@/lib/tally-drop";
import {
  parseTallyRangeKey,
  type TallyRangeBounds,
} from "@/lib/tally-range";

export interface DroppedCountRow {
  itemId: string;
  tier: number;
  quantity: number;
  status: SubmissionStatus;
  date: Date;
}

export interface StoredTallyDrop {
  itemId: string;
  tier: number;
  rangeKey: string;
}

function laterBound(a: Date | null, b: Date | null): Date | null {
  if (!a) return b;
  if (!b) return a;
  return a.getTime() >= b.getTime() ? a : b;
}

function earlierBound(a: Date | null, b: Date | null): Date | null {
  if (!a) return b;
  if (!b) return a;
  return a.getTime() <= b.getTime() ? a : b;
}

/** Inclusive intersection. `null` if the ranges do not overlap. */
export function intersectTallyBounds(
  a: TallyRangeBounds,
  b: TallyRangeBounds,
): TallyRangeBounds | null {
  const from = laterBound(a.from, b.from);
  const to = earlierBound(a.to, b.to);
  if (from && to && from.getTime() > to.getTime()) return null;
  return { from, to };
}

export function dateInTallyBounds(date: Date, bounds: TallyRangeBounds): boolean {
  const t = date.getTime();
  if (bounds.from && t < bounds.from.getTime()) return false;
  if (bounds.to && t > bounds.to.getTime()) return false;
  return true;
}

/**
 * Intervals that contribute to Dropped count when viewing `view`, excluding
 * the currently-open rangeKey (that tick is the checkbox — client treats it
 * as "whole view approved").
 */
export function dropCoverageExcludingRange(
  drops: StoredTallyDrop[],
  view: TallyRangeBounds,
  excludeRangeKey: string,
): Map<DropKey, TallyRangeBounds[]> {
  const out = new Map<DropKey, TallyRangeBounds[]>();
  for (const drop of drops) {
    if (drop.rangeKey === excludeRangeKey) continue;
    const parsed = parseTallyRangeKey(drop.rangeKey);
    if (!parsed) continue;
    const overlap = intersectTallyBounds(parsed, view);
    if (!overlap) continue;
    const key = dropKey(drop.itemId, drop.tier);
    const list = out.get(key) ?? [];
    list.push(overlap);
    out.set(key, list);
  }
  return out;
}

/**
 * Sum APPROVED+REGEARED qty per (item, tier) on days that fall in that
 * item's drop coverage. Same approved definition as `bucketsToAggregate`.
 */
export function foldDroppedCounts(
  rows: Iterable<DroppedCountRow>,
  coverage: Map<DropKey, TallyRangeBounds[]>,
): Map<DropKey, number> {
  const out = new Map<DropKey, number>();
  if (coverage.size === 0) return out;

  for (const row of rows) {
    if (!row?.itemId) continue;
    if (row.status !== "APPROVED" && row.status !== "REGEARED") continue;
    const qty =
      Number.isFinite(row.quantity) && row.quantity > 0
        ? Math.floor(row.quantity)
        : 0;
    if (qty === 0) continue;
    const key = dropKey(row.itemId, row.tier);
    const intervals = coverage.get(key);
    if (!intervals || intervals.length === 0) continue;
    if (!intervals.some((iv) => dateInTallyBounds(row.date, iv))) continue;
    out.set(key, (out.get(key) ?? 0) + qty);
  }
  return out;
}

export function droppedCountRecord(
  counts: Map<DropKey, number>,
): Record<DropKey, number> {
  return Object.fromEntries(counts) as Record<DropKey, number>;
}

/**
 * Load every drop for the category and the view's submission-item dates,
 * then roll Dropped count from overlapping rangeKeys (not just the open one).
 */
export async function loadCategoryDroppedCounts(opts: {
  categoryId: string;
  categorySlug: string;
  view: TallyRangeBounds;
  viewRangeKey: string;
}): Promise<{
  currentDropped: DropKey[];
  baseDroppedCount: Record<DropKey, number>;
}> {
  const dateFilter: { gte?: Date; lte?: Date } = {};
  if (opts.view.from) dateFilter.gte = opts.view.from;
  if (opts.view.to) dateFilter.lte = opts.view.to;

  const [dropRows, itemRows] = await Promise.all([
    prisma.categoryTallyDrop.findMany({
      where: { categoryId: opts.categoryId },
      select: { itemId: true, tier: true, rangeKey: true },
    }),
    prisma.submissionItem.findMany({
      where: {
        notReturned: false,
        submission: {
          regearThread: {
            category: { slug: opts.categorySlug },
            ...(opts.view.from || opts.view.to ? { date: dateFilter } : {}),
          },
        },
      },
      select: {
        itemId: true,
        tier: true,
        quantity: true,
        submission: {
          select: {
            status: true,
            regearThread: { select: { date: true } },
          },
        },
      },
    }),
  ]);

  const currentDropped = dropRows
    .filter((d) => d.rangeKey === opts.viewRangeKey)
    .map((d) => dropKey(d.itemId, d.tier));

  const coverage = dropCoverageExcludingRange(
    dropRows,
    opts.view,
    opts.viewRangeKey,
  );

  const counts = foldDroppedCounts(
    itemRows.map((r) => ({
      itemId: r.itemId,
      tier: r.tier,
      quantity: r.quantity,
      status: r.submission.status,
      date: r.submission.regearThread.date,
    })),
    coverage,
  );

  return {
    currentDropped,
    baseDroppedCount: droppedCountRecord(counts),
  };
}

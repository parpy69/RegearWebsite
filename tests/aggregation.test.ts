/**
 * Pure aggregation unit tests. These exercise the fold + derivation logic in
 * isolation — no DB, no Prisma. The DB-backed wrappers are covered by the
 * end-to-end smoke test (see `scripts/smoke-aggregation.mts`).
 *
 * Scenarios (mirror the spec):
 *
 *  1. One player with one item
 *  2. Multiple players with the same item
 *  3. Multiple quantities of the same item (same submission)
 *  4. Different items
 *  5. PENDING submissions do not count toward Approved
 *  6. APPROVED submissions count toward Approved but leave Remaining > 0
 *  7. REJECTED submissions never count
 *  8. Edited submissions (buckets recomputed from new quantities)
 *  9. Deleted submissions (removed rows drop out of the fold cleanly)
 * 10. Tier grouping — same item at different tiers stays as separate rows
 */

import { describe, expect, it } from "vitest";
import type { SubmissionStatus } from "@prisma/client";
import {
  aggregateRows,
  bucketsToAggregate,
  foldToAggregate,
  summarize,
  type AggregationRow,
} from "@/lib/aggregation";

const SCYTHE = "item_scythe";
const JACKET = "item_jacket";
const BOOTS = "item_boots";

// Default tier for the pre-tier scenarios — real production submissions are
// almost all T8, so this keeps the historical expectations meaningful.
const T = 8;

type Partial = { itemId: string; quantity: number; status: SubmissionStatus; tier?: number };

function row(r: Partial): AggregationRow {
  return { tier: T, ...r };
}

function agg(rows: Partial[]) {
  return foldToAggregate(aggregateRows(rows.map(row)));
}

function findByItem(rows: ReturnType<typeof foldToAggregate>, itemId: string) {
  const found = rows.find((r) => r.itemId === itemId);
  if (!found) throw new Error(`missing itemId ${itemId} in aggregate`);
  return found;
}

describe("aggregateRows — scenario 1: one player, one item", () => {
  it("APPROVED submission yields approved=1, requested=1, remaining=1", () => {
    const out = agg([{ itemId: SCYTHE, quantity: 1, status: "APPROVED" }]);
    expect(out).toHaveLength(1);
    expect(out[0]).toEqual({
      itemId: SCYTHE,
      tier: T,
      requested: 1,
      approved: 1,
      regeared: 0,
      remaining: 1,
    });
  });
});

describe("aggregateRows — scenario 2: multiple players, same item", () => {
  it("sums quantities across submissions", () => {
    const rows: Partial[] = Array.from({ length: 15 }, () => ({
      itemId: SCYTHE,
      quantity: 1,
      status: "APPROVED" as const,
    }));
    const out = agg(rows);
    expect(out).toHaveLength(1);
    expect(out[0].approved).toBe(15);
    expect(out[0].requested).toBe(15);
    expect(out[0].remaining).toBe(15);
  });
});

describe("aggregateRows — scenario 3: multiple quantities of the same item", () => {
  it("stacks larger quantities from the same submission", () => {
    const out = agg([
      { itemId: SCYTHE, quantity: 5, status: "APPROVED" },
      { itemId: SCYTHE, quantity: 3, status: "APPROVED" },
    ]);
    expect(out[0].approved).toBe(8);
  });
});

describe("aggregateRows — scenario 4: different items", () => {
  it("keeps items separated and correctly totalled", () => {
    const rows: Partial[] = [
      { itemId: SCYTHE, quantity: 1, status: "APPROVED" },
      { itemId: JACKET, quantity: 1, status: "APPROVED" },
      { itemId: SCYTHE, quantity: 1, status: "APPROVED" },
      { itemId: JACKET, quantity: 1, status: "APPROVED" },
      { itemId: SCYTHE, quantity: 1, status: "APPROVED" },
      { itemId: BOOTS, quantity: 1, status: "APPROVED" },
    ];
    const out = agg(rows);
    expect(out).toHaveLength(3);
    expect(findByItem(out, SCYTHE).approved).toBe(3);
    expect(findByItem(out, JACKET).approved).toBe(2);
    expect(findByItem(out, BOOTS).approved).toBe(1);
  });
});

describe("aggregateRows — scenario 5: PENDING doesn't count toward Approved", () => {
  it("appears in Requested but not Approved", () => {
    const out = agg([
      { itemId: SCYTHE, quantity: 4, status: "PENDING" },
      { itemId: SCYTHE, quantity: 1, status: "APPROVED" },
    ]);
    expect(out[0]).toEqual({
      itemId: SCYTHE,
      tier: T,
      requested: 5,
      approved: 1,
      regeared: 0,
      remaining: 1,
    });
  });
});

describe("aggregateRows — scenario 6: APPROVED counts, Remaining > 0", () => {
  it("mirrors spec example: 15/14/10/4", () => {
    const rows: Partial[] = [
      { itemId: SCYTHE, quantity: 1, status: "PENDING" },
      ...Array.from({ length: 4 }, () => ({
        itemId: SCYTHE,
        quantity: 1,
        status: "APPROVED" as const,
      })),
      ...Array.from({ length: 10 }, () => ({
        itemId: SCYTHE,
        quantity: 1,
        status: "REGEARED" as const,
      })),
    ];
    const out = agg(rows);
    expect(out[0]).toEqual({
      itemId: SCYTHE,
      tier: T,
      requested: 15,
      approved: 14,
      regeared: 10,
      remaining: 4,
    });
  });
});

describe("aggregateRows — scenario 7: REJECTED never counts", () => {
  it("drops rejected items from every bucket", () => {
    const out = agg([
      { itemId: SCYTHE, quantity: 1, status: "APPROVED" },
      { itemId: SCYTHE, quantity: 99, status: "REJECTED" },
      { itemId: JACKET, quantity: 5, status: "REJECTED" },
    ]);
    expect(out).toHaveLength(1);
    expect(out[0]).toEqual({
      itemId: SCYTHE,
      tier: T,
      requested: 1,
      approved: 1,
      regeared: 0,
      remaining: 1,
    });
  });
});

describe("aggregateRows — scenario 8: edited submissions", () => {
  it("recomputes from the current row set (quantity change)", () => {
    const initial = agg([{ itemId: SCYTHE, quantity: 3, status: "APPROVED" }]);
    const edited = agg([{ itemId: SCYTHE, quantity: 5, status: "APPROVED" }]);
    expect(initial[0].approved).toBe(3);
    expect(edited[0].approved).toBe(5);
  });

  it("moves quantity buckets when an item swap replaces one row", () => {
    const before = agg([{ itemId: SCYTHE, quantity: 1, status: "APPROVED" }]);
    const after = agg([{ itemId: BOOTS, quantity: 1, status: "APPROVED" }]);
    expect(before.map((r) => r.itemId)).toEqual([SCYTHE]);
    expect(after.map((r) => r.itemId)).toEqual([BOOTS]);
  });
});

describe("aggregateRows — scenario 9: deleted submissions", () => {
  it("simply disappears from the fold", () => {
    const both = agg([
      { itemId: SCYTHE, quantity: 1, status: "APPROVED" },
      { itemId: SCYTHE, quantity: 1, status: "APPROVED" },
    ]);
    const one = agg([{ itemId: SCYTHE, quantity: 1, status: "APPROVED" }]);
    const none = agg([]);
    expect(both[0].approved).toBe(2);
    expect(one[0].approved).toBe(1);
    expect(none).toEqual([]);
  });
});

describe("aggregateRows — scenario 10: tier grouping", () => {
  it("keeps same item at different tiers as distinct aggregate rows", () => {
    const out = agg([
      { itemId: SCYTHE, tier: 8, quantity: 2, status: "APPROVED" },
      { itemId: SCYTHE, tier: 7, quantity: 1, status: "APPROVED" },
      { itemId: SCYTHE, tier: 8, quantity: 1, status: "REGEARED" },
    ]);
    expect(out).toHaveLength(2);
    const t8 = out.find((r) => r.tier === 8)!;
    const t7 = out.find((r) => r.tier === 7)!;
    expect(t8).toMatchObject({
      itemId: SCYTHE,
      tier: 8,
      requested: 3,
      approved: 3,
      regeared: 1,
      remaining: 2,
    });
    expect(t7).toMatchObject({
      itemId: SCYTHE,
      tier: 7,
      requested: 1,
      approved: 1,
      regeared: 0,
      remaining: 1,
    });
  });

  it("sums quantities within one (item, tier) key", () => {
    const out = agg([
      { itemId: JACKET, tier: 7, quantity: 2, status: "APPROVED" },
      { itemId: JACKET, tier: 7, quantity: 3, status: "APPROVED" },
    ]);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ tier: 7, approved: 5 });
  });

  it("summarize() rolls tiers together for the strip totals", () => {
    const out = agg([
      { itemId: SCYTHE, tier: 8, quantity: 2, status: "APPROVED" },
      { itemId: SCYTHE, tier: 7, quantity: 1, status: "APPROVED" },
    ]);
    const s = summarize(out);
    expect(s.uniqueItems).toBe(2);
    expect(s.totalApproved).toBe(3);
  });
});

describe("aggregateRows — status transitions", () => {
  it("PENDING→APPROVED moves counts out of Requested-only into Approved", () => {
    const pending = agg([{ itemId: SCYTHE, quantity: 2, status: "PENDING" }]);
    const approved = agg([{ itemId: SCYTHE, quantity: 2, status: "APPROVED" }]);
    expect(pending[0]).toMatchObject({ requested: 2, approved: 0, remaining: 0 });
    expect(approved[0]).toMatchObject({ requested: 2, approved: 2, remaining: 2 });
  });

  it("APPROVED→REGEARED zeroes Remaining but keeps history", () => {
    const approved = agg([{ itemId: SCYTHE, quantity: 3, status: "APPROVED" }]);
    const regeared = agg([{ itemId: SCYTHE, quantity: 3, status: "REGEARED" }]);
    expect(approved[0]).toMatchObject({ approved: 3, regeared: 0, remaining: 3 });
    expect(regeared[0]).toMatchObject({ approved: 3, regeared: 3, remaining: 0 });
  });

  it("APPROVED→REJECTED removes the item from the aggregate entirely", () => {
    const approved = agg([{ itemId: SCYTHE, quantity: 3, status: "APPROVED" }]);
    const rejected = agg([{ itemId: SCYTHE, quantity: 3, status: "REJECTED" }]);
    expect(approved).toHaveLength(1);
    expect(rejected).toHaveLength(0);
  });
});

describe("aggregateRows — defensive handling", () => {
  it("ignores zero / negative / non-finite quantities", () => {
    const out = agg([
      { itemId: SCYTHE, quantity: 0, status: "APPROVED" },
      { itemId: SCYTHE, quantity: -5, status: "APPROVED" },
      { itemId: SCYTHE, quantity: Number.NaN, status: "APPROVED" },
      { itemId: SCYTHE, quantity: 2, status: "APPROVED" },
    ]);
    expect(out[0].approved).toBe(2);
  });

  it("floors fractional quantities (guardrail — DB stores ints)", () => {
    const out = agg([{ itemId: SCYTHE, quantity: 3.7, status: "APPROVED" }]);
    expect(out[0].approved).toBe(3);
  });

  it("skips rows with no itemId", () => {
    const out = agg([
      { itemId: "", quantity: 5, status: "APPROVED" },
      { itemId: SCYTHE, quantity: 1, status: "APPROVED" },
    ]);
    expect(out).toHaveLength(1);
    expect(out[0].itemId).toBe(SCYTHE);
  });

  it("skips rows with a non-finite tier", () => {
    const out = agg([
      { itemId: SCYTHE, tier: Number.NaN, quantity: 1, status: "APPROVED" },
      { itemId: SCYTHE, tier: 8, quantity: 2, status: "APPROVED" },
    ]);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ tier: 8, approved: 2 });
  });
});

describe("bucketsToAggregate — direct derivation checks", () => {
  it("matches the canonical formula", () => {
    expect(
      bucketsToAggregate({ itemId: "x", tier: 8, pending: 1, approved: 4, regeared: 10 }),
    ).toEqual({
      itemId: "x",
      tier: 8,
      requested: 15,
      approved: 14,
      regeared: 10,
      remaining: 4,
    });
  });

  it("clamps remaining at zero if regeared somehow exceeds approved", () => {
    expect(
      bucketsToAggregate({ itemId: "x", tier: 5, pending: 0, approved: 0, regeared: 3 }),
    ).toMatchObject({ approved: 3, regeared: 3, remaining: 0 });
  });
});

describe("foldToAggregate — sort order", () => {
  it("sorts by remaining desc, then requested desc, then itemId asc", () => {
    const out = agg([
      { itemId: "b_zero_remaining", quantity: 5, status: "REGEARED" },
      { itemId: "a_high_remaining", quantity: 10, status: "APPROVED" },
      { itemId: "c_low_remaining", quantity: 2, status: "APPROVED" },
    ]);
    expect(out.map((r) => r.itemId)).toEqual([
      "a_high_remaining",
      "c_low_remaining",
      "b_zero_remaining",
    ]);
  });

  it("ties break by tier desc (T8 before T7 for the same item)", () => {
    const out = agg([
      { itemId: SCYTHE, tier: 7, quantity: 1, status: "APPROVED" },
      { itemId: SCYTHE, tier: 8, quantity: 1, status: "APPROVED" },
    ]);
    expect(out.map((r) => r.tier)).toEqual([8, 7]);
  });
});

describe("summarize", () => {
  it("rolls totals across the aggregate list", () => {
    const out = agg([
      { itemId: SCYTHE, quantity: 3, status: "APPROVED" },
      { itemId: JACKET, quantity: 1, status: "PENDING" },
      { itemId: BOOTS, quantity: 2, status: "REGEARED" },
    ]);
    const s = summarize(out);
    expect(s).toEqual({
      uniqueItems: 3,
      totalRequested: 6,
      totalApproved: 5,
      totalRegeared: 2,
      totalRemaining: 3,
    });
  });
});

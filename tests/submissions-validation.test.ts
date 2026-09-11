import { describe, expect, it } from "vitest";
import {
  submissionItemsSchema,
  submissionMetadataSchema,
  submissionUpdateSchema,
} from "../src/lib/submissions";

describe("submissionItemsSchema", () => {
  it("requires at least one item", () => {
    const result = submissionItemsSchema.safeParse([]);
    expect(result.success).toBe(false);
  });

  it("caps single quantity at 999", () => {
    const result = submissionItemsSchema.safeParse([
      { itemId: "abc", tier: 8, quantity: 1000 },
    ]);
    expect(result.success).toBe(false);
  });

  it("requires a tier and rejects out-of-range values", () => {
    expect(
      submissionItemsSchema.safeParse([{ itemId: "abc", quantity: 1 }]).success,
    ).toBe(false);
    // Below the guild's T7 floor.
    expect(
      submissionItemsSchema.safeParse([{ itemId: "abc", tier: 6, quantity: 1 }]).success,
    ).toBe(false);
    // Above T11 ceiling.
    expect(
      submissionItemsSchema.safeParse([{ itemId: "abc", tier: 12, quantity: 1 }]).success,
    ).toBe(false);
    expect(
      submissionItemsSchema.safeParse([{ itemId: "abc", tier: 8.5, quantity: 1 }]).success,
    ).toBe(false);
  });

  it("accepts T7 through T11", () => {
    for (const t of [7, 8, 9, 10, 11] as const) {
      const parsed = submissionItemsSchema.parse([
        { itemId: "abc", tier: t, quantity: 1 },
      ]);
      expect(parsed[0].tier).toBe(t);
    }
  });

  it("collapses duplicate (itemId, tier) entries by summing quantities", () => {
    const parsed = submissionItemsSchema.parse([
      { itemId: "abc", tier: 8, quantity: 2 },
      { itemId: "abc", tier: 8, quantity: 3 },
      { itemId: "xyz", tier: 8, quantity: 1 },
    ]);
    expect(parsed).toEqual([
      { itemId: "abc", tier: 8, quantity: 5 },
      { itemId: "xyz", tier: 8, quantity: 1 },
    ]);
  });

  it("keeps the same itemId at different tiers as separate entries", () => {
    const parsed = submissionItemsSchema.parse([
      { itemId: "abc", tier: 10, quantity: 2 },
      { itemId: "abc", tier: 9, quantity: 1 },
    ]);
    expect(parsed).toEqual([
      { itemId: "abc", tier: 10, quantity: 2 },
      { itemId: "abc", tier: 9, quantity: 1 },
    ]);
  });

  it("clamps sums back into range", () => {
    const parsed = submissionItemsSchema.parse([
      { itemId: "abc", tier: 8, quantity: 900 },
      { itemId: "abc", tier: 8, quantity: 900 },
    ]);
    expect(parsed[0].quantity).toBe(999);
  });

  it("rejects lists over 30 entries", () => {
    const many = Array.from({ length: 31 }, (_, i) => ({
      itemId: `id-${i}`,
      tier: 8,
      quantity: 1,
    }));
    expect(submissionItemsSchema.safeParse(many).success).toBe(false);
  });

  it("requires positive integer quantities", () => {
    expect(
      submissionItemsSchema.safeParse([{ itemId: "abc", tier: 8, quantity: 0 }]).success,
    ).toBe(false);
    expect(
      submissionItemsSchema.safeParse([{ itemId: "abc", tier: 8, quantity: -1 }]).success,
    ).toBe(false);
    expect(
      submissionItemsSchema.safeParse([{ itemId: "abc", tier: 8, quantity: 1.5 }]).success,
    ).toBe(false);
  });
});

describe("submissionMetadataSchema", () => {
  const baseValid = {
    categorySlug: "dps",
    date: "2026-08-28",
    items: [{ itemId: "abc", tier: 8, quantity: 1 }],
  };

  it("accepts a minimal valid payload", () => {
    const parsed = submissionMetadataSchema.parse(baseValid);
    expect(parsed.categorySlug).toBe("dps");
    expect(parsed.date).toBe("2026-08-28");
    expect(parsed.items[0].itemId).toBe("abc");
    expect(parsed.items[0].tier).toBe(8);
    expect(parsed.notes).toBeUndefined();
  });

  it("rejects unknown category slugs", () => {
    const result = submissionMetadataSchema.safeParse({
      ...baseValid,
      categorySlug: "not-a-real-category",
    });
    expect(result.success).toBe(false);
  });

  it("rejects malformed dates", () => {
    for (const bad of ["2026/08/28", "26-08-28", "2026-13-01", "2026-02-30"]) {
      expect(
        submissionMetadataSchema.safeParse({ ...baseValid, date: bad }).success,
      ).toBe(false);
    }
  });

  it("keeps deathTime as free-form text", () => {
    const parsed = submissionMetadataSchema.parse({
      ...baseValid,
      deathTime: "14 UTC",
    });
    expect(parsed.deathTime).toBe("14 UTC");
  });

  it("caps deathTime at 40 chars", () => {
    const result = submissionMetadataSchema.safeParse({
      ...baseValid,
      deathTime: "x".repeat(41),
    });
    expect(result.success).toBe(false);
  });

  it("caps notes length", () => {
    const long = "x".repeat(2001);
    const result = submissionMetadataSchema.safeParse({
      ...baseValid,
      notes: long,
    });
    expect(result.success).toBe(false);
  });
});

describe("submissionUpdateSchema", () => {
  it("accepts a fully empty patch", () => {
    const parsed = submissionUpdateSchema.parse({});
    expect(parsed.items).toBeUndefined();
    expect(parsed.notes).toBeUndefined();
  });

  it("still enforces the one-item minimum when items are provided", () => {
    expect(submissionUpdateSchema.safeParse({ items: [] }).success).toBe(false);
  });

  it("accepts a thread-category slug for officer moves", () => {
    expect(submissionUpdateSchema.parse({ categorySlug: "healer" }).categorySlug).toBe(
      "healer",
    );
  });

  it("rejects roster-only flags as a move target", () => {
    expect(
      submissionUpdateSchema.safeParse({ categorySlug: "t10-regear" }).success,
    ).toBe(false);
  });
});

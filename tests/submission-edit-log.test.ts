import { describe, expect, it } from "vitest";
import {
  diffSubmissionItems,
  formatEditEntry,
  type ItemSnap,
} from "../src/lib/submission-edit-log";

const cowl = (tier: number, qty: number): ItemSnap => ({
  itemId: "cowl",
  name: "Cleric Cowl",
  tier,
  quantity: qty,
});
const mace = (tier: number, qty: number): ItemSnap => ({
  itemId: "mace",
  name: "Heavy Mace",
  tier,
  quantity: qty,
});

describe("diffSubmissionItems", () => {
  it("detects added and removed items", () => {
    const entries = diffSubmissionItems([cowl(8, 1), mace(8, 1)], [cowl(8, 1)]);
    expect(entries).toEqual([
      { kind: "removed", name: "Heavy Mace", tier: 8, quantity: 1 },
    ]);
    expect(
      diffSubmissionItems([cowl(8, 1)], [cowl(8, 1), mace(8, 2)]),
    ).toEqual([{ kind: "added", name: "Heavy Mace", tier: 8, quantity: 2 }]);
  });

  it("detects a tier change on the same item", () => {
    expect(diffSubmissionItems([cowl(9, 1)], [cowl(8, 1)])).toEqual([
      { kind: "tier", name: "Cleric Cowl", fromTier: 9, toTier: 8, quantity: 1 },
    ]);
  });

  it("detects quantity changes", () => {
    expect(diffSubmissionItems([cowl(8, 1)], [cowl(8, 3)])).toEqual([
      { kind: "qty", name: "Cleric Cowl", tier: 8, from: 1, to: 3 },
    ]);
  });

  it("returns nothing when lists match", () => {
    expect(diffSubmissionItems([cowl(8, 1), mace(8, 1)], [mace(8, 1), cowl(8, 1)])).toEqual(
      [],
    );
  });
});

describe("formatEditEntry", () => {
  it("renders item and move lines", () => {
    expect(
      formatEditEntry({ kind: "added", name: "Heavy Mace", tier: 8, quantity: 1 }),
    ).toBe("Added T8 Heavy Mace ×1");
    expect(
      formatEditEntry({
        kind: "tier",
        name: "Cleric Cowl",
        fromTier: 9,
        toTier: 8,
        quantity: 1,
      }),
    ).toBe("Cleric Cowl T9 → T8");
    expect(
      formatEditEntry({ kind: "moved", fromDate: "2026-09-03", toDate: "2026-09-02" }),
    ).toBe("Moved CTA day 2026-09-03 → 2026-09-02");
    expect(
      formatEditEntry({
        kind: "moved",
        fromDate: "2026-09-03",
        toDate: "2026-09-03",
        fromCategory: "DPS",
        toCategory: "Healer",
      }),
    ).toBe("Moved DPS → Healer");
    expect(
      formatEditEntry({
        kind: "moved",
        fromDate: "2026-09-03",
        toDate: "2026-09-02",
        fromCategory: "DPS",
        toCategory: "Healer",
      }),
    ).toBe("Moved DPS 2026-09-03 → Healer 2026-09-02");
  });
});

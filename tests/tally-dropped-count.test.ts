import { describe, expect, it } from "vitest";
import { parseDateOnly } from "@/lib/date";
import { dropKey } from "@/lib/tally-drop";
import {
  dateInTallyBounds,
  dropCoverageExcludingRange,
  foldDroppedCounts,
  intersectTallyBounds,
  type DroppedCountRow,
  type StoredTallyDrop,
} from "@/lib/tally-dropped-count";
import { parseTallyRangeKey, tallyRangeKey } from "@/lib/tally-range";

const SHOES = "item_royal_shoes";
const ARMOR = "item_guardian_armor";
const T = 8;

function day(iso: string): Date {
  const d = parseDateOnly(iso);
  if (!d) throw new Error(`bad day ${iso}`);
  return d;
}

function drop(
  itemId: string,
  rangeKey: string,
  tier = T,
): StoredTallyDrop {
  return { itemId, tier, rangeKey };
}

function approved(
  itemId: string,
  iso: string,
  qty: number,
  status: DroppedCountRow["status"] = "APPROVED",
  tier = T,
): DroppedCountRow {
  return { itemId, tier, quantity: qty, status, date: day(iso) };
}

describe("parseTallyRangeKey", () => {
  it("round-trips all / bounded / open-ended keys", () => {
    expect(parseTallyRangeKey("all")).toEqual({ from: null, to: null });
    expect(parseTallyRangeKey(tallyRangeKey("2026-09-01", "2026-09-07"))).toEqual({
      from: day("2026-09-01"),
      to: day("2026-09-07"),
    });
    expect(parseTallyRangeKey(tallyRangeKey("2026-09-03", "2026-09-03"))).toEqual({
      from: day("2026-09-03"),
      to: day("2026-09-03"),
    });
    expect(parseTallyRangeKey("2026-09-01:")).toEqual({
      from: day("2026-09-01"),
      to: null,
    });
    expect(parseTallyRangeKey(":2026-09-07")).toEqual({
      from: null,
      to: day("2026-09-07"),
    });
  });

  it("rejects garbage", () => {
    expect(parseTallyRangeKey("nope")).toBeNull();
    expect(parseTallyRangeKey("2026-13-01:2026-09-07")).toBeNull();
  });
});

describe("intersectTallyBounds", () => {
  it("clips a daily tick to a 7-day view", () => {
    const view = { from: day("2026-09-01"), to: day("2026-09-07") };
    const tick = { from: day("2026-09-03"), to: day("2026-09-03") };
    expect(intersectTallyBounds(tick, view)).toEqual(tick);
  });

  it("returns null when the drop is outside the view", () => {
    const view = { from: day("2026-09-01"), to: day("2026-09-07") };
    const tick = { from: day("2026-08-30"), to: day("2026-08-30") };
    expect(intersectTallyBounds(tick, view)).toBeNull();
  });

  it("keeps an all-time drop as the whole view", () => {
    const view = { from: day("2026-09-01"), to: day("2026-09-07") };
    expect(intersectTallyBounds({ from: null, to: null }, view)).toEqual(view);
  });
});

describe("dateInTallyBounds", () => {
  it("is inclusive on both ends", () => {
    const iv = { from: day("2026-09-01"), to: day("2026-09-03") };
    expect(dateInTallyBounds(day("2026-09-01"), iv)).toBe(true);
    expect(dateInTallyBounds(day("2026-09-03"), iv)).toBe(true);
    expect(dateInTallyBounds(day("2026-09-04"), iv)).toBe(false);
  });
});

describe("foldDroppedCounts — Last 7 days with 3 daily ticks", () => {
  const view = { from: day("2026-09-01"), to: day("2026-09-07") };
  const viewKey = tallyRangeKey("2026-09-01", "2026-09-07");

  it("sums only the days that were marked dropped", () => {
    const coverage = dropCoverageExcludingRange(
      [
        drop(SHOES, tallyRangeKey("2026-09-01", "2026-09-01")),
        drop(SHOES, tallyRangeKey("2026-09-03", "2026-09-03")),
        drop(SHOES, tallyRangeKey("2026-09-05", "2026-09-05")),
      ],
      view,
      viewKey,
    );

    const counts = foldDroppedCounts(
      [
        approved(SHOES, "2026-09-01", 20),
        approved(SHOES, "2026-09-02", 15),
        approved(SHOES, "2026-09-03", 13),
        approved(SHOES, "2026-09-04", 10),
        approved(SHOES, "2026-09-05", 10),
        approved(SHOES, "2026-09-06", 11),
        approved(SHOES, "2026-09-07", 10),
      ],
      coverage,
    );

    expect(counts.get(dropKey(SHOES, T))).toBe(43);
  });

  it("does not double-count overlapping drop ranges", () => {
    const coverage = dropCoverageExcludingRange(
      [
        drop(SHOES, tallyRangeKey("2026-09-01", "2026-09-03")),
        drop(SHOES, tallyRangeKey("2026-09-03", "2026-09-03")),
      ],
      view,
      viewKey,
    );

    const counts = foldDroppedCounts(
      [
        approved(SHOES, "2026-09-01", 20),
        approved(SHOES, "2026-09-02", 10),
        approved(SHOES, "2026-09-03", 13),
        approved(SHOES, "2026-09-04", 10),
      ],
      coverage,
    );

    expect(counts.get(dropKey(SHOES, T))).toBe(43);
  });

  it("ignores the current view rangeKey (checkbox owns that)", () => {
    const coverage = dropCoverageExcludingRange(
      [
        drop(SHOES, viewKey),
        drop(SHOES, tallyRangeKey("2026-09-01", "2026-09-01")),
      ],
      view,
      viewKey,
    );

    const counts = foldDroppedCounts(
      [
        approved(SHOES, "2026-09-01", 20),
        approved(SHOES, "2026-09-02", 15),
      ],
      coverage,
    );

    expect(counts.get(dropKey(SHOES, T))).toBe(20);
  });

  it("ignores PENDING and REJECTED qty", () => {
    const coverage = dropCoverageExcludingRange(
      [drop(SHOES, tallyRangeKey("2026-09-01", "2026-09-01"))],
      view,
      viewKey,
    );

    const counts = foldDroppedCounts(
      [
        approved(SHOES, "2026-09-01", 5, "APPROVED"),
        approved(SHOES, "2026-09-01", 3, "REGEARED"),
        approved(SHOES, "2026-09-01", 99, "PENDING"),
        approved(SHOES, "2026-09-01", 99, "REJECTED"),
      ],
      coverage,
    );

    expect(counts.get(dropKey(SHOES, T))).toBe(8);
  });

  it("keeps items isolated", () => {
    const coverage = dropCoverageExcludingRange(
      [drop(SHOES, tallyRangeKey("2026-09-01", "2026-09-01"))],
      view,
      viewKey,
    );

    const counts = foldDroppedCounts(
      [
        approved(SHOES, "2026-09-01", 20),
        approved(ARMOR, "2026-09-01", 57, "APPROVED", 9),
      ],
      coverage,
    );

    expect(counts.get(dropKey(SHOES, T))).toBe(20);
    expect(counts.has(dropKey(ARMOR, 9))).toBe(false);
  });

  it("counts a Last-7-days tick when viewing a single day inside it", () => {
    const today = { from: day("2026-09-05"), to: day("2026-09-05") };
    const todayKey = tallyRangeKey("2026-09-05", "2026-09-05");
    const coverage = dropCoverageExcludingRange(
      [drop(SHOES, tallyRangeKey("2026-09-01", "2026-09-07"))],
      today,
      todayKey,
    );

    const counts = foldDroppedCounts(
      [
        approved(SHOES, "2026-09-05", 12),
        approved(SHOES, "2026-09-06", 10),
      ],
      coverage,
    );

    expect(counts.get(dropKey(SHOES, T))).toBe(12);
  });
});

import { describe, expect, it } from "vitest";
import { ITEM_SEEDS } from "../src/lib/item-seeds";
import { ITEM_TIER_OPTIONS } from "../src/lib/item-tiers";
import {
  allowedTiersForItem,
  formatAllowedTiers,
  hasBsShoeTierException,
  snapItemTier,
} from "../src/lib/item-tier-locks";

describe("allowedTiersForItem", () => {
  it("locks Heavy Mace to T8 only", () => {
    expect(allowedTiersForItem("Heavy Mace")).toEqual([8]);
    expect(allowedTiersForItem("heavy  mace")).toEqual([8]);
  });

  it("locks BMS / Black Monk Stave to T7", () => {
    expect(allowedTiersForItem("BMS")).toEqual([7]);
    expect(allowedTiersForItem("Black Monk Staff")).toEqual([7]);
    expect(allowedTiersForItem("Black Monk Stave")).toEqual([7]);
  });

  it("locks Brimstone to T9–T11", () => {
    expect(allowedTiersForItem("Brimstone")).toEqual([11, 10, 9]);
  });

  it("locks heads like Druid Cowl to T8–T9", () => {
    expect(allowedTiersForItem("Druid Cowl")).toEqual([9, 8]);
  });

  it("locks fists / T9–T10 weapons", () => {
    expect(allowedTiersForItem("Hellfire Hands")).toEqual([10, 9]);
    expect(allowedTiersForItem("Aegis Shield")).toEqual([10, 9]);
    expect(allowedTiersForItem("Astral Aegis Shield")).toEqual([10, 9]);
  });

  it("keeps shoes T8 unless Runho/Rookie BS", () => {
    expect(allowedTiersForItem("Mistwalker Shoes")).toEqual([8]);
    expect(
      allowedTiersForItem("Mistwalker Shoes", { allowBsShoeTiers: true }),
    ).toEqual([9, 8]);
    expect(
      allowedTiersForItem("Cultist Sandals", { allowBsShoeTiers: true }),
    ).toEqual([9, 8]);
  });

  it("does not widen non-shoe T8 locks for BS", () => {
    expect(
      allowedTiersForItem("Heavy Mace", { allowBsShoeTiers: true }),
    ).toEqual([8]);
  });

  it("leaves unlisted catalog items on the full guild range", () => {
    for (const name of [
      "Incubus Mace",
      "Great Frost Staff",
      "Energy Shaper",
      "Cultist Robe",
    ]) {
      expect(allowedTiersForItem(name)).toEqual([...ITEM_TIER_OPTIONS]);
    }
  });
});

describe("snapItemTier", () => {
  it("keeps a still-legal preferred tier", () => {
    expect(snapItemTier([10, 9], 10)).toBe(10);
  });

  it("falls back to T8 when allowed", () => {
    expect(snapItemTier([9, 8], 11)).toBe(8);
  });

  it("falls back to the lowest allowed when T8 is not in range", () => {
    expect(snapItemTier([11, 10, 9], 8)).toBe(9);
    expect(snapItemTier([7], 8)).toBe(7);
  });
});

describe("hasBsShoeTierException", () => {
  it("is true for assigned Runho/Rookie BS or those threads", () => {
    expect(hasBsShoeTierException(["dps", "runho-bs"])).toBe(true);
    expect(hasBsShoeTierException(["rookie-bs"])).toBe(true);
    expect(hasBsShoeTierException(["dps"], "runho-bs")).toBe(true);
    expect(hasBsShoeTierException([], "rookie-bs")).toBe(true);
    expect(hasBsShoeTierException(["dps", "tank"])).toBe(false);
    expect(hasBsShoeTierException(["dps"], "tank")).toBe(false);
  });
});

describe("formatAllowedTiers", () => {
  it("prints ascending labels", () => {
    expect(formatAllowedTiers([11, 10, 9])).toBe("T9, T10, T11");
  });
});

describe("catalog coverage", () => {
  it("every seed item is either locked or explicitly unlisted", () => {
    const unlisted = new Set([
      "Incubus Mace",
      "Great Frost Staff",
      "Energy Shaper",
      "Cultist Robe",
    ]);
    for (const seed of ITEM_SEEDS) {
      const allowed = allowedTiersForItem(seed.name);
      if (unlisted.has(seed.name)) {
        expect(allowed).toEqual([...ITEM_TIER_OPTIONS]);
      } else {
        expect(
          allowed,
          `${seed.name} should have a lock`,
        ).not.toEqual([...ITEM_TIER_OPTIONS]);
      }
    }
  });
});

import { describe, expect, it } from "vitest";
import { ITEM_SEEDS } from "../src/lib/item-seeds";
import { ITEM_TIER_OPTIONS } from "../src/lib/item-tiers";
import {
  allowedTiersForItem,
  formatAllowedTiers,
  hasBsShoeTierException,
  hasT10TierAccess,
  hasBrimstoneT11Access,
  snapItemTier,
  unlocksAllItemTiers,
  actorUnlocksAllItemTiers,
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

  it("locks Brimstone to T9 unless T10 regear is flagged", () => {
    expect(allowedTiersForItem("Brimstone")).toEqual([9]);
    expect(allowedTiersForItem("Brimstone", { hasT10Regear: true })).toEqual([
      11, 10, 9,
    ]);
  });

  it("locks heads like Druid Cowl to T8–T9", () => {
    expect(allowedTiersForItem("Druid Cowl")).toEqual([9, 8]);
  });

  it("locks fists / T9–T10 weapons to T9 without T10 regear", () => {
    expect(allowedTiersForItem("Hellfire Hands")).toEqual([9]);
    expect(allowedTiersForItem("Aegis Shield")).toEqual([9]);
    expect(
      allowedTiersForItem("Hellfire Hands", { hasT10Regear: true }),
    ).toEqual([10, 9]);
    expect(
      allowedTiersForItem("Astral Aegis Shield", { hasT10Regear: true }),
    ).toEqual([10, 9]);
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

  it("lets anyone on Gucci pick T10/T11 without the T10 roster", () => {
    expect(allowedTiersForItem("Heavy Mace", { unlockAllTiers: true })).toEqual(
      [...ITEM_TIER_OPTIONS],
    );
    expect(
      allowedTiersForItem("Incubus Mace", { unlockAllTiers: true }),
    ).toEqual([...ITEM_TIER_OPTIONS]);
    expect(
      allowedTiersForItem("Cultist Robe", { unlockAllTiers: true }),
    ).toEqual([...ITEM_TIER_OPTIONS]);
    expect(
      allowedTiersForItem("Hellfire Hands", { unlockAllTiers: true }),
    ).toEqual([...ITEM_TIER_OPTIONS]);
    expect(allowedTiersForItem("Brimstone", { unlockAllTiers: true })).toEqual([
      ...ITEM_TIER_OPTIONS,
    ]);
    expect(
      allowedTiersForItem("Royal Armor", { unlockAllTiers: true }),
    ).toEqual([...ITEM_TIER_OPTIONS]);
  });

  it("locks Dragonslayer Jacket to T8–T9 on BS, T10 on Gucci, T9 on DPS", () => {
    expect(allowedTiersForItem("Dragonslayer Jacket")).toEqual([9, 8]);
    expect(
      allowedTiersForItem("Dragonslayer Jacket", {
        unlockAllTiers: true,
        threadSlug: "gucci-regears",
      }),
    ).toEqual([10]);
    expect(
      allowedTiersForItem("dragon slayer jacket", {
        unlockAllTiers: true,
        threadSlug: "gucci-regears",
      }),
    ).toEqual([10]);
    expect(
      allowedTiersForItem("Dragonslayer Jacket", {
        unlockAllTiers: true,
        threadSlug: "runho-bs",
      }),
    ).toEqual([...ITEM_TIER_OPTIONS]);
    expect(
      allowedTiersForItem("Dragonslayer Jacket", {
        unlockAllTiers: true,
        threadSlug: "dps",
      }),
    ).toEqual([9]);
  });

  it("does not widen non-shoe T8 locks for BS", () => {
    expect(
      allowedTiersForItem("Heavy Mace", { allowBsShoeTiers: true }),
    ).toEqual([8]);
  });

  it("locks Energy Shaper and Great Frost Staff to T9 without T10 regear", () => {
    expect(allowedTiersForItem("Energy Shaper")).toEqual([9]);
    expect(allowedTiersForItem("Great Frost Staff")).toEqual([9]);
    expect(
      allowedTiersForItem("Energy Shaper", { hasT10Regear: true }),
    ).toEqual([10, 9]);
  });

  it("grants T10 access to T10 approved, Runho, Rookie and Akorthus BS rosters", () => {
    expect(hasT10TierAccess(["t10-regear"])).toBe(true);
    expect(hasT10TierAccess(["dps", "runho-bs"])).toBe(true);
    expect(hasT10TierAccess(["rookie-bs"])).toBe(true);
    expect(hasT10TierAccess(["dps", "tank", "akorthus-bs"])).toBe(true);
    expect(hasT10TierAccess(["dps", "tank"])).toBe(false);
  });

  it("lets Akorthus BS pick T10 items and still T11 Brimstone", () => {
    const akorthus = {
      hasT10Regear: hasT10TierAccess(["akorthus-bs"]),
      hasBrimstoneT11: hasBrimstoneT11Access(["akorthus-bs"]),
      threadSlug: "akorthus-bs",
    };
    expect(allowedTiersForItem("Hellfire Hands", akorthus)).toEqual([10, 9]);
    expect(allowedTiersForItem("Energy Shaper", akorthus)).toEqual([10, 9]);
    expect(allowedTiersForItem("Brimstone", akorthus)).toEqual([11, 10, 9]);
  });

  it("gives Akorthus BS T11 Brimstone only", () => {
    expect(hasBrimstoneT11Access(["akorthus-bs"])).toBe(true);
    expect(hasBrimstoneT11Access(["runho-bs"])).toBe(false);
    expect(allowedTiersForItem("Brimstone", { hasBrimstoneT11: true })).toEqual(
      [11, 9],
    );
    expect(
      allowedTiersForItem("Hellfire Hands", { hasBrimstoneT11: true }),
    ).toEqual([9]);
    expect(
      allowedTiersForItem("Heavy Mace", {
        hasBrimstoneT11: true,
      }),
    ).toEqual([8]);
  });

  it("keeps Royal Armor T8 unless the submitter has T10 access", () => {
    expect(allowedTiersForItem("Royal Armor")).toEqual([8]);
    expect(allowedTiersForItem("royal armor", { threadSlug: "tank" })).toEqual([
      8,
    ]);
    expect(allowedTiersForItem("Royal Armor", { hasT10Regear: true })).toEqual([
      9, 8,
    ]);
    expect(allowedTiersForItem("Royal Armor", { bypassT10Lock: true })).toEqual(
      [9, 8],
    );
  });

  it.each(["Royal Robe", "Royal Jacket", "Feyscale Robe"])(
    "keeps %s T8 unless the submitter has T10 access",
    (name) => {
      expect(allowedTiersForItem(name)).toEqual([8]);
      expect(allowedTiersForItem(name, { hasT10Regear: true })).toEqual([9, 8]);
      expect(allowedTiersForItem(name, { bypassT10Lock: true })).toEqual([
        9, 8,
      ]);
    },
  );

  it("lets ADMIN/OWNER bypass the T10 roster gate", () => {
    expect(
      allowedTiersForItem("Hellfire Hands", { bypassT10Lock: true }),
    ).toEqual([10, 9]);
  });

  it("locks Cultist Robe to T9", () => {
    expect(allowedTiersForItem("Cultist Robe")).toEqual([9]);
  });

  it("locks Incubus Mace to T7, or T7–T8 for Runho/Rookie BS", () => {
    expect(allowedTiersForItem("Incubus Mace")).toEqual([7]);
    expect(
      allowedTiersForItem("Incubus Mace", { allowBsShoeTiers: true }),
    ).toEqual([8, 7]);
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

  it("does not treat Gucci Return as a BS exception", () => {
    expect(hasBsShoeTierException([], "gucci-regears")).toBe(false);
    expect(unlocksAllItemTiers("gucci-regears")).toBe(true);
    expect(unlocksAllItemTiers("dps")).toBe(false);
  });

  it("lets ADMIN/OWNER unlock tiers, not members or officers", () => {
    expect(actorUnlocksAllItemTiers("ADMIN")).toBe(true);
    expect(actorUnlocksAllItemTiers("OWNER")).toBe(true);
    expect(actorUnlocksAllItemTiers("OFFICER")).toBe(false);
    expect(actorUnlocksAllItemTiers("MEMBER")).toBe(false);
  });
});

describe("formatAllowedTiers", () => {
  it("prints ascending labels", () => {
    expect(formatAllowedTiers([11, 10, 9])).toBe("T9, T10, T11");
  });
});

describe("catalog coverage", () => {
  it("every seed item has a lock", () => {
    for (const seed of ITEM_SEEDS) {
      expect(
        allowedTiersForItem(seed.name),
        `${seed.name} should have a lock`,
      ).not.toEqual([...ITEM_TIER_OPTIONS]);
    }
  });

  it("uses the tiers set on an item added on the site, but not over a lock", () => {
    const itemTiers = [8, 10];
    expect(allowedTiersForItem("Brand New Item", { itemTiers })).toEqual([8]);
    expect(
      allowedTiersForItem("Brand New Item", { itemTiers, hasT10Regear: true }),
    ).toEqual([10, 8]);
    expect(allowedTiersForItem("HOJ", { itemTiers: [9] })).toEqual([8]);
  });
});

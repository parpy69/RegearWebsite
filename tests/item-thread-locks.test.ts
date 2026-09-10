import { describe, expect, it } from "vitest";
import {
  formatItemThreadRestriction,
  itemAllowedOnThread,
  itemVisibleInSearch,
} from "../src/lib/item-thread-locks";

describe("itemAllowedOnThread", () => {
  it("lets unrestricted items through on any thread", () => {
    expect(itemAllowedOnThread("Heavy Mace", "dps")).toBe(true);
    expect(itemAllowedOnThread("Assassin Jacket", "tank")).toBe(true);
    expect(itemAllowedOnThread("Heavy Mace", "runho-bs")).toBe(true);
  });

  it("limits Dragonslayer Jacket to BS, Gucci, and T10-approved DPS", () => {
    expect(itemAllowedOnThread("Dragonslayer Jacket", "runho-bs")).toBe(true);
    expect(itemAllowedOnThread("Dragonslayer Jacket", "rookie-bs")).toBe(true);
    expect(itemAllowedOnThread("Dragonslayer Jacket", "akorthus-bs")).toBe(true);
    expect(itemAllowedOnThread("Dragonslayer Jacket", "gucci-regears")).toBe(true);
    expect(itemAllowedOnThread("dragon slayer jacket", "runho-bs")).toBe(true);
    expect(itemAllowedOnThread("Dragonslayer Jacket", "dps")).toBe(false);
    expect(
      itemAllowedOnThread("Dragonslayer Jacket", "dps", { hasT10: true }),
    ).toBe(true);
    expect(itemAllowedOnThread("Dragonslayer Jacket", "tank")).toBe(false);
    expect(itemAllowedOnThread("Dragonslayer Jacket", "healer")).toBe(false);
    expect(itemAllowedOnThread("Dragonslayer Jacket", "support")).toBe(false);
  });

  it("limits Dragonslayer Hood to Tank only", () => {
    expect(itemAllowedOnThread("Dragonslayer Hood", "tank")).toBe(true);
    expect(itemAllowedOnThread("dragon slayer hood", "tank")).toBe(true);
    expect(itemAllowedOnThread("Dragonslayer Hood", "dps")).toBe(false);
    expect(itemAllowedOnThread("Dragonslayer Hood", "runho-bs")).toBe(false);
    expect(itemAllowedOnThread("Dragonslayer Hood", "gucci-regears")).toBe(false);
  });
});

describe("itemVisibleInSearch", () => {
  it("hides Dragonslayer unless the picker is on a legal thread", () => {
    expect(itemVisibleInSearch("Dragonslayer Jacket")).toBe(false);
    expect(itemVisibleInSearch("Dragonslayer Jacket", "dps")).toBe(false);
    expect(
      itemVisibleInSearch("Dragonslayer Jacket", "dps", { hasT10: true }),
    ).toBe(true);
    expect(itemVisibleInSearch("Dragonslayer Jacket", "rookie-bs")).toBe(true);
    expect(itemVisibleInSearch("Dragonslayer Hood", "tank")).toBe(true);
    expect(itemVisibleInSearch("Dragonslayer Hood", "dps")).toBe(false);
    expect(itemVisibleInSearch("Heavy Mace", "dps")).toBe(true);
    expect(itemVisibleInSearch("Heavy Mace")).toBe(true);
  });
});

describe("formatItemThreadRestriction", () => {
  it("names the legal threads", () => {
    expect(formatItemThreadRestriction("Dragonslayer Jacket")).toContain("Rookie BS");
    expect(formatItemThreadRestriction("Dragonslayer Jacket")).toContain("Gucci Return");
    expect(formatItemThreadRestriction("Dragonslayer Jacket")).toContain("DPS");
    expect(formatItemThreadRestriction("Dragonslayer Jacket", "dps")).toContain(
      "T10",
    );
    expect(formatItemThreadRestriction("Dragonslayer Hood")).toContain("Tank");
    expect(formatItemThreadRestriction("Dragonslayer Hood")).not.toContain("DPS");
  });
});

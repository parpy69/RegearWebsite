import { describe, expect, it } from "vitest";
import { sortItemsByGearSlot, slotRank } from "../src/lib/item-slot-order";

const row = (name: string, slot: string | null, tier = 8) => ({
  tier,
  item: { name, slot },
});

describe("slotRank", () => {
  it("orders weapon → offhand → helm → chest → boots", () => {
    expect(slotRank("mainhand")).toBeLessThan(slotRank("offhand"));
    expect(slotRank("offhand")).toBeLessThan(slotRank("head"));
    expect(slotRank("head")).toBeLessThan(slotRank("chest"));
    expect(slotRank("chest")).toBeLessThan(slotRank("shoes"));
  });
});

describe("sortItemsByGearSlot", () => {
  it("puts the Baldros kit in gear order", () => {
    const sorted = sortItemsByGearSlot([
      row("Guardian Armor", "chest", 9),
      row("Hellion Hood", "head", 8),
      row("Royal Shoes", "shoes", 8),
      row("TrueBolt Hammer", "mainhand", 8),
    ]);
    expect(sorted.map((r) => r.item.name)).toEqual([
      "TrueBolt Hammer",
      "Hellion Hood",
      "Guardian Armor",
      "Royal Shoes",
    ]);
  });

  it("keeps offhands after weapons", () => {
    const sorted = sortItemsByGearSlot([
      row("Caitiff Shield", "offhand"),
      row("Heavy Mace", "mainhand"),
    ]);
    expect(sorted.map((r) => r.item.name)).toEqual(["Heavy Mace", "Caitiff Shield"]);
  });
});

import { describe, expect, it } from "vitest";
import {
  CATEGORY_SEEDS,
  getCategorySeed,
  isKnownCategorySlug,
} from "@/lib/categories";

describe("category seeds", () => {
  it("contains exactly the 7 required categories", () => {
    const names = CATEGORY_SEEDS.map((c) => c.name);
    expect(names).toEqual([
      "Tank",
      "DPS",
      "Healer",
      "Support",
      "Runho BS",
      "Rookie BS",
      "Akorthus BS",
    ]);
    expect(CATEGORY_SEEDS.length).toBe(7);
  });

  it("has URL-safe unique slugs", () => {
    const slugs = CATEGORY_SEEDS.map((c) => c.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const slug of slugs) {
      expect(slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    }
  });

  it("uses the expected slug for each name", () => {
    expect(getCategorySeed("tank")?.name).toBe("Tank");
    expect(getCategorySeed("dps")?.name).toBe("DPS");
    expect(getCategorySeed("healer")?.name).toBe("Healer");
    expect(getCategorySeed("support")?.name).toBe("Support");
    expect(getCategorySeed("runho-bs")?.name).toBe("Runho BS");
    expect(getCategorySeed("rookie-bs")?.name).toBe("Rookie BS");
    expect(getCategorySeed("akorthus-bs")?.name).toBe("Akorthus BS");
  });

  it("rejects unknown slugs", () => {
    expect(isKnownCategorySlug("wizard")).toBe(false);
    expect(isKnownCategorySlug("TANK")).toBe(false); // slugs are lowercase
    expect(isKnownCategorySlug("")).toBe(false);
    expect(isKnownCategorySlug("../etc")).toBe(false);
    expect(getCategorySeed("wizard")).toBeUndefined();
  });

  it("accepts every known slug", () => {
    for (const c of CATEGORY_SEEDS) {
      expect(isKnownCategorySlug(c.slug)).toBe(true);
    }
  });
});

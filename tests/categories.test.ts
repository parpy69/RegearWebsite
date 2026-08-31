import { describe, expect, it } from "vitest";
import {
  CATEGORY_SEEDS,
  GUCCI_REGEARS_SLUG,
  T10_REGEAR_SLUG,
  categoryHasThreads,
  categoryIsOpenToAll,
  getCategorySeed,
  isAssignableCategorySlug,
  isKnownCategorySlug,
  isThreadCategorySlug,
} from "@/lib/categories";

describe("category seeds", () => {
  it("contains the required categories in seed order", () => {
    const names = CATEGORY_SEEDS.map((c) => c.name);
    expect(names).toEqual([
      "Tank",
      "DPS",
      "Healer",
      "Support",
      "Runho BS",
      "Rookie BS",
      "Akorthus BS",
      "Gucci Regears",
      "T10 regear",
    ]);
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
    expect(getCategorySeed(GUCCI_REGEARS_SLUG)?.name).toBe("Gucci Regears");
    expect(getCategorySeed(T10_REGEAR_SLUG)?.name).toBe("T10 regear");
  });

  it("treats Gucci as an open thread, not a combat-role chip", () => {
    expect(isThreadCategorySlug(GUCCI_REGEARS_SLUG)).toBe(true);
    expect(categoryHasThreads(GUCCI_REGEARS_SLUG)).toBe(true);
    expect(categoryIsOpenToAll(GUCCI_REGEARS_SLUG)).toBe(true);
    expect(isAssignableCategorySlug(GUCCI_REGEARS_SLUG)).toBe(false);
    expect(categoryIsOpenToAll("tank")).toBe(false);
    expect(isAssignableCategorySlug("tank")).toBe(true);
    expect(isThreadCategorySlug(T10_REGEAR_SLUG)).toBe(false);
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

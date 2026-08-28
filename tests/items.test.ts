import { describe, expect, it } from "vitest";
import { normalizeItemName, isValidItemName } from "../src/lib/items";

describe("normalizeItemName", () => {
  it("collapses trivial casing differences", () => {
    expect(normalizeItemName("Infernal Scythe")).toBe("infernal scythe");
    expect(normalizeItemName("INFERNAL SCYTHE")).toBe("infernal scythe");
    expect(normalizeItemName("infernal scythe")).toBe("infernal scythe");
  });

  it("trims and collapses internal whitespace", () => {
    expect(normalizeItemName("  Infernal   Scythe ")).toBe("infernal scythe");
    expect(normalizeItemName("Infernal\tScythe")).toBe("infernal scythe");
    expect(normalizeItemName("Infernal\u00A0Scythe")).toBe("infernal scythe");
  });

  it("treats common Albion items identically across capitalisation forms", () => {
    const forms = [
      "Royal Jacket",
      "royal jacket",
      "ROYAL  JACKET",
      "  royal jacket  ",
      "Royal\tJacket",
    ];
    const normalised = forms.map(normalizeItemName);
    for (const n of normalised) expect(n).toBe("royal jacket");
  });

  it("stably normalises unicode compatibility forms", () => {
    // fullwidth "royal jacket" — should normalise to plain ASCII via NFKC
    const wide = "Ｒｏｙａｌ Ｊａｃｋｅｔ";
    expect(normalizeItemName(wide)).toBe("royal jacket");
  });

  it("keeps apostrophes intact so items like \"Elder's Cape\" work", () => {
    expect(normalizeItemName("Elder's Cape")).toBe("elder's cape");
    expect(normalizeItemName("ELDER'S CAPE")).toBe("elder's cape");
  });
});

describe("isValidItemName", () => {
  it("accepts sane names", () => {
    expect(isValidItemName("Infernal Scythe")).toBe(true);
    expect(isValidItemName("A".padEnd(120, "a"))).toBe(true);
  });

  it("rejects too-short or too-long names", () => {
    expect(isValidItemName("")).toBe(false);
    expect(isValidItemName(" ")).toBe(false);
    expect(isValidItemName("x")).toBe(false); // 1 char after normalisation
    expect(isValidItemName("a".repeat(121))).toBe(false);
  });
});

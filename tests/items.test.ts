import { describe, expect, it } from "vitest";
import {
  normalizeItemName,
  isValidItemName,
  itemMatchesSearch,
  itemSearchCorpus,
  scoreItemSearch,
  tokenizeSearchQuery,
} from "../src/lib/items";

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

  it("does not throw on unpaired surrogates (IME / backspace edge cases)", () => {
    expect(() => normalizeItemName("\uD800")).not.toThrow();
    expect(() => normalizeItemName("甲\uD800乙")).not.toThrow();
    expect(normalizeItemName("\uD800")).toBe("");
    expect(normalizeItemName("王\uDC00者")).toBe("王者");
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

describe("item search matching", () => {
  const mercenaryJacket = normalizeItemName("Mercenary Jacket");

  it("tokenizes queries", () => {
    expect(tokenizeSearchQuery("  Merc   Jacket ")).toEqual(["merc", "jacket"]);
  });

  it("matches guild shorthand across abbreviated words", () => {
    expect(itemMatchesSearch(mercenaryJacket, ["merc", "jacket"])).toBe(true);
    expect(itemMatchesSearch(mercenaryJacket, ["mercenary", "jack"])).toBe(true);
  });

  it("still matches contiguous substrings", () => {
    expect(itemMatchesSearch(mercenaryJacket, ["mercenary"])).toBe(true);
    expect(itemMatchesSearch(mercenaryJacket, ["jacket"])).toBe(true);
  });

  it("ranks ordered word-prefix matches above scattered hits", () => {
    expect(
      scoreItemSearch(mercenaryJacket, ["merc", "jacket"]),
    ).toBeLessThan(scoreItemSearch(mercenaryJacket, ["jacket", "merc"]));
  });

  it("rejects unrelated queries", () => {
    expect(itemMatchesSearch(mercenaryJacket, ["royal", "boots"])).toBe(false);
  });

  it("HOJ matches Hand of Justice via seed alias", () => {
    const corpus = itemSearchCorpus(normalizeItemName("HOJ"));
    expect(corpus).toContain("hand of justice");
    expect(
      itemMatchesSearch(corpus, tokenizeSearchQuery("Hand of Justice")),
    ).toBe(true);
    expect(itemMatchesSearch(corpus, tokenizeSearchQuery("hand of"))).toBe(true);
    expect(itemMatchesSearch(corpus, tokenizeSearchQuery("HOJ"))).toBe(true);
  });

  it("Spirithunter matches Spirit Hunter via seed alias", () => {
    const corpus = itemSearchCorpus(normalizeItemName("Spirithunter"));
    expect(corpus).toContain("spirit hunter");
    expect(
      itemMatchesSearch(corpus, tokenizeSearchQuery("Spirit Hunter")),
    ).toBe(true);
    expect(itemMatchesSearch(corpus, tokenizeSearchQuery("spirit"))).toBe(true);
  });

  it("BMS matches Black Monk Staff via seed alias", () => {
    const corpus = itemSearchCorpus(normalizeItemName("BMS"));
    expect(corpus).toContain("black monk staff");
    expect(
      itemMatchesSearch(corpus, tokenizeSearchQuery("Black Monk Staff")),
    ).toBe(true);
    expect(itemMatchesSearch(corpus, tokenizeSearchQuery("black monk"))).toBe(
      true,
    );
    expect(itemMatchesSearch(corpus, tokenizeSearchQuery("BMS"))).toBe(true);
  });

  it("matches Simplified and Traditional Chinese aliases; display name stays English key", () => {
    const hoj = itemSearchCorpus(normalizeItemName("HOJ"));
    expect(itemMatchesSearch(hoj, tokenizeSearchQuery("正义之手大锤"))).toBe(true);
    expect(itemMatchesSearch(hoj, tokenizeSearchQuery("正義之手"))).toBe(true);
    expect(itemMatchesSearch(hoj, tokenizeSearchQuery("正义"))).toBe(true);

    const bms = itemSearchCorpus(normalizeItemName("BMS"));
    expect(itemMatchesSearch(bms, tokenizeSearchQuery("黑僧棍"))).toBe(true);

    const stalker = itemSearchCorpus(normalizeItemName("Stalker Jacket"));
    expect(itemMatchesSearch(stalker, tokenizeSearchQuery("尾行外套"))).toBe(
      true,
    );
    expect(itemMatchesSearch(stalker, tokenizeSearchQuery("潛行者外套"))).toBe(
      true,
    );
  });
});

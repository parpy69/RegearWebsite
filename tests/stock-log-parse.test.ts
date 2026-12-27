import { describe, expect, it } from "vitest";
import {
  buildStockNameIndex,
  countLines,
  parseStockLog,
  stockNameKey,
} from "@/lib/stock-log-parse";

const row = (time: string, item: string, ench: number, amount: number) =>
  [`12/16/2026 ${time}`, "Skye", item, String(ench), "2", String(amount)]
    .map((c) => `"${c}"`)
    .join("\t");
const HEADER = '"Date"\t"Player"\t"Item"\t"Enchantment"\t"Quality"\t"Amount"';
const LOG = [
  HEADER,
  row("17:00:00", "Elder's Hand of Justice", 0, 10),
  row("17:00:01", "Grandmaster's Hand of Justice", 1, 5),
  row("17:00:01", "Grandmaster's Hand of Justice", 1, 5),
  row("17:00:02", "Elder's Hand of Justice", 1, 4),
  row("17:00:03", "Elder's Hand of Justice", 0, -3),
].join("\n");
const base = { subtractRemovals: false, skipRepeats: true };

describe("parseStockLog", () => {
  it("adds tier + enchantment, counts repeats once, ignores withdrawals", () => {
    const r = parseStockLog(LOG, base);
    expect(r.totals.get("handofjustice#8")?.quantity).toBe(15);
    expect(r.totals.get("handofjustice#9")?.quantity).toBe(4);
    expect(r.repeatedLines).toBe(1);
    expect(r.removed).toBe(3);
  });

  it("subtracts withdrawals when asked", () => {
    const r = parseStockLog(LOG, { ...base, subtractRemovals: true });
    expect(r.totals.get("handofjustice#8")?.quantity).toBe(12);
  });

  it("adds nothing when the same log is pasted again", () => {
    const first = parseStockLog(LOG, base);
    const again = parseStockLog(LOG, {
      ...base,
      alreadySaved: countLines(first.countedLines),
    });
    expect(again.deposited).toBe(0);
    expect(parseStockLog(LOG, { ...base, after: first.newestAt }).deposited).toBe(0);
  });

  it("maps game names to site names", () => {
    const index = buildStockNameIndex([{ id: "a", name: "HOJ" }]);
    expect(index.get(stockNameKey("Hand of Justice"))).toBe("a");
    expect(index.get(stockNameKey("HOJ"))).toBe("a");
  });

  it("matches an item added on the site by its chest-log name", () => {
    const index = buildStockNameIndex([
      { id: "b", name: "Twinblade", gameName: "Phantom Twinblade" },
    ]);
    expect(index.get(stockNameKey("Phantom Twinblade"))).toBe("b");
  });
});

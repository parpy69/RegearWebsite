/**
 * Reads Albion chest logs ("Date Player Item Enchantment Quality Amount",
 * tab separated) into pieces per game item + guild tier. Pure, no DB.
 */

const TIER_WORDS: Record<string, number> = {
  "beginner's": 1,
  "novice's": 2,
  "journeyman's": 3,
  "adept's": 4,
  "expert's": 5,
  "master's": 6,
  "grandmaster's": 7,
  "elder's": 8,
};

/** Lowest tier used for regears; anything below is left out of the stock. */
export const MIN_STOCK_TIER = 7;

export function stockNameKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/\bstave\b/g, "staff")
    .replace(/[^a-z0-9]/g, "");
}

/** Site item name → what the game calls it (only where they differ). */
const GAME_NAMES: Record<string, string[]> = {
  "1H Arcane": ["Arcane Staff"],
  "1H Hammer": ["Hammer"],
  "1H Mace": ["Mace"],
  "1H Nature": ["Nature Staff"],
  "Astral Aegis Shield": ["Astral Aegis"],
  Badon: ["Bow of Badon"],
  BMS: ["Black Monk Stave"],
  BattleBracer: ["Battle Bracers"],
  Bedrock: ["Bedrock Mace"],
  Blazing: ["Blazing Staff"],
  Brimstone: ["Brimstone Staff"],
  Camlan: ["Camlann Mace"],
  Carioncaller: ["Carrioncaller"],
  Carving: ["Carving Sword"],
  Damnation: ["Damnation Staff"],
  Dreadstorm: ["Dreadstorm Monarch"],
  Earthrune: ["Earthrune Staff"],
  Enigmatic: ["Enigmatic Staff"],
  "Eye of Secret": ["Eye of Secrets"],
  "Fist of Ava": ["Fists of Avalon"],
  Forgehammer: ["Forge Hammers"],
  "Great Arcane": ["Great Arcane Staff"],
  HOJ: ["Hand of Justice"],
  Hoarfrost: ["Hoarfrost Staff"],
  Icicle: ["Icicle Staff"],
  "Iron Clad": ["Iron-clad Staff"],
  Lifecurse: ["Lifecurse Staff"],
  Locus: ["Malevolent Locus"],
  Oathkeeper: ["Oathkeepers"],
  Occult: ["Occult Staff"],
  Permafrost: ["Permafrost Prism"],
  "Purity Sandals": ["Sandals of Purity"],
  Ravenstrike: ["Ravenstrike Cestus"],
  Rootbound: ["Rootbound Staff"],
  Rotcaller: ["Rotcaller Staff"],
  "Sarco Shield": ["Sarcophagus"],
  "Shoe of Tenacity": ["Shoes of Tenacity"],
  "Spiked Gauntlet": ["Spiked Gauntlets"],
  "Tenacity Hood": ["Hood of Tenacity"],
  Weeping: ["Weeping Repeater"],
  Witchwork: ["Witchwork Staff"],
};

/** Lookup from any known spelling to the site's item id. */
export function buildStockNameIndex(
  items: Array<{ id: string; name: string; gameName?: string | null }>,
): Map<string, string> {
  const index = new Map<string, string>();
  for (const item of items) {
    if (item.gameName) index.set(stockNameKey(item.gameName), item.id);
    for (const alias of GAME_NAMES[item.name] ?? []) {
      index.set(stockNameKey(alias), item.id);
    }
  }
  // A real site name always wins over an alias.
  for (const item of items) index.set(stockNameKey(item.name), item.id);
  return index;
}

export interface StockLogOptions {
  /** Subtract withdrawal lines; otherwise only deposits are counted. */
  subtractRemovals: boolean;
  /** Count a line that appears twice in one log only once. */
  skipRepeats: boolean;
  /** Lines already saved from earlier logs (line → times seen). */
  alreadySaved?: Map<string, number>;
  /** Skip lines at or before this moment (already in the last full count). */
  after?: Date | null;
}

export interface ParsedStockLog {
  /** Net pieces, keyed `${gameNameKey}#${tier}`. */
  totals: Map<string, { name: string; tier: number; quantity: number }>;
  /** Lines that were counted, for `StockLog.rawText`. */
  countedLines: string[];
  newestAt: Date | null;
  deposited: number;
  removed: number;
  /** Extra copies of identical lines inside the pasted text. */
  repeatedLines: number;
  skippedSaved: number;
  skippedOld: number;
  lowTierPieces: number;
  unreadable: string[];
}

const cleanCell = (s: string | undefined) =>
  (s ?? "").trim().replace(/^"(.*)"$/, "$1").trim();

/** "12/16/2026 17:52:29" (month/day/year, game time = UTC). */
function parseWhen(s: string): Date | null {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(s);
  if (!m) return null;
  const d = new Date(
    Date.UTC(+m[3], +m[1] - 1, +m[2], +m[4], +m[5], +(m[6] ?? 0)),
  );
  return Number.isNaN(d.getTime()) ? null : d;
}

export function countLines(lines: Iterable<string>): Map<string, number> {
  const out = new Map<string, number>();
  for (const l of lines) out.set(l, (out.get(l) ?? 0) + 1);
  return out;
}

export function parseStockLog(
  text: string,
  opts: StockLogOptions,
): ParsedStockLog {
  const out: ParsedStockLog = {
    totals: new Map(),
    countedLines: [],
    newestAt: null,
    deposited: 0,
    removed: 0,
    repeatedLines: 0,
    skippedSaved: 0,
    skippedOld: 0,
    lowTierPieces: 0,
    unreadable: [],
  };
  const seen = new Map<string, number>();

  for (const raw of text.replace(/\r/g, "").split("\n")) {
    if (!raw.trim()) continue;
    const c = raw.split("\t").map(cleanCell);
    if (c[0].toLowerCase() === "date") continue;

    const when = parseWhen(c[0]);
    const amount = Number(c[5]);
    if (c.length < 6 || !when || !c[2] || !Number.isInteger(amount)) {
      out.unreadable.push(raw.trim().slice(0, 160));
      continue;
    }
    const line = c.slice(0, 6).join("\t");
    const nth = (seen.get(line) ?? 0) + 1;
    seen.set(line, nth);

    if (opts.after && when.getTime() <= opts.after.getTime()) {
      out.skippedOld += 1;
      continue;
    }
    if (nth <= (opts.alreadySaved?.get(line) ?? 0)) {
      out.skippedSaved += 1;
      continue;
    }
    if (nth > 1) {
      out.repeatedLines += 1;
      if (opts.skipRepeats) continue;
    }
    if (amount < 0) {
      out.removed += -amount;
      if (!opts.subtractRemovals) continue;
    } else {
      out.deposited += amount;
    }

    if (!out.newestAt || when > out.newestAt) out.newestAt = when;
    out.countedLines.push(line);

    const space = c[2].indexOf(" ");
    const base = TIER_WORDS[c[2].slice(0, space).toLowerCase()];
    const tier = base ? Math.min(base + (Number(c[3]) || 0), 11) : 0;
    if (tier < MIN_STOCK_TIER) {
      out.lowTierPieces += Math.abs(amount);
      continue;
    }
    const name = c[2].slice(space + 1).trim();
    const key = `${stockNameKey(name)}#${tier}`;
    const row = out.totals.get(key) ?? { name, tier, quantity: 0 };
    row.quantity += amount;
    out.totals.set(key, row);
  }
  return out;
}

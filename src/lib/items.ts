import type { Item } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ITEM_ZH_ALIASES } from "@/lib/item-aliases-zh";
import { ITEM_SEEDS } from "@/lib/item-seeds";
import { itemVisibleInSearch } from "@/lib/item-thread-locks";

/**
 * Canonical name normalization.
 *
 * Applied everywhere an item name enters the system (seeds, admin creation,
 * user input) so that:
 *
 *   "Infernal Scythe" === "infernal scythe" === "  Infernal   Scythe  "
 *
 * The unique index on `Item.normalizedName` in the DB is the ultimate
 * defence against duplicates.
 *
 * IME input (Chinese/Japanese/etc.) + backspace can briefly produce unpaired
 * UTF-16 surrogates; `String.normalize` throws on those, which used to 500
 * the search API. Strip them first and never let normalize blow up search.
 */
function stripUnpairedSurrogates(raw: string): string {
  return raw.replace(
    /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g,
    "",
  );
}

export function normalizeItemName(raw: string): string {
  let s = stripUnpairedSurrogates(String(raw ?? ""));
  try {
    s = s.normalize("NFKC");
  } catch {
    // Keep the stripped string if NFKC rejects it.
  }
  return s
    .replace(/\u00A0/g, " ")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
}

/** True when the display name normalizes to something usable. */
export function isValidItemName(raw: string): boolean {
  const n = normalizeItemName(raw);
  return n.length >= 2 && n.length <= 120;
}

/**
 * normalizedName → search aliases (English long names + Simplified/Traditional
 * Chinese). Display `Item.name` stays guild English/shorthand for officers.
 */
const ITEM_ALIASES_BY_NAME: ReadonlyMap<string, readonly string[]> = (() => {
  const m = new Map<string, string[]>();
  for (const seed of ITEM_SEEDS) {
    const key = normalizeItemName(seed.name);
    const zh = ITEM_ZH_ALIASES[seed.name] ?? [];
    const aliases = [...new Set([...(seed.aliases ?? []), ...zh])]
      .map(normalizeItemName)
      .filter((a) => a.length >= 2 && a !== key);
    if (aliases.length === 0) continue;
    m.set(key, aliases);
  }
  return m;
})();

/** Name + aliases joined for match/score (aliases never replace display name). */
export function itemSearchCorpus(normalizedName: string): string {
  const aliases = ITEM_ALIASES_BY_NAME.get(normalizedName);
  if (!aliases?.length) return normalizedName;
  return `${normalizedName} ${aliases.join(" ")}`;
}

function normalizedNamesMatchingAliases(tokens: string[]): string[] {
  const hits: string[] = [];
  for (const [name, aliases] of ITEM_ALIASES_BY_NAME) {
    if (aliases.some((alias) => itemMatchesSearch(alias, tokens))) {
      hits.push(name);
    }
  }
  return hits;
}

// -----------------------------------------------------------------------------
// Seeding
// -----------------------------------------------------------------------------

let seededOnce = false;

/**
 * Seed the item catalog. Idempotent: existing rows are updated in place, new
 * rows added. Call from `prisma/seed.ts` / deploy scripts — NOT from request
 * hot paths (Vercel cold starts would re-upsert the whole catalog per search).
 */
export async function ensureItemsSeeded(): Promise<void> {
  if (seededOnce) return;
  // Fast path: catalog already present (normal prod after `db:seed`).
  const existing = await prisma.item.count();
  if (existing >= ITEM_SEEDS.length) {
    seededOnce = true;
    return;
  }
  await prisma.$transaction(
    ITEM_SEEDS.map((seed) =>
      prisma.item.upsert({
        where: { normalizedName: normalizeItemName(seed.name) },
        create: {
          name: seed.name,
          normalizedName: normalizeItemName(seed.name),
          itemType: seed.itemType,
          slot: seed.slot,
          tier: seed.tier,
          enchantment: seed.enchantment ?? 0,
          uniqueName: seed.uniqueName,
          iconUrl: seed.iconUrl,
        },
        update: {
          name: seed.name,
          itemType: seed.itemType,
          slot: seed.slot,
          tier: seed.tier ?? null,
          enchantment: seed.enchantment ?? 0,
          uniqueName: seed.uniqueName ?? null,
          iconUrl: seed.iconUrl ?? null,
        },
      }),
    ),
  );
  seededOnce = true;
}

export function resetItemSeedCache(): void {
  seededOnce = false;
}

// -----------------------------------------------------------------------------
// Search
// -----------------------------------------------------------------------------

export interface ItemSearchOptions {
  limit?: number;
  /** Daily thread slug — hides items that are restricted to other threads. */
  threadSlug?: string;
  /** Submitter / viewer has T10 regear approval (DPS Dragonslayer). */
  hasT10?: boolean;
}

/** Split a normalized search string into word tokens. */
export function tokenizeSearchQuery(raw: string): string[] {
  return normalizeItemName(raw).split(/\s+/).filter(Boolean);
}

/**
 * True when every query token matches the item — either as a substring of the
 * full name or as a prefix of one of its words ("merc" → "mercenary").
 */
export function itemMatchesSearch(normalizedName: string, tokens: string[]): boolean {
  if (tokens.length === 0) return false;

  const words = normalizedName.split(/\s+/).filter(Boolean);
  const phrase = tokens.join(" ");

  if (normalizedName.includes(phrase)) return true;

  return tokens.every(
    (token) =>
      words.some((word) => word.startsWith(token)) || normalizedName.includes(token),
  );
}

/** Lower score = better match for sorting. */
export function scoreItemSearch(normalizedName: string, tokens: string[]): number {
  const phrase = tokens.join(" ");
  const words = normalizedName.split(/\s+/).filter(Boolean);

  // Exact name or exact alias phrase (Chinese aliases are single “words”).
  if (normalizedName === phrase || words.includes(phrase)) return 0;
  if (normalizedName.startsWith(phrase)) return 1;

  // Query tokens align with name words in order (e.g. "merc jacket").
  let wi = 0;
  let aligned = 0;
  for (const token of tokens) {
    while (wi < words.length) {
      if (words[wi].startsWith(token)) {
        aligned++;
        wi++;
        break;
      }
      wi++;
    }
  }
  if (aligned === tokens.length) return 2;

  if (normalizedName.includes(phrase)) return 3;

  if (tokens.every((t) => words.some((w) => w.startsWith(t)))) return 4;

  const firstIdx = normalizedName.indexOf(tokens[0]);
  return firstIdx === 0 ? 5 : firstIdx > 0 ? 6 : 7;
}

/**
 * Search item display names. Supports guild shorthand like "Merc Jacket" for
 * "Mercenary Jacket" by matching each query word as a prefix of a name word.
 * Seed / Chinese aliases (e.g. "Hand of Justice" / "正义之手大锤" → HOJ) are
 * included in matching; result rows still use English display names.
 */
export async function searchItems(
  rawQuery: string,
  { limit = 12, threadSlug, hasT10 }: ItemSearchOptions = {},
): Promise<Item[]> {
  try {
    const tokens = tokenizeSearchQuery(rawQuery);
    if (tokens.length < 1) return [];

    const aliasHits = normalizedNamesMatchingAliases(tokens);

    // Pull candidates where any token appears in the name — keeps the DB scan
    // small while still finding abbreviated multi-word queries.
    // `mode: insensitive` is ASCII-oriented; tokens are already lowercased via
    // normalizeItemName, so default (sensitive) matching is fine and avoids
    // rare Postgres ILIKE quirks on non-Latin scripts.
    const raw = await prisma.item.findMany({
      where: {
        hiddenAt: null,
        OR: [
          ...tokens.map((token) => ({
            normalizedName: { contains: token },
          })),
          ...aliasHits.map((normalizedName) => ({ normalizedName })),
        ],
      },
      orderBy: { name: "asc" },
      // Catalog is small (~150), but cap anyway so a future dump can't OOM.
      take: Math.max(limit * 25, 80),
    });

    return raw
      .filter((it) =>
        itemMatchesSearch(itemSearchCorpus(it.normalizedName), tokens),
      )
      .filter((it) => itemVisibleInSearch(it.name, threadSlug, { hasT10 }))
      .sort(
        (a, b) =>
          scoreItemSearch(itemSearchCorpus(a.normalizedName), tokens) -
            scoreItemSearch(itemSearchCorpus(b.normalizedName), tokens) ||
          a.name.localeCompare(b.name),
      )
      .slice(0, limit);
  } catch (err) {
    // Never 500 the autocomplete path on weird Unicode / DB hiccups.
    console.error("[items:search]", err);
    return [];
  }
}

/** Batch lookup by id — used when validating submission item lists. */
export async function getItemsByIds(ids: string[]): Promise<Map<string, Item>> {
  if (ids.length === 0) return new Map();
  const rows = await prisma.item.findMany({ where: { id: { in: ids } } });
  return new Map(rows.map((r) => [r.id, r]));
}

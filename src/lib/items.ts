import type { Item } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ITEM_SEEDS } from "@/lib/item-seeds";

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
 */
export function normalizeItemName(raw: string): string {
  return raw
    .normalize("NFKC") // stable Unicode form
    .replace(/\u00A0/g, " ") // NBSP → space
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
}

/** True when the display name normalizes to something usable. */
export function isValidItemName(raw: string): boolean {
  const n = normalizeItemName(raw);
  return n.length >= 2 && n.length <= 120;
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
}

/**
 * Case-insensitive substring search across item display names. Returns items
 * ordered so that "starts-with" matches come before "contains" matches, then
 * alphabetical.
 */
export async function searchItems(
  rawQuery: string,
  { limit = 12 }: ItemSearchOptions = {},
): Promise<Item[]> {
  const query = normalizeItemName(rawQuery);
  if (query.length < 1) return [];

  // Fetch a wider window and rank in memory. Item counts are small (<10k) so
  // this stays fast without full-text indexes.
  const raw = await prisma.item.findMany({
    where: {
      normalizedName: { contains: query, mode: "insensitive" },
    },
    take: Math.max(limit * 4, 40),
    orderBy: { name: "asc" },
  });

  return raw
    .map((it) => {
      const idx = it.normalizedName.indexOf(query);
      return { it, rank: idx === 0 ? 0 : idx > 0 ? 1 : 2 };
    })
    .sort((a, b) => a.rank - b.rank || a.it.name.localeCompare(b.it.name))
    .slice(0, limit)
    .map((x) => x.it);
}

/** Batch lookup by id — used when validating submission item lists. */
export async function getItemsByIds(ids: string[]): Promise<Map<string, Item>> {
  if (ids.length === 0) return new Map();
  const rows = await prisma.item.findMany({ where: { id: { in: ids } } });
  return new Map(rows.map((r) => [r.id, r]));
}

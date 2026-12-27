/**
 * Explicit seeder.
 *
 * Populates the fixed regear categories AND the starter item catalog.
 * Idempotent — safe to re-run.
 *
 *   npm run db:seed
 */

import { PrismaClient } from "@prisma/client";
import { CATEGORY_SEEDS } from "../src/lib/categories";
import { ITEM_SEEDS } from "../src/lib/item-seeds";
import { normalizeItemName } from "../src/lib/items";

const prisma = new PrismaClient();

async function seedCategories() {
  console.log(`Seeding ${CATEGORY_SEEDS.length} regear categories...`);
  for (const [idx, seed] of CATEGORY_SEEDS.entries()) {
    const row = await prisma.category.upsert({
      where: { slug: seed.slug },
      create: {
        slug: seed.slug,
        name: seed.name,
        description: seed.description,
        sortOrder: idx,
        isActive: true,
      },
      update: {
        name: seed.name,
        description: seed.description,
        sortOrder: idx,
        isActive: true,
      },
    });
    console.log(`  ✓ ${row.slug.padEnd(14)} ${row.name}`);
  }
}

async function seedItems() {
  console.log(`\nSeeding ${ITEM_SEEDS.length} items...`);

  // Explicit renames so existing rows (and their submission FKs) keep their id.
  const renames: { from: string; to: string }[] = [
    { from: "golem", to: "Earthrune" },
    { from: "musiak", to: "Muisak" },
    { from: "merc hood", to: "Mercenary Hood" },
    { from: "merc jacket", to: "Mercenary Jacket" },
    { from: "merc shoes", to: "Mercenary Shoes" },
  ];
  for (const r of renames) {
    const row = await prisma.item.findUnique({
      where: { normalizedName: r.from },
    });
    if (!row) continue;
    const nextNorm = normalizeItemName(r.to);
    const clash = await prisma.item.findUnique({
      where: { normalizedName: nextNorm },
    });
    if (clash && clash.id !== row.id) {
      console.log(`  ⚠ skip rename ${row.name} → ${r.to} (target already exists)`);
      continue;
    }
    await prisma.item.update({
      where: { id: row.id },
      data: { name: r.to, normalizedName: nextNorm },
    });
    console.log(`  ✓ renamed ${row.name} → ${r.to}`);
  }

  const allowed = new Set(ITEM_SEEDS.map((s) => normalizeItemName(s.name)));
  for (const seed of ITEM_SEEDS) {
    await prisma.item.upsert({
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
    });
  }

  // Drop legacy starter-catalog rows that nobody has submitted yet — keeps
  // autocomplete from surfacing duplicate shorthand vs full-name pairs.
  const stale = await prisma.item.findMany({
    // `stockGroup` is set on items admins added on the site; keep those.
    where: { normalizedName: { notIn: [...allowed] }, stockGroup: null },
    select: { id: true, name: true, _count: { select: { submissionItems: true } } },
  });
  const removable = stale.filter((r) => r._count.submissionItems === 0);
  if (removable.length > 0) {
    await prisma.item.deleteMany({
      where: { id: { in: removable.map((r) => r.id) } },
    });
    console.log(`  ✓ removed ${removable.length} unused legacy catalog entries`);
  }

  const total = await prisma.item.count();
  console.log(`  ✓ ${total} items in catalog.`);
}

async function main() {
  await seedCategories();
  await seedItems();
}

main()
  .catch(async (err) => {
    console.error(err);
    await prisma.$disconnect();
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

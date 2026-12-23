import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { GUCCI_REGEARS_SLUG } from "@/lib/category-seeds";
import { dropKey } from "@/lib/tally-drop";
import { dateInTallyBounds } from "@/lib/tally-dropped-count";
import { parseTallyRangeKey } from "@/lib/tally-range";

type Row = { itemId: string; tier: number };

/**
 * Inventory writes that go with ticking tally rows Dropped. Call BEFORE the
 * tick is saved: rows already ticked are left alone, and days covered by
 * another drop range are not taken out of stock a second time. Gucci Return
 * is not regear stock, so it never counts.
 */
export async function stockDropWrites(opts: {
  category: { id: string; slug: string };
  rangeKey: string;
  rows: Row[];
  actorName: string;
}): Promise<Prisma.PrismaPromise<unknown>[]> {
  if (opts.category.slug === GUCCI_REGEARS_SLUG) return [];
  const range = parseTallyRangeKey(opts.rangeKey);
  if (!range || opts.rows.length === 0) return [];

  const itemIds = [...new Set(opts.rows.map((r) => r.itemId))];
  const date: { gte?: Date; lte?: Date } = {};
  if (range.from) date.gte = range.from;
  if (range.to) date.lte = range.to;

  const [ticks, pieces] = await Promise.all([
    prisma.categoryTallyDrop.findMany({
      where: { categoryId: opts.category.id, itemId: { in: itemIds } },
      select: { itemId: true, tier: true, rangeKey: true },
    }),
    prisma.submissionItem.findMany({
      where: {
        itemId: { in: itemIds },
        submission: {
          status: { in: ["APPROVED", "REGEARED"] },
          regearThread: {
            categoryId: opts.category.id,
            ...(range.from || range.to ? { date } : {}),
          },
        },
      },
      select: {
        itemId: true,
        tier: true,
        quantity: true,
        submission: { select: { regearThread: { select: { date: true } } } },
      },
    }),
  ]);

  const data: Prisma.StockDropCreateManyInput[] = [];
  for (const row of opts.rows) {
    const key = dropKey(row.itemId, row.tier);
    const mine = ticks.filter((t) => dropKey(t.itemId, t.tier) === key);
    if (mine.some((t) => t.rangeKey === opts.rangeKey)) continue;
    const covered = mine.flatMap((t) => {
      const b = parseTallyRangeKey(t.rangeKey);
      return b ? [b] : [];
    });
    let quantity = 0;
    for (const p of pieces) {
      if (dropKey(p.itemId, p.tier) !== key) continue;
      const day = p.submission.regearThread.date;
      if (covered.some((b) => dateInTallyBounds(day, b))) continue;
      quantity += Math.max(0, p.quantity);
    }
    if (quantity === 0) continue;
    data.push({
      categoryId: opts.category.id,
      itemId: row.itemId,
      tier: row.tier,
      rangeKey: opts.rangeKey,
      quantity,
      droppedByName: opts.actorName,
    });
  }
  return data.length > 0
    ? [prisma.stockDrop.createMany({ data, skipDuplicates: true })]
    : [];
}

/** Unticking Dropped puts the pieces back. */
export function stockUndropWrite(opts: {
  categoryId: string;
  rangeKey: string;
  rows: Row[];
}): Prisma.PrismaPromise<unknown> {
  return prisma.stockDrop.deleteMany({
    where: {
      categoryId: opts.categoryId,
      rangeKey: opts.rangeKey,
      OR: opts.rows.map((r) => ({ itemId: r.itemId, tier: r.tier })),
    },
  });
}

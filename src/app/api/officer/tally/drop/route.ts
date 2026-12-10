import { z } from "zod";
import { UserRole } from "@prisma/client";
import { jsonError, jsonOk, parseJson, withMinRole } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { getCategoryBySlug, isThreadCategorySlug } from "@/lib/categories";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const bodySchema = z.object({
  categorySlug: z.string().min(1),
  itemId: z.string().min(1),
  tier: z.coerce.number().int().min(1).max(20),
  rangeKey: z.string().min(1).max(64),
  dropped: z.boolean(),
});

/**
 * PATCH /api/officer/tally/drop
 * Admin-only. Toggle the Dropped flag on a category tally row.
 */
export const PATCH = withMinRole(UserRole.ADMIN, async (req, { session }) => {
  const body = await parseJson(req, bodySchema);

  if (!isThreadCategorySlug(body.categorySlug)) {
    return jsonError(400, "Unknown category.");
  }
  const category = await getCategoryBySlug(body.categorySlug);
  if (!category) return jsonError(400, "Unknown category.");

  const item = await prisma.item.findUnique({
    where: { id: body.itemId },
    select: { id: true },
  });
  if (!item) return jsonError(400, "Unknown item.");

  if (body.dropped) {
    await prisma.categoryTallyDrop.upsert({
      where: {
        categoryId_itemId_tier_rangeKey: {
          categoryId: category.id,
          itemId: body.itemId,
          tier: body.tier,
          rangeKey: body.rangeKey,
        },
      },
      create: {
        categoryId: category.id,
        itemId: body.itemId,
        tier: body.tier,
        rangeKey: body.rangeKey,
        droppedById: session.user.id,
      },
      update: {
        droppedAt: new Date(),
        droppedById: session.user.id,
      },
    });
  } else {
    await prisma.categoryTallyDrop.deleteMany({
      where: {
        categoryId: category.id,
        itemId: body.itemId,
        tier: body.tier,
        rangeKey: body.rangeKey,
      },
    });
  }

  return jsonOk({ ok: true, dropped: body.dropped });
});

const bulkSchema = z.object({
  categorySlug: z.string().min(1),
  rangeKey: z.string().min(1).max(64),
  dropped: z.boolean(),
  items: z
    .array(
      z.object({
        itemId: z.string().min(1),
        tier: z.coerce.number().int().min(1).max(20),
      }),
    )
    .min(1)
    .max(500),
});

/**
 * PUT /api/officer/tally/drop
 * Admin-only. Set the Dropped flag on many rows of a category tally at once
 * ("Mark all dropped" / "Clear all").
 */
export const PUT = withMinRole(UserRole.ADMIN, async (req, { session }) => {
  const body = await parseJson(req, bulkSchema);

  if (!isThreadCategorySlug(body.categorySlug)) {
    return jsonError(400, "Unknown category.");
  }
  const category = await getCategoryBySlug(body.categorySlug);
  if (!category) return jsonError(400, "Unknown category.");

  const itemIds = [...new Set(body.items.map((i) => i.itemId))];
  const known = await prisma.item.findMany({
    where: { id: { in: itemIds } },
    select: { id: true },
  });
  const knownIds = new Set(known.map((i) => i.id));
  const rows = body.items.filter((i) => knownIds.has(i.itemId));
  if (rows.length === 0) return jsonError(400, "Unknown items.");

  await prisma.$transaction([
    prisma.categoryTallyDrop.deleteMany({
      where: {
        categoryId: category.id,
        rangeKey: body.rangeKey,
        OR: rows.map((r) => ({ itemId: r.itemId, tier: r.tier })),
      },
    }),
    ...(body.dropped
      ? [
          prisma.categoryTallyDrop.createMany({
            data: rows.map((r) => ({
              categoryId: category.id,
              itemId: r.itemId,
              tier: r.tier,
              rangeKey: body.rangeKey,
              droppedById: session.user.id,
            })),
            skipDuplicates: true,
          }),
        ]
      : []),
  ]);

  return jsonOk({ ok: true, dropped: body.dropped, count: rows.length });
});

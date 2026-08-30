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

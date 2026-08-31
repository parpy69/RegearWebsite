import { z } from "zod";
import { UserRole } from "@prisma/client";
import { jsonError, jsonOk, parseJson, withMinRole } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { getCategoryBySlug, isThreadCategorySlug } from "@/lib/categories";
import { listOpenDropNotices } from "@/lib/tally-drop-notice";
import { formatDroppedRangeLabel, tallyRangeKey } from "@/lib/tally-range";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const postSchema = z.object({
  categorySlug: z.string().min(1),
  rangeKey: z.string().min(1).max(64),
  fromIso: z.string().nullable(),
  toIso: z.string().nullable(),
});

const deleteSchema = z.object({
  id: z.string().min(1),
});

/** GET /api/officer/tally/notice — open drop-board cards. */
export const GET = withMinRole(UserRole.OFFICER, async () => {
  const notices = await listOpenDropNotices();
  return jsonOk({ notices });
});

/**
 * POST /api/officer/tally/notice
 * Admin-only. Publish the current tally range to the officer drop board.
 */
export const POST = withMinRole(UserRole.ADMIN, async (req, { session }) => {
  const body = await parseJson(req, postSchema);

  if (!isThreadCategorySlug(body.categorySlug)) {
    return jsonError(400, "Unknown category.");
  }
  const category = await getCategoryBySlug(body.categorySlug);
  if (!category) return jsonError(400, "Unknown category.");

  const expectedKey = tallyRangeKey(body.fromIso, body.toIso);
  if (expectedKey !== body.rangeKey) {
    return jsonError(400, "Range does not match.");
  }

  const itemCount = await prisma.categoryTallyDrop.count({
    where: { categoryId: category.id, rangeKey: body.rangeKey },
  });
  if (itemCount < 1) {
    return jsonError(400, "Tick Dropped on at least one item first.");
  }

  const rangeLabel = formatDroppedRangeLabel(body.fromIso, body.toIso);

  const notice = await prisma.tallyDropNotice.upsert({
    where: {
      categoryId_rangeKey: {
        categoryId: category.id,
        rangeKey: body.rangeKey,
      },
    },
    create: {
      categoryId: category.id,
      rangeKey: body.rangeKey,
      fromIso: body.fromIso,
      toIso: body.toIso,
      rangeLabel,
      itemCount,
      postedById: session.user.id,
    },
    update: {
      fromIso: body.fromIso,
      toIso: body.toIso,
      rangeLabel,
      itemCount,
      postedAt: new Date(),
      postedById: session.user.id,
      clearedAt: null,
      clearedById: null,
    },
    select: { id: true, itemCount: true, rangeLabel: true },
  });

  return jsonOk({ ok: true, notice });
});

/** DELETE /api/officer/tally/notice — officer+ clears a finished card. */
export const DELETE = withMinRole(UserRole.OFFICER, async (req, { session }) => {
  const body = await parseJson(req, deleteSchema);
  const existing = await prisma.tallyDropNotice.findUnique({
    where: { id: body.id },
    select: { id: true, clearedAt: true },
  });
  if (!existing) return jsonError(404, "Notice not found.");
  if (existing.clearedAt) return jsonOk({ ok: true });

  await prisma.tallyDropNotice.update({
    where: { id: body.id },
    data: { clearedAt: new Date(), clearedById: session.user.id },
  });
  return jsonOk({ ok: true });
});

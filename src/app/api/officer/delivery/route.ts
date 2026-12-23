import { z } from "zod";
import { UserRole } from "@prisma/client";
import { jsonError, jsonOk, parseJson, withMinRole } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { getCategoryBySlug, isThreadCategorySlug } from "@/lib/categories";
import { parseDateOnly } from "@/lib/date";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_RANGE_DAYS = 62;

const bodySchema = z.object({
  categorySlug: z.string().min(1),
  from: z.string().min(1),
  to: z.string().min(1),
  /** One player; omit to apply to everyone in the range. */
  userId: z.string().min(1).optional(),
  delivered: z.boolean(),
});

/**
 * POST /api/officer/delivery
 * Officer+. Mark a category's approved regears in an inclusive date range as
 * Delivered (for one player or everyone), or put one player's delivered
 * regears back to Approved. Pending/rejected requests are never touched. The
 * original approver is kept; `reviewedAt` is stamped (and the delivering
 * officer + time go in `deliveredBy`/`deliveredAt`) so members' dashboards
 * and the Discord bot's "recently delivered" feed pick the change up exactly
 * like a single Delivered tick on a request card does.
 */
export const POST = withMinRole(UserRole.OFFICER, async (req, { session }) => {
  const body = await parseJson(req, bodySchema);

  if (!isThreadCategorySlug(body.categorySlug)) {
    return jsonError(400, "Unknown category.");
  }
  const category = await getCategoryBySlug(body.categorySlug);
  if (!category) return jsonError(400, "Unknown category.");

  const from = parseDateOnly(body.from);
  const to = parseDateOnly(body.to);
  if (!from || !to || from > to) return jsonError(400, "Pick a valid date range.");
  const days = Math.round((to.getTime() - from.getTime()) / 86_400_000) + 1;
  if (days > MAX_RANGE_DAYS) {
    return jsonError(400, `Range is too long (max ${MAX_RANGE_DAYS} days).`);
  }
  if (!body.delivered && !body.userId) {
    return jsonError(400, "Undo works on one player at a time.");
  }

  const where = {
    submitterId: body.userId,
    status: body.delivered ? ("APPROVED" as const) : ("REGEARED" as const),
    regearThread: {
      categoryId: category.id,
      date: { gte: from, lte: to },
    },
  };

  const res = await prisma.regearSubmission.updateMany({
    where,
    data: body.delivered
      ? {
          status: "REGEARED",
          reviewedAt: new Date(),
          deliveredById: session.user.id,
          deliveredAt: new Date(),
        }
      : { status: "APPROVED", deliveredById: null, deliveredAt: null },
  });

  return jsonOk({ ok: true, changed: res.count, delivered: body.delivered });
});

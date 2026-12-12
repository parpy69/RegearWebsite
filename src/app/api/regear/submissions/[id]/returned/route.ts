import { z } from "zod";
import { jsonError, jsonOk, parseJson, withMinRole } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { GUCCI_REGEARS_SLUG } from "@/lib/category-seeds";
import type { Prisma } from "@prisma/client";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

const bodySchema = z.object({
  itemId: z.string().min(1),
  tier: z.coerce.number().int().min(1).max(20),
  notReturned: z.boolean(),
});

/**
 * POST /api/regear/submissions/[id]/returned
 *
 * Admin only, Gucci Return threads only. Marks one line of a request as
 * "not returned" (or back to returned). The line stays on the card, but it
 * is left out of every tally, and the change is written to the edit trail.
 */
export const POST = withMinRole<Ctx>("ADMIN", async (req, { session, params }) => {
  const { id } = await params;
  const body = await parseJson(req, bodySchema);

  const submission = await prisma.regearSubmission.findUnique({
    where: { id },
    select: {
      id: true,
      regearThread: { select: { category: { select: { slug: true } } } },
    },
  });
  if (!submission) return jsonError(404, "Submission not found.");
  if (submission.regearThread.category.slug !== GUCCI_REGEARS_SLUG) {
    return jsonError(400, "Only Gucci Return requests can be marked not returned.");
  }

  const line = await prisma.submissionItem.findUnique({
    where: {
      submissionId_itemId_tier: {
        submissionId: id,
        itemId: body.itemId,
        tier: body.tier,
      },
    },
    select: { id: true, notReturned: true, item: { select: { name: true } } },
  });
  if (!line) return jsonError(404, "Item not found on this request.");
  if (line.notReturned === body.notReturned) {
    return jsonOk({ ok: true, notReturned: body.notReturned });
  }

  const actor = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { albionName: true },
  });

  await prisma.$transaction([
    prisma.submissionItem.update({
      where: { id: line.id },
      data: { notReturned: body.notReturned },
    }),
    prisma.submissionEditLog.create({
      data: {
        submissionId: id,
        actorId: session.user.id,
        actorNameSnap: actor?.albionName ?? "Admin",
        entries: [
          {
            kind: "returned",
            name: line.item.name,
            tier: body.tier,
            notReturned: body.notReturned,
          },
        ] as Prisma.InputJsonValue,
      },
    }),
  ]);

  return jsonOk({ ok: true, notReturned: body.notReturned });
});

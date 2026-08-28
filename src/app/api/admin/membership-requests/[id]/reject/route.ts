import { z } from "zod";
import { UserRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { jsonError, jsonOk, withMinRole } from "@/lib/api";
import { writeAudit } from "@/lib/audit";

export const runtime = "nodejs";

const bodySchema = z.object({
  note: z.string().trim().max(500).optional(),
});

type Ctx = { params: Promise<{ id: string }> };

/** Accept either a valid JSON body matching `bodySchema`, or no body at all. */
async function readOptionalBody(req: Request): Promise<{ note?: string }> {
  const raw = await req.text();
  if (!raw.trim()) return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new z.ZodError([
      {
        code: z.ZodIssueCode.custom,
        message: "Request body must be valid JSON",
        path: [],
      },
    ]);
  }
  return bodySchema.parse(parsed);
}

/**
 * PATCH /api/admin/membership-requests/[id]/reject
 *
 * Body: { note?: string }
 *
 * Marks the request REJECTED. Deliberately does NOT change the user's role
 * or status — a rejected user stays as-is (PENDING, typically), so they can
 * submit a fresh request later if the situation changes.
 *
 * If the admin instead wants to permanently block the account they should
 * PATCH the user's status to REJECTED via /api/admin/users/[id]/status.
 */
export const PATCH = withMinRole<Ctx>(
  UserRole.ADMIN,
  async (req, { session, params }) => {
    const { id } = await params;
    const { note } = await readOptionalBody(req);

    const request = await prisma.guildMembershipRequest.findUnique({
      where: { id },
      include: {
        user: { select: { id: true, albionName: true } },
      },
    });
    if (!request) return jsonError(404, "Request not found");
    if (request.status !== "PENDING") {
      return jsonError(409, "This request is no longer pending");
    }

    const updated = await prisma.guildMembershipRequest.update({
      where: { id },
      data: {
        status: "REJECTED",
        reviewedById: session.user.id,
        reviewedAt: new Date(),
        reviewNote: note ?? null,
      },
    });

    await writeAudit({
      actorId: session.user.id,
      actorNameSnap: session.user.albionName,
      targetId: request.user.id,
      targetNameSnap: request.user.albionName,
      action: "MEMBERSHIP_REJECTED",
      metadata: { requestId: id, note: note ?? null },
    });

    return jsonOk({ request: updated });
  },
);

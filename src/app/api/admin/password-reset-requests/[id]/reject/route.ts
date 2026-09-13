import { z } from "zod";
import { UserRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { jsonError, jsonOk, withMinRole } from "@/lib/api";
import { writeAudit } from "@/lib/audit";
import { canApprovePasswordReset } from "@/lib/password-reset";

export const runtime = "nodejs";

const bodySchema = z.object({
  note: z.string().trim().max(500).optional(),
});

type Ctx = { params: Promise<{ id: string }> };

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
 * PATCH /api/admin/password-reset-requests/[id]/reject
 *
 * OFFICER+. Same privilege gate as approve so officers can't reject an
 * owner/admin request they couldn't approve.
 */
export const PATCH = withMinRole<Ctx>(
  UserRole.OFFICER,
  async (req, { session, params }) => {
    const { id } = await params;
    const { note } = await readOptionalBody(req);

    const request = await prisma.passwordResetRequest.findUnique({
      where: { id },
      include: {
        user: { select: { id: true, albionName: true, role: true } },
      },
    });
    if (!request) return jsonError(404, "Request not found");
    if (request.status !== "PENDING") {
      return jsonError(409, "This request is no longer pending");
    }

    const gate = canApprovePasswordReset({
      actorRole: session.user.role,
      targetRole: request.user.role,
    });
    if (!gate.ok) return jsonError(403, gate.message);

    const updated = await prisma.passwordResetRequest.update({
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
      action: "PASSWORD_RESET_REJECTED",
      metadata: { requestId: id, note: note ?? null },
    });

    return jsonOk({ request: updated });
  },
);

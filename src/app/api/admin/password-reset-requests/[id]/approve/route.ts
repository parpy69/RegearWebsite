import { UserRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { jsonError, jsonOk, withMinRole } from "@/lib/api";
import { writeAudit } from "@/lib/audit";
import { canApprovePasswordReset } from "@/lib/password-reset";
import { RESET_CODE_TTL_MS } from "@/lib/password-reset-code";
import { generateResetCode, hashResetCode } from "@/lib/password-reset-secret";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };

/**
 * PATCH /api/admin/password-reset-requests/[id]/approve
 *
 * OFFICER+. Issues a one-time code (plaintext returned once) and stores
 * only the bcrypt hash. Officer DMs the code; they never set the password.
 */
export const PATCH = withMinRole<Ctx>(
  UserRole.OFFICER,
  async (_req, { session, params }) => {
    const { id } = await params;

    const request = await prisma.passwordResetRequest.findUnique({
      where: { id },
      include: {
        user: {
          select: { id: true, albionName: true, role: true, status: true },
        },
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

    const code = generateResetCode();
    const codeHash = await hashResetCode(code);
    const expiresAt = new Date(Date.now() + RESET_CODE_TTL_MS);

    await prisma.passwordResetRequest.update({
      where: { id },
      data: {
        status: "APPROVED",
        reviewedById: session.user.id,
        reviewedAt: new Date(),
        codeHash,
        codeExpiresAt: expiresAt,
      },
    });

    await writeAudit({
      actorId: session.user.id,
      actorNameSnap: session.user.albionName,
      targetId: request.user.id,
      targetNameSnap: request.user.albionName,
      action: "PASSWORD_RESET_APPROVED",
      metadata: { requestId: id, expiresAt: expiresAt.toISOString() },
    });

    return jsonOk({
      code,
      expiresAt: expiresAt.toISOString(),
      ign: request.user.albionName,
    });
  },
);

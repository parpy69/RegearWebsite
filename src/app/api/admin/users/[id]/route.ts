import { UserRole, UserStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { jsonError, jsonOk, withMinRole } from "@/lib/api";
import { writeAudit } from "@/lib/audit";
import { deleteByUrl } from "@/lib/uploads";
import { canKickUser } from "@/lib/user-admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/**
 * DELETE /api/admin/users/[id]
 *
 * Hard-delete an account so the IGN can register again. Cascades the user's
 * submissions + membership requests. Reviewer FKs are cleared first.
 *
 * Guardrails:
 *   - Cannot kick yourself
 *   - Cannot kick the OWNER
 *   - Admins cannot kick other admins (owner only)
 *   - Cannot kick the last ACTIVE admin/owner
 */
export const DELETE = withMinRole<Ctx>(
  UserRole.ADMIN,
  async (_req, { session, params }) => {
    const { id } = await params;

    const target = await prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        albionName: true,
        role: true,
        status: true,
        membershipRequests: { select: { screenshotUrl: true } },
        passwordResetRequests: { select: { screenshotUrl: true } },
      },
    });
    if (!target) return jsonError(404, "User not found");

    const gate = canKickUser({
      actor: { id: session.user.id, role: session.user.role },
      target: { id: target.id, role: target.role },
    });
    if (!gate.ok) return jsonError(403, gate.message);

    if (
      (target.role === UserRole.ADMIN || target.role === UserRole.OWNER) &&
      target.status === UserStatus.ACTIVE
    ) {
      const activeStaff = await prisma.user.count({
        where: {
          role: { in: [UserRole.ADMIN, UserRole.OWNER] },
          status: UserStatus.ACTIVE,
        },
      });
      if (activeStaff <= 1) {
        return jsonError(400, "Cannot kick the only active admin/owner");
      }
    }

    for (const req of [
      ...target.membershipRequests,
      ...target.passwordResetRequests,
    ]) {
      await deleteByUrl(req.screenshotUrl).catch(() => {});
    }

    await prisma.$transaction([
      prisma.regearSubmission.updateMany({
        where: { reviewedById: id },
        data: { reviewedById: null },
      }),
      prisma.regearSubmission.updateMany({
        where: { reviewNoteById: id },
        data: { reviewNoteById: null },
      }),
      prisma.guildMembershipRequest.updateMany({
        where: { reviewedById: id },
        data: { reviewedById: null },
      }),
      prisma.user.delete({ where: { id } }),
    ]);

    await writeAudit({
      actorId: session.user.id,
      actorNameSnap: session.user.albionName,
      targetId: null,
      targetNameSnap: target.albionName,
      action: "USER_KICKED",
      metadata: {
        kickedUserId: target.id,
        role: target.role,
        status: target.status,
      },
    });

    return jsonOk({ ok: true, deletedId: id, albionName: target.albionName });
  },
);

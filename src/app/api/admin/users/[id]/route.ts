import { UserRole, UserStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { jsonError, jsonOk, withMinRole } from "@/lib/api";
import { writeAudit } from "@/lib/audit";
import { deleteByUrl } from "@/lib/uploads";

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
 *   - Cannot kick the last ACTIVE admin
 */
export const DELETE = withMinRole<Ctx>(
  UserRole.ADMIN,
  async (_req, { session, params }) => {
    const { id } = await params;

    if (id === session.user.id) {
      return jsonError(400, "You cannot kick yourself");
    }

    const target = await prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        albionName: true,
        role: true,
        status: true,
        membershipRequests: { select: { screenshotUrl: true } },
      },
    });
    if (!target) return jsonError(404, "User not found");

    if (target.role === UserRole.ADMIN && target.status === UserStatus.ACTIVE) {
      const activeAdmins = await prisma.user.count({
        where: { role: UserRole.ADMIN, status: UserStatus.ACTIVE },
      });
      if (activeAdmins <= 1) {
        return jsonError(400, "Cannot kick the only active admin");
      }
    }

    // Best-effort: drop verification screenshots from storage before cascade.
    for (const req of target.membershipRequests) {
      await deleteByUrl(req.screenshotUrl).catch(() => {});
    }

    await prisma.$transaction([
      prisma.regearSubmission.updateMany({
        where: { reviewedById: id },
        data: { reviewedById: null },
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

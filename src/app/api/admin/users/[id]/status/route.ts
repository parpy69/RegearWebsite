import { z } from "zod";
import { UserRole, UserStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { jsonError, jsonOk, parseJson, withMinRole } from "@/lib/api";
import { writeAudit } from "@/lib/audit";

export const runtime = "nodejs";

const STATUSES = [
  UserStatus.PENDING,
  UserStatus.ACTIVE,
  UserStatus.SUSPENDED,
  UserStatus.REMOVED,
  UserStatus.REJECTED,
] as const;

const bodySchema = z.object({
  status: z.enum(STATUSES),
});

type Ctx = { params: Promise<{ id: string }> };

/**
 * Admin-only endpoint to change a user's account lifecycle status.
 *
 * Guardrails:
 *   - Admins can't lock themselves out (no self-status changes away from
 *     ACTIVE) — prevents the "I just suspended myself" footgun.
 *   - Downgrading the last ACTIVE admin is refused for the same reason.
 *
 * This is the low-level lever powering the (soon-to-be-added) guild
 * verification workflow. Approvers still hit this endpoint; the workflow just
 * wraps it with a nicer UI.
 */
export const PATCH = withMinRole<Ctx>(UserRole.ADMIN, async (req, { session, params }) => {
  const { id } = await params;
  const { status } = await parseJson(req, bodySchema);

  const target = await prisma.user.findUnique({ where: { id } });
  if (!target) return jsonError(404, "User not found");

  if (target.id === session.user.id && status !== UserStatus.ACTIVE) {
    return jsonError(400, "You cannot change your own status away from ACTIVE");
  }

  // Refuse to leave the guild with zero ACTIVE admins.
  if (
    target.role === UserRole.ADMIN &&
    target.status === UserStatus.ACTIVE &&
    status !== UserStatus.ACTIVE
  ) {
    const activeAdmins = await prisma.user.count({
      where: { role: UserRole.ADMIN, status: UserStatus.ACTIVE },
    });
    if (activeAdmins <= 1) {
      return jsonError(400, "There must be at least one active admin");
    }
  }

  if (target.status === status) {
    return jsonOk({
      user: {
        id: target.id,
        albionName: target.albionName,
        role: target.role,
        status: target.status,
        createdAt: target.createdAt,
        updatedAt: target.updatedAt,
      },
    });
  }

  const updated = await prisma.user.update({
    where: { id },
    data: { status },
    select: {
      id: true,
      albionName: true,
      role: true,
      status: true,
      createdAt: true,
      updatedAt: true,
    },
  });

  await writeAudit({
    actorId: session.user.id,
    actorNameSnap: session.user.albionName,
    targetId: updated.id,
    targetNameSnap: updated.albionName,
    action: "USER_STATUS_CHANGED",
    metadata: { from: target.status, to: status },
  });

  return jsonOk({ user: updated });
});

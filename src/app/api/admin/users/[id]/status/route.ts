import { z } from "zod";
import { UserRole, UserStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { jsonError, jsonOk, parseJson, withMinRole } from "@/lib/api";
import { writeAudit } from "@/lib/audit";
import { canChangeUserStatus } from "@/lib/user-admin";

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
 */
export const PATCH = withMinRole<Ctx>(UserRole.ADMIN, async (req, { session, params }) => {
  const { id } = await params;
  const { status } = await parseJson(req, bodySchema);

  const target = await prisma.user.findUnique({ where: { id } });
  if (!target) return jsonError(404, "User not found");

  const gate = canChangeUserStatus({
    actor: { id: session.user.id, role: session.user.role },
    target: { id: target.id, role: target.role },
    nextStatus: status,
    selfId: session.user.id,
  });
  if (!gate.ok) return jsonError(403, gate.message);

  if (
    (target.role === UserRole.ADMIN || target.role === UserRole.OWNER) &&
    target.status === UserStatus.ACTIVE &&
    status !== UserStatus.ACTIVE
  ) {
    const activeStaff = await prisma.user.count({
      where: {
        role: { in: [UserRole.ADMIN, UserRole.OWNER] },
        status: UserStatus.ACTIVE,
      },
    });
    if (activeStaff <= 1) {
      return jsonError(400, "There must be at least one active admin/owner");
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

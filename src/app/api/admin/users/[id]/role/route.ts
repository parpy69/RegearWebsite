import { z } from "zod";
import { UserRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { jsonError, jsonOk, parseJson, withMinRole } from "@/lib/api";
import { ROLES } from "@/lib/permissions";

export const runtime = "nodejs";

const bodySchema = z.object({
  role: z.enum(ROLES),
});

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = withMinRole<Ctx>(UserRole.ADMIN, async (req, { session, params }) => {
  const { id } = await params;
  const { role } = await parseJson(req, bodySchema);

  const target = await prisma.user.findUnique({ where: { id } });
  if (!target) return jsonError(404, "User not found");

  // Guardrails: an admin can't demote themselves — prevents footguns and
  // ensures there is always at least one admin remaining.
  if (target.id === session.user.id && role !== UserRole.ADMIN) {
    return jsonError(400, "You cannot change your own role");
  }

  // Prevent demoting the LAST admin.
  if (target.role === UserRole.ADMIN && role !== UserRole.ADMIN) {
    const adminCount = await prisma.user.count({ where: { role: UserRole.ADMIN } });
    if (adminCount <= 1) {
      return jsonError(400, "There must be at least one admin");
    }
  }

  const updated = await prisma.user.update({
    where: { id },
    data: { role },
    select: {
      id: true,
      email: true,
      name: true,
      albionName: true,
      role: true,
      createdAt: true,
      updatedAt: true,
    },
  });

  return jsonOk({ user: updated });
});

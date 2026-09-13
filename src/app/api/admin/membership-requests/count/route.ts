import { UserRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { jsonOk, withMinRole } from "@/lib/api";
import { hasAtLeastRole } from "@/lib/permissions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/admin/membership-requests/count
 *
 * Badge total for /admin/requests. Officers see password-reset pending
 * only; admins also get membership verification pending.
 */
export const GET = withMinRole(UserRole.OFFICER, async (_req, { session }) => {
  const isAdmin = hasAtLeastRole(session.user.role, "ADMIN");
  const [membership, passwordResets] = await Promise.all([
    isAdmin
      ? prisma.guildMembershipRequest.count({ where: { status: "PENDING" } })
      : Promise.resolve(0),
    prisma.passwordResetRequest.count({ where: { status: "PENDING" } }),
  ]);
  return jsonOk({
    count: membership + passwordResets,
    membership,
    passwordResets,
  });
});

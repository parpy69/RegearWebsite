import { UserRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { jsonOk, withMinRole } from "@/lib/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/admin/membership-requests/count — pending verification request count. */
export const GET = withMinRole(UserRole.ADMIN, async () => {
  const count = await prisma.guildMembershipRequest.count({
    where: { status: "PENDING" },
  });
  return jsonOk({ count });
});

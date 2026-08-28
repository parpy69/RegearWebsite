import { UserRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { jsonOk, withMinRole } from "@/lib/api";

export const runtime = "nodejs";

/**
 * GET /api/admin/membership-requests
 *   ?status=PENDING|APPROVED|REJECTED (default: PENDING)
 *
 * Admin-only. Returns membership requests with a light join on the submitter
 * so the /admin/requests page can render everything from a single fetch.
 */
export const GET = withMinRole(UserRole.ADMIN, async (req) => {
  const url = new URL(req.url);
  const rawStatus = url.searchParams.get("status");
  const status =
    rawStatus === "APPROVED" || rawStatus === "REJECTED" ? rawStatus : "PENDING";

  const rows = await prisma.guildMembershipRequest.findMany({
    where: { status },
    orderBy: { createdAt: "asc" },
    include: {
      user: {
        select: {
          id: true,
          albionName: true,
          role: true,
          status: true,
          createdAt: true,
        },
      },
    },
  });

  return jsonOk({ requests: rows });
});

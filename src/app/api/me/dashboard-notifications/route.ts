import { jsonOk, withAuth } from "@/lib/api";
import { countUnseenDashboardReviews } from "@/lib/dashboard-notifications";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/me/dashboard-notifications — unseen approve/deny/deliver count. */
export const GET = withAuth(async (_req, { session }) => {
  const count = await countUnseenDashboardReviews(session.user.id);
  return jsonOk({ count });
});

import { getSession } from "@/lib/auth";
import { jsonOk, withApi } from "@/lib/api";
import { permissionsFor } from "@/lib/permissions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Returns the current session user, or `{ user: null }` when signed out. */
export const GET = withApi(async () => {
  const session = await getSession();
  if (!session) return jsonOk({ user: null });
  return jsonOk({
    user: session.user,
    permissions: permissionsFor(session.user.role),
    expiresAt: session.expiresAt.toISOString(),
  });
});

import { UserRole } from "@prisma/client";
import { jsonError, jsonOk, withMinRole } from "@/lib/api";
import { CustomRoleError, archiveCustomRole } from "@/lib/categories";
import { clearRoleEligibility } from "@/lib/eligibility";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };

/**
 * DELETE /api/admin/roles/[id]
 *
 * Retires an admin-created role: it disappears from the Users / Requests
 * pickers, is taken away from everyone who held it, and its eligibility rules
 * are dropped. Built-in roles can't be removed here. Threads and tickets that
 * were already filed under the role are kept.
 */
export const DELETE = withMinRole<Ctx>(UserRole.ADMIN, async (_req, { params }) => {
  const { id } = await params;
  try {
    const role = await archiveCustomRole(id);
    await clearRoleEligibility(role.id);
    return jsonOk({ ok: true });
  } catch (err) {
    if (err instanceof CustomRoleError) return jsonError(err.status, err.message);
    throw err;
  }
});

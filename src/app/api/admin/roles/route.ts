import { z } from "zod";
import { UserRole } from "@prisma/client";
import { jsonError, jsonOk, parseJson, withMinRole } from "@/lib/api";
import { CustomRoleError, createCustomRole } from "@/lib/categories";

export const runtime = "nodejs";

const bodySchema = z.object({
  name: z.string().trim().min(1).max(64),
  /** true → role with its own daily regear thread; false → roster flag only. */
  withThread: z.boolean().default(true),
});

/**
 * POST /api/admin/roles
 * Body: { name: string, withThread?: boolean }
 *
 * Admins create a role they can then hand out manually (Users page, or on
 * the Requests page when approving someone). By default the role gets its
 * own daily regear thread.
 */
export const POST = withMinRole(UserRole.ADMIN, async (req) => {
  const { name, withThread } = await parseJson(req, bodySchema);
  try {
    const role = await createCustomRole({ name, withThread });
    return jsonOk(
      {
        role: {
          id: role.id,
          slug: role.slug,
          name: role.name,
          hasThread: withThread,
        },
      },
      201,
    );
  } catch (err) {
    if (err instanceof CustomRoleError) return jsonError(err.status, err.message);
    throw err;
  }
});

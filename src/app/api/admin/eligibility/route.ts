import { z } from "zod";
import { UserRole } from "@prisma/client";
import { jsonError, jsonOk, parseJson, withMinRole } from "@/lib/api";
import {
  EligibilityError,
  getEligibilityRules,
  setEligibilityRules,
  type EligibilityScope,
} from "@/lib/eligibility";
import { isCustomRoleSlug } from "@/lib/category-seeds";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

/** Exactly one of `categoryId` (a custom role) / `userId` (a player). */
async function resolveScope(input: {
  categoryId?: string | null;
  userId?: string | null;
}): Promise<EligibilityScope | Response> {
  const { categoryId, userId } = input;
  if (Boolean(categoryId) === Boolean(userId)) {
    return jsonError(400, "Provide either categoryId or userId.");
  }
  if (categoryId) {
    const role = await prisma.category.findUnique({
      where: { id: categoryId },
      select: { slug: true, isActive: true },
    });
    if (!role || !role.isActive || !isCustomRoleSlug(role.slug)) {
      return jsonError(404, "Custom role not found.");
    }
    return { type: "role", categoryId };
  }
  return { type: "user", userId: userId as string };
}

/** GET /api/admin/eligibility?categoryId=… | ?userId=… */
export const GET = withMinRole(UserRole.ADMIN, async (req) => {
  const url = new URL(req.url);
  const scope = await resolveScope({
    categoryId: url.searchParams.get("categoryId"),
    userId: url.searchParams.get("userId"),
  });
  if (scope instanceof Response) return scope;
  try {
    return jsonOk({ rules: await getEligibilityRules(scope) });
  } catch (err) {
    if (err instanceof EligibilityError) return jsonError(err.status, err.message);
    throw err;
  }
});

const putSchema = z.object({
  categoryId: z.string().min(1).nullish(),
  userId: z.string().min(1).nullish(),
  /** 10 / 11 lifts the T10/T11 cap; null clears it. */
  ceiling: z.number().int().nullable(),
  items: z
    .array(
      z.object({
        itemId: z.string().min(1),
        tiers: z.array(z.number().int()).max(8),
      }),
    )
    .max(100),
});

/**
 * PUT /api/admin/eligibility
 * Replaces the full rule set (tier ceiling + per-item tiers) of one custom
 * role or one player.
 */
export const PUT = withMinRole(UserRole.ADMIN, async (req) => {
  const body = await parseJson(req, putSchema);
  const scope = await resolveScope(body);
  if (scope instanceof Response) return scope;
  try {
    const rules = await setEligibilityRules(scope, {
      ceiling: body.ceiling,
      items: body.items,
    });
    return jsonOk({ rules });
  } catch (err) {
    if (err instanceof EligibilityError) return jsonError(err.status, err.message);
    throw err;
  }
});

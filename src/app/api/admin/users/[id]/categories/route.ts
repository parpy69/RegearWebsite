import { NextResponse } from "next/server";
import { z } from "zod";
import { UserRole } from "@prisma/client";
import { jsonError, jsonOk, withMinRole } from "@/lib/api";
import { writeAudit } from "@/lib/audit";
import {
  CategoryAccessError,
  setUserCategoryAccess,
} from "@/lib/category-access";
import { isOwnerRole } from "@/lib/user-admin";
import { prisma } from "@/lib/prisma";

type Ctx = { params: Promise<{ id: string }> };

const bodySchema = z.object({
  categoryIds: z.array(z.string().min(1)).max(20),
});

/**
 * PATCH /api/admin/users/[id]/categories
 * Body: { categoryIds: string[] }
 *
 * Officers+ can assign which regear category threads a member may use.
 * Replaces the full set (empty = no thread access for members).
 */
export const PATCH = withMinRole<Ctx>(UserRole.OFFICER, async (req, { session, params }) => {
  const { id } = await params;

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return jsonError(400, "Expected JSON body.");
  }

  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) {
    return jsonError(400, "Invalid category list.", {
      issues: parsed.error.flatten(),
    });
  }

  const target = await prisma.user.findUnique({
    where: { id },
    select: { id: true, albionName: true, role: true },
  });
  if (!target) return jsonError(404, "User not found.");
  if (isOwnerRole(target.role) && target.id !== session.user.id) {
    return jsonError(403, "Cannot change the owner's combat roles.");
  }

  try {
    const applied = await setUserCategoryAccess({
      userId: id,
      categoryIds: parsed.data.categoryIds,
    });

    await writeAudit({
      actorId: session.user.id,
      actorNameSnap: session.user.albionName,
      targetId: target.id,
      targetNameSnap: target.albionName,
      action: "USER_CATEGORIES_CHANGED",
      metadata: { categoryIds: applied.categoryIds, slugs: applied.slugs },
    });

    return jsonOk({ ok: true, ...applied });
  } catch (err) {
    if (err instanceof CategoryAccessError) {
      return jsonError(400, err.message);
    }
    throw err;
  }
});

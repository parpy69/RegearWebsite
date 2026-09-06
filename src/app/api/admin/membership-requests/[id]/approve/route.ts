import { z } from "zod";
import { UserRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { jsonError, jsonOk, parseJson, withMinRole } from "@/lib/api";
import { writeAudit } from "@/lib/audit";
import { ensureCategoriesSeeded } from "@/lib/categories";
import { isAssignableCategorySlug } from "@/lib/category-seeds";

export const runtime = "nodejs";

const bodySchema = z.object({
  role: z.enum([UserRole.MEMBER, UserRole.OFFICER]),
  categoryIds: z.array(z.string().min(1)).max(20).optional().default([]),
});

type Ctx = { params: Promise<{ id: string }> };

/**
 * PATCH /api/admin/membership-requests/[id]/approve
 *
 * Body: { role: "MEMBER" | "OFFICER", categoryIds?: string[] }
 *
 * Atomically:
 *   - Marks the request APPROVED (records reviewer + timestamp).
 *   - Flips the requesting user's role to the requested value.
 *   - Flips the user's status to ACTIVE.
 *   - Applies selected combat roles (thread access).
 *   - Writes an audit row.
 *
 * Only PENDING requests can be approved — retrying against an already-decided
 * request returns 409 so the UI can refresh state.
 *
 * ADMIN promotion via this endpoint is deliberately blocked. Promoting
 * someone to ADMIN needs the explicit `/api/admin/users/[id]/role` path.
 */
export const PATCH = withMinRole<Ctx>(
  UserRole.ADMIN,
  async (req, { session, params }) => {
    const { id } = await params;
    const { role, categoryIds } = await parseJson(req, bodySchema);

    const request = await prisma.guildMembershipRequest.findUnique({
      where: { id },
      include: {
        user: {
          select: {
            id: true,
            albionName: true,
            role: true,
            status: true,
          },
        },
      },
    });
    if (!request) return jsonError(404, "Request not found");
    if (request.status !== "PENDING") {
      return jsonError(409, "This request is no longer pending");
    }

    let assignable: { id: string; slug: string }[] = [];
    if (categoryIds.length > 0) {
      await ensureCategoriesSeeded();
      const uniqueIds = Array.from(new Set(categoryIds));
      const valid = await prisma.category.findMany({
        where: { id: { in: uniqueIds }, isActive: true },
        select: { id: true, slug: true },
      });
      if (valid.length !== uniqueIds.length) {
        return jsonError(400, "One or more category ids are invalid");
      }
      assignable = valid.filter((c) => isAssignableCategorySlug(c.slug));
    }

    const [, updatedUser] = await prisma.$transaction([
      prisma.guildMembershipRequest.update({
        where: { id },
        data: {
          status: "APPROVED",
          reviewedById: session.user.id,
          reviewedAt: new Date(),
        },
      }),
      prisma.user.update({
        where: { id: request.userId },
        data: { role, status: "ACTIVE" },
        select: {
          id: true,
          albionName: true,
          role: true,
          status: true,
          createdAt: true,
          updatedAt: true,
        },
      }),
      ...(assignable.length > 0
        ? [
            prisma.userCategoryAccess.createMany({
              data: assignable.map((c) => ({
                userId: request.userId,
                categoryId: c.id,
              })),
            }),
          ]
        : []),
    ]);

    const slugs = assignable.map((c) => c.slug);

    await writeAudit({
      actorId: session.user.id,
      actorNameSnap: session.user.albionName,
      targetId: updatedUser.id,
      targetNameSnap: updatedUser.albionName,
      action: "MEMBERSHIP_APPROVED",
      metadata: {
        requestId: id,
        role,
        previousRole: request.user.role,
        previousStatus: request.user.status,
        slugs,
      },
    });

    return jsonOk({ user: updatedUser, slugs });
  },
);

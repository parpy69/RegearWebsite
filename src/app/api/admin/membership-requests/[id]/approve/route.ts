import { z } from "zod";
import { UserRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { jsonError, jsonOk, parseJson, withMinRole } from "@/lib/api";
import { writeAudit } from "@/lib/audit";

export const runtime = "nodejs";

const bodySchema = z.object({
  role: z.enum([UserRole.MEMBER, UserRole.OFFICER]),
});

type Ctx = { params: Promise<{ id: string }> };

/**
 * PATCH /api/admin/membership-requests/[id]/approve
 *
 * Body: { role: "MEMBER" | "OFFICER" }
 *
 * Atomically:
 *   - Marks the request APPROVED (records reviewer + timestamp).
 *   - Flips the requesting user's role to the requested value.
 *   - Flips the user's status to ACTIVE.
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
    const { role } = await parseJson(req, bodySchema);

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

    // Two-write transaction — the request + the user status must move
    // together or neither should move.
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
    ]);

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
      },
    });

    return jsonOk({ user: updatedUser });
  },
);

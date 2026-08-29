import { z } from "zod";
import { Prisma, UserRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { jsonError, jsonOk, parseJson, withMinRole } from "@/lib/api";
import { writeAudit } from "@/lib/audit";

export const runtime = "nodejs";

/** Normalize officer-typed chest codes: trim + uppercase. */
export function normalizeChestCode(raw: string): string {
  return raw.trim().toUpperCase();
}

const chestCodeSchema = z
  .string()
  .trim()
  .min(1, "Chest code is required")
  .max(16, "Chest code is too long")
  .regex(
    /^[A-Za-z0-9][A-Za-z0-9\- ]*$/,
    "Use letters, numbers, spaces, or hyphens (e.g. HA12)",
  )
  .transform(normalizeChestCode);

const bodySchema = z.object({
  /** Officer-typed code like "HA12", or null to clear. */
  chestNumber: chestCodeSchema.nullable(),
});

type Ctx = { params: Promise<{ id: string }> };

/**
 * PATCH /api/admin/users/[id]/chest
 * Body: { chestNumber: string | null }
 *
 * Officers+ type unique chest codes (alphanumeric). Collision → 409 with the
 * holder’s IGN for the UI popup.
 */
export const PATCH = withMinRole<Ctx>(
  UserRole.OFFICER,
  async (req, { session, params }) => {
    const { id } = await params;
    const { chestNumber } = await parseJson(req, bodySchema);

    const target = await prisma.user.findUnique({
      where: { id },
      select: { id: true, albionName: true, chestNumber: true },
    });
    if (!target) return jsonError(404, "User not found");

    if (target.chestNumber === chestNumber) {
      return jsonOk({
        user: {
          id: target.id,
          albionName: target.albionName,
          chestNumber: target.chestNumber,
        },
      });
    }

    if (chestNumber != null) {
      const clash = await prisma.user.findUnique({
        where: { chestNumber },
        select: { id: true, albionName: true, chestNumber: true },
      });
      if (clash && clash.id !== target.id) {
        return jsonError(
          409,
          `Chest ${chestNumber} is already assigned to ${clash.albionName}. Each person needs a unique chest.`,
          {
            code: "CHEST_TAKEN",
            chestNumber,
            heldBy: clash.albionName,
            heldById: clash.id,
          },
        );
      }
    }

    try {
      const updated = await prisma.user.update({
        where: { id },
        data: { chestNumber },
        select: { id: true, albionName: true, chestNumber: true },
      });

      await writeAudit({
        actorId: session.user.id,
        actorNameSnap: session.user.albionName,
        targetId: updated.id,
        targetNameSnap: updated.albionName,
        action: "USER_CHEST_CHANGED",
        metadata: {
          from: target.chestNumber,
          to: updated.chestNumber,
        },
      });

      return jsonOk({ user: updated });
    } catch (err) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === "P2002"
      ) {
        const clash = chestNumber
          ? await prisma.user.findUnique({
              where: { chestNumber },
              select: { albionName: true },
            })
          : null;
        return jsonError(
          409,
          clash
            ? `Chest ${chestNumber} is already assigned to ${clash.albionName}. Each person needs a unique chest.`
            : `Chest ${chestNumber} is already taken.`,
          {
            code: "CHEST_TAKEN",
            chestNumber,
            heldBy: clash?.albionName ?? null,
          },
        );
      }
      throw err;
    }
  },
);

import { z } from "zod";
import { Prisma, UserRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { jsonError, jsonOk, parseJson, withMinRole } from "@/lib/api";
import { normalizeIgn } from "@/lib/ign";
import { writeAudit } from "@/lib/audit";
import {
  SESSION_COOKIE,
  cookieOptions,
  signSessionToken,
} from "@/lib/session";

export const runtime = "nodejs";

const bodySchema = z.object({
  albionName: z
    .string()
    .trim()
    .min(2, "IGN must be at least 2 characters")
    .max(40, "IGN is too long")
    .regex(/^[A-Za-z0-9_.\- ]+$/, "IGN has invalid characters"),
});

type Ctx = { params: Promise<{ id: string }> };

/**
 * Admin-only IGN rename. Uniqueness is case-insensitive via `normalizedIgn`,
 * so trying to rename to something that collides with another user returns
 * 409 with a friendly message rather than letting Prisma's raw P2002 through.
 *
 * A rename that only changes case (e.g. "parpy" → "Parpy") is allowed —
 * `normalizedIgn` stays the same but the display name updates.
 *
 * Renaming yourself is allowed; we re-mint the session cookie so the header
 * JWT picks up the new IGN immediately.
 */
export const PATCH = withMinRole<Ctx>(
  UserRole.ADMIN,
  async (req, { session, params }) => {
    const { id } = await params;
    const { albionName } = await parseJson(req, bodySchema);

    const target = await prisma.user.findUnique({ where: { id } });
    if (!target) return jsonError(404, "User not found");

    const normalized = normalizeIgn(albionName);

    if (target.albionName === albionName) {
      return jsonOk({
        user: {
          id: target.id,
          albionName: target.albionName,
          role: target.role,
          status: target.status,
          createdAt: target.createdAt,
          updatedAt: target.updatedAt,
        },
      });
    }

    if (target.normalizedIgn !== normalized) {
      const clash = await prisma.user.findUnique({
        where: { normalizedIgn: normalized },
        select: { id: true },
      });
      if (clash && clash.id !== target.id) {
        return jsonError(409, "That IGN is already taken");
      }
    }

    try {
      const updated = await prisma.user.update({
        where: { id },
        data: { albionName, normalizedIgn: normalized },
        select: {
          id: true,
          albionName: true,
          role: true,
          status: true,
          createdAt: true,
          updatedAt: true,
        },
      });

      await writeAudit({
        actorId: session.user.id,
        actorNameSnap: session.user.albionName,
        targetId: updated.id,
        targetNameSnap: updated.albionName,
        action: "USER_IGN_CHANGED",
        metadata: { from: target.albionName, to: updated.albionName },
      });

      const res = jsonOk({ user: updated });

      if (session.user.id === updated.id) {
        const { token, expiresAt } = await signSessionToken({
          userId: updated.id,
          role: updated.role,
          status: updated.status,
          albionName: updated.albionName,
        });
        const maxAge = Math.max(
          1,
          Math.floor((expiresAt.getTime() - Date.now()) / 1000),
        );
        res.cookies.set(SESSION_COOKIE, token, cookieOptions(maxAge));
      }

      return res;
    } catch (err) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === "P2002"
      ) {
        return jsonError(409, "That IGN is already taken");
      }
      throw err;
    }
  },
);

import { z } from "zod";
import { jsonError, jsonOk, parseJson, withApi } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { normalizeIgn } from "@/lib/ign";
import {
  hashPassword,
  isValidPassword,
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
} from "@/lib/password";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { writeAudit } from "@/lib/audit";
import { normalizeResetCode } from "@/lib/password-reset-code";
import { verifyResetCode } from "@/lib/password-reset-secret";

export const runtime = "nodejs";

const REDEEM_LIMIT = { limit: 10, windowMs: 15 * 60_000 };

const redeemSchema = z.object({
  albionName: z.string().trim().min(2).max(40),
  code: z.string().trim().min(4).max(20),
  password: z
    .string()
    .min(MIN_PASSWORD_LENGTH, `Password must be at least ${MIN_PASSWORD_LENGTH} characters`)
    .max(MAX_PASSWORD_LENGTH),
});

/**
 * POST /api/auth/password-reset/redeem
 *
 * Public. Body: { albionName, code, password }
 *
 * Verifies the officer-issued one-time code and sets a new password.
 * Code is burned on success. Same error for bad IGN / bad code.
 */
export const POST = withApi(async (req) => {
  const ip = clientIp(req);
  const rl = rateLimit({ key: `pwreset-redeem:${ip}`, ...REDEEM_LIMIT });
  if (!rl.ok) {
    return jsonError(429, "Too many attempts. Try again later.", {
      code: "RATE_LIMITED",
      retryAfterMs: rl.retryAfterMs,
    });
  }

  const input = await parseJson(req, redeemSchema);
  if (!isValidPassword(input.password)) {
    return jsonError(
      400,
      `Password must be ${MIN_PASSWORD_LENGTH}-${MAX_PASSWORD_LENGTH} characters`,
    );
  }

  const normalizedIgn = normalizeIgn(input.albionName);
  const code = normalizeResetCode(input.code);
  if (code.length < 6) {
    return jsonError(401, "Invalid IGN or reset code");
  }

  const user = await prisma.user.findUnique({
    where: { normalizedIgn },
    select: { id: true, albionName: true, status: true },
  });

  const request = user
    ? await prisma.passwordResetRequest.findFirst({
        where: { userId: user.id, status: "APPROVED" },
        orderBy: { createdAt: "desc" },
      })
    : null;

  const dummyHash =
    "$2a$10$abcdefghijklmnopqrstuv0123456789abcdefghijklmnopqrst";
  const hash = request?.codeHash ?? dummyHash;
  const codeOk = await verifyResetCode(code, hash);

  const expired =
    request?.codeExpiresAt != null &&
    request.codeExpiresAt.getTime() <= Date.now();

  if (!user || !request || !codeOk || expired) {
    return jsonError(401, "Invalid IGN or reset code");
  }

  const passwordHash = await hashPassword(input.password);
  const now = new Date();

  await prisma.user.update({
    where: { id: user.id },
    data: { passwordHash },
  });

  await prisma.passwordResetRequest.update({
    where: { id: request.id },
    data: {
      status: "REDEEMED",
      redeemedAt: now,
      codeHash: null,
      codeExpiresAt: null,
    },
  });

  await writeAudit({
    actorId: user.id,
    actorNameSnap: user.albionName,
    targetId: user.id,
    targetNameSnap: user.albionName,
    action: "PASSWORD_RESET_REDEEMED",
    metadata: { requestId: request.id },
  });

  return jsonOk({ ok: true });
});

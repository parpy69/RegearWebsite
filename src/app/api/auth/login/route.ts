import { cookies } from "next/headers";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { verifyPassword } from "@/lib/password";
import { normalizeIgn } from "@/lib/ign";
import {
  SESSION_COOKIE,
  cookieOptions,
  signSessionToken,
} from "@/lib/session";
import { toSessionUser } from "@/lib/auth";
import { jsonError, jsonOk, parseJson, withApi } from "@/lib/api";
import { clientIp, rateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";

const LOGIN_LIMIT = { limit: 30, windowMs: 15 * 60_000 };

/**
 * IGN + password login. Case-insensitive on the IGN — we look up by
 * `normalizedIgn`. Password verification is done against a dummy hash on
 * unknown accounts so bad IGN and bad password take the same amount of time
 * (mild timing-attack mitigation).
 *
 * Account status (PENDING / SUSPENDED / …) is NOT enforced here — we still
 * hand out a session cookie so the client can render the /verify screen and
 * the user knows exactly why they can't get in. Access to regear routes is
 * gated separately by `requireActiveSession`.
 */
const loginSchema = z.object({
  albionName: z.string().trim().min(1, "IGN required").max(40),
  password: z.string().min(1, "Password required"),
});

export const POST = withApi(async (req) => {
  const ip = clientIp(req);
  const rl = rateLimit({ key: `login:${ip}`, ...LOGIN_LIMIT });
  if (!rl.ok) {
    return jsonError(429, "Too many login attempts. Try again later.", {
      code: "RATE_LIMITED",
      retryAfterMs: rl.retryAfterMs,
    });
  }

  const input = await parseJson(req, loginSchema);
  const normalizedIgn = normalizeIgn(input.albionName);

  const user = await prisma.user.findUnique({ where: { normalizedIgn } });

  const dummyHash = "$2a$10$abcdefghijklmnopqrstuv0123456789abcdefghijklmnopqrst";
  const hash = user?.passwordHash ?? dummyHash;
  const ok = await verifyPassword(input.password, hash);

  if (!user || !ok) {
    return jsonError(401, "Invalid IGN or password");
  }

  // REMOVED / REJECTED accounts must not be allowed to obtain a session at all
  // — they're effectively banned. PENDING / SUSPENDED still get a session so
  // the /verify page can explain what's going on.
  if (user.status === "REMOVED" || user.status === "REJECTED") {
    return jsonError(403, "This account is not permitted to sign in", {
      code: "INACTIVE",
    });
  }

  const { token, expiresAt } = await signSessionToken({
    userId: user.id,
    role: user.role,
    status: user.status,
    albionName: user.albionName,
  });

  const maxAge = Math.max(
    1,
    Math.floor((expiresAt.getTime() - Date.now()) / 1000),
  );
  const store = await cookies();
  store.set(SESSION_COOKIE, token, cookieOptions(maxAge));

  // Best-effort last-login tracker for the admin users page. Fire-and-forget
  // — a DB blip must not fail a login.
  prisma.user
    .update({ where: { id: user.id }, data: { lastLoginAt: new Date() } })
    .catch((err) => {
      // eslint-disable-next-line no-console
      console.error("[auth] failed to record lastLoginAt", err);
    });

  return jsonOk({ user: toSessionUser(user) });
});

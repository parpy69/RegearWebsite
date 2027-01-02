import { cookies } from "next/headers";
import { z } from "zod";
import { Prisma, UserRole, UserStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { hashPassword, MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from "@/lib/password";
import { normalizeIgn } from "@/lib/ign";
import {
  SESSION_COOKIE,
  cookieOptions,
  signSessionToken,
} from "@/lib/session";
import { toSessionUser } from "@/lib/auth";
import { jsonError, jsonOk, withApi } from "@/lib/api";
import { deleteByUrl, saveVerificationScreenshot, UploadError } from "@/lib/uploads";
import { clientIp, rateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";

// Moderate anti-flood limit. Single-node in-memory counter — behind a real
// LB this becomes per-instance. Guild-scale traffic makes strict limits
// unnecessary; the goal here is to blunt drive-by signup floods, not zero
// them out. Swap the module for a Redis-backed store if scale ever demands.
const REGISTER_LIMIT = { limit: 20, windowMs: 15 * 60_000 };

/**
 * Signup: in-game name, password and a character-select screenshot. The account
 * and its membership request are created together, so nobody sits as PENDING
 * without a screenshot for admins to review. Every account lands as `status = PENDING` (needs admin/officer
 * approval before hitting the regear system) except the bootstrap admin
 * configured via `INITIAL_ADMIN_ALBION_NAME`, which comes in ACTIVE + ADMIN so
 * a fresh install can approve everyone else.
 *
 * Passwords are hashed with bcrypt in `hashPassword`; nothing here ever stores
 * plaintext — see `src/lib/password.ts`.
 */
const registerSchema = z
  .object({
    albionName: z
      .string()
      .trim()
      .min(2, "IGN must be at least 2 characters")
      .max(40, "IGN is too long")
      // Albion in-game names allow letters, numbers, and a small set of
      // specials. We deliberately reject `@`, `<`, and friends to keep the
      // login surface small.
      .regex(/^[A-Za-z0-9_.\- ]+$/, "IGN has invalid characters"),
    password: z
      .string()
      .min(MIN_PASSWORD_LENGTH, `Password must be at least ${MIN_PASSWORD_LENGTH} characters`)
      .max(MAX_PASSWORD_LENGTH),
    confirmPassword: z.string(),
  })
  .refine((v) => v.password === v.confirmPassword, {
    path: ["confirmPassword"],
    message: "Passwords do not match",
  });

export const POST = withApi(async (req) => {
  const ip = clientIp(req);
  const rl = rateLimit({ key: `register:${ip}`, ...REGISTER_LIMIT });
  if (!rl.ok) {
    return jsonError(429, "Too many signups from this address. Try again later.", {
      code: "RATE_LIMITED",
      retryAfterMs: rl.retryAfterMs,
    });
  }

  // JSON (no file) still works for the first owner account and, outside
  // production, for the smoke scripts.
  const isMultipart = (req.headers.get("content-type") ?? "")
    .toLowerCase()
    .startsWith("multipart/form-data");
  let raw: unknown;
  try {
    raw = isMultipart
      ? Object.fromEntries(await req.formData())
      : await req.json();
  } catch {
    return jsonError(400, "Invalid request body");
  }
  const input = registerSchema.parse(raw);
  const upload = (raw as { screenshot?: unknown }).screenshot;
  const file = upload instanceof File && upload.size > 0 ? upload : null;

  const normalizedIgn = normalizeIgn(input.albionName);
  const passwordHash = await hashPassword(input.password);

  // Bootstrap admin: strictly a cold-start / lockout-recovery mechanism, not
  // a persistent backdoor. Fires only when there are ZERO active admins in
  // the DB, i.e.:
  //   (a) fresh install, no users yet, OR
  //   (b) every existing admin got suspended/removed and we need to recover.
  // In both cases the new account is promoted to ADMIN + ACTIVE:
  //   - The very first signup unconditionally (nobody else can approve them).
  //   - OR any signup whose IGN matches `INITIAL_ADMIN_ALBION_NAME`.
  // Once one active admin exists, this whole branch is dead code — a normal
  // signup with the "magic" IGN just lands as PENDING like everyone else.
  const activeAdminCount = await prisma.user.count({
    where: { role: { in: ["ADMIN", "OWNER"] }, status: "ACTIVE" },
  });
  const bootstrapIgn = normalizeIgn(process.env.INITIAL_ADMIN_ALBION_NAME ?? "");
  const canBootstrap = activeAdminCount === 0;
  const userCount = canBootstrap ? await prisma.user.count() : 1;
  const shouldBootstrap =
    canBootstrap &&
    (userCount === 0 || (bootstrapIgn.length > 0 && bootstrapIgn === normalizedIgn));

  if (!shouldBootstrap && !file && process.env.NODE_ENV === "production") {
    return jsonError(
      400,
      "Upload your character selection screenshot first. Your request can't be sent without it.",
      { field: "screenshot" },
    );
  }

  const taken = () =>
    jsonError(409, "That in-game name is already taken", {
      field: "albionName",
    });
  // Checked before the upload so a taken name doesn't store a file.
  if (await prisma.user.findUnique({ where: { normalizedIgn }, select: { id: true } })) {
    return taken();
  }

  let screenshotUrl: string | null = null;
  if (file && !shouldBootstrap) {
    try {
      screenshotUrl = (await saveVerificationScreenshot(file)).url;
    } catch (err) {
      if (err instanceof UploadError) {
        return jsonError(400, err.message, { field: "screenshot" });
      }
      throw err;
    }
  }

  let user;
  try {
    user = await prisma.user.create({
      data: {
        albionName: input.albionName.trim(),
        normalizedIgn,
        passwordHash,
        role: shouldBootstrap ? UserRole.OWNER : UserRole.MEMBER,
        status: shouldBootstrap ? UserStatus.ACTIVE : UserStatus.PENDING,
        ...(screenshotUrl
          ? {
              membershipRequests: {
                create: {
                  ignAtRequest: input.albionName.trim(),
                  screenshotUrl,
                },
              },
            }
          : {}),
      },
    });
  } catch (err) {
    if (screenshotUrl) await deleteByUrl(screenshotUrl).catch(() => {});
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2002"
    ) {
      // Both `albionName` and `normalizedIgn` are unique — either firing here
      // means the IGN is taken. Surface a friendly message either way.
      return taken();
    }
    throw err;
  }

  // New signups get a session cookie so the client can route them straight to
  // the /verify waiting-room. They're still gated by `requireActiveSession`
  // on every regear page, so having a cookie doesn't grant any access.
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

  return jsonOk({ user: toSessionUser(user) }, 201);
});

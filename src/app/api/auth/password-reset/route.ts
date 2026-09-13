import { z } from "zod";
import { jsonError, jsonOk, withApi } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { normalizeIgn } from "@/lib/ign";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { deleteByUrl, saveVerificationScreenshot, UploadError } from "@/lib/uploads";
import {
  accountCanRequestReset,
  createPasswordResetRequest,
  PasswordResetError,
} from "@/lib/password-reset";

export const runtime = "nodejs";

const SUBMIT_LIMIT = { limit: 5, windowMs: 60 * 60_000 };

const noteSchema = z.string().trim().max(300).optional();

/**
 * POST /api/auth/password-reset
 *
 * Public. Multipart:
 *   - albionName: string
 *   - screenshot: File (PNG/JPG/WEBP ≤10 MB)
 *   - note?: string
 *
 * Creates a PENDING PasswordResetRequest for officers to review.
 */
export const POST = withApi(async (req) => {
  const ip = clientIp(req);
  const perIp = rateLimit({ key: `pwreset:ip:${ip}`, ...SUBMIT_LIMIT });
  if (!perIp.ok) {
    return jsonError(429, "Too many reset requests. Try again later.", {
      code: "RATE_LIMITED",
      retryAfterMs: perIp.retryAfterMs,
    });
  }

  const contentType = req.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().startsWith("multipart/form-data")) {
    return jsonError(415, "Expected multipart/form-data");
  }

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return jsonError(400, "Invalid multipart body");
  }

  const rawIgn = form.get("albionName");
  if (typeof rawIgn !== "string" || rawIgn.trim().length < 2) {
    return jsonError(400, "In-game name is required");
  }
  const albionName = rawIgn.trim();
  const normalizedIgn = normalizeIgn(albionName);

  const perIgn = rateLimit({
    key: `pwreset:ign:${normalizedIgn}`,
    limit: 3,
    windowMs: 60 * 60_000,
  });
  if (!perIgn.ok) {
    return jsonError(429, "Too many reset requests for this IGN. Try again later.", {
      code: "RATE_LIMITED",
      retryAfterMs: perIgn.retryAfterMs,
    });
  }

  const rawNote = form.get("note");
  const noteParsed = noteSchema.safeParse(
    typeof rawNote === "string" ? rawNote : undefined,
  );
  if (!noteParsed.success) {
    return jsonError(400, "Note is too long (max 300 characters)");
  }

  const rawFile = form.get("screenshot");
  const file = rawFile instanceof File && rawFile.size > 0 ? rawFile : null;
  if (!file) return jsonError(400, "Character-select screenshot is required");

  const user = await prisma.user.findUnique({
    where: { normalizedIgn },
    select: { id: true, albionName: true, status: true },
  });
  if (!user) {
    return jsonError(404, "No account with that IGN");
  }
  if (!accountCanRequestReset(user.status)) {
    return jsonError(403, "This account cannot request a password reset", {
      code: "NOT_ELIGIBLE",
    });
  }

  let stored: { url: string } | null = null;
  try {
    stored = await saveVerificationScreenshot(file);
    const created = await createPasswordResetRequest({
      userId: user.id,
      ignAtRequest: user.albionName,
      screenshotUrl: stored.url,
      note: noteParsed.data ?? null,
    });
    return jsonOk(
      {
        request: {
          id: created.id,
          status: created.status,
          createdAt: created.createdAt,
        },
      },
      201,
    );
  } catch (err) {
    if (stored) {
      await deleteByUrl(stored.url).catch(() => {});
    }
    if (err instanceof UploadError) {
      return jsonError(400, err.message);
    }
    if (err instanceof PasswordResetError) {
      const status =
        err.code === "INVALID_STATE"
          ? 500
          : err.code === "NOT_ELIGIBLE"
            ? 403
            : 409;
      return jsonError(status, err.message, { code: err.code });
    }
    throw err;
  }
});

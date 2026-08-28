import { NextResponse } from "next/server";
import { jsonError, jsonOk, withSession } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { deleteByUrl, saveVerificationScreenshot, UploadError } from "@/lib/uploads";
import {
  createMembershipRequest,
  findLatestForUser,
  MembershipRequestError,
} from "@/lib/membership";
import { clientIp, rateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";

// Per-user limit deliberately generous — legit users only submit 1-2/hour but
// smoke tests exercise validation branches back-to-back. Tighten if abuse
// becomes a concern in production.
const VERIFICATION_LIMIT = { limit: 15, windowMs: 60 * 60_000 };

/**
 * POST /api/verification
 *
 * Multipart body:
 *   - screenshot: File (image/png | image/jpeg | image/webp, ≤10 MB)
 *
 * Any signed-in user can call this — including PENDING accounts — since the
 * whole point is to gate ACTIVE status. Callers can be:
 *   - PENDING with no request → new request created.
 *   - PENDING with REJECTED last request → new request created (fresh try).
 *   - PENDING with existing PENDING request → 409.
 *   - anything else (ACTIVE/APPROVED) → 409 (already sorted).
 *
 * The IGN in the request is snapshotted from the current session (single
 * source of truth), not resubmitted by the client. Prevents someone claiming
 * a different IGN in the request than they registered with.
 */
export const POST = withSession(async (req, { session }) => {
  // Two-key rate limit: per-user AND per-IP. Per-user stops an authenticated
  // spammer; per-IP stops someone rotating throwaway signups from one box.
  const perUser = rateLimit({
    key: `verify:user:${session.user.id}`,
    ...VERIFICATION_LIMIT,
  });
  if (!perUser.ok) {
    return jsonError(429, "Too many verification attempts. Try again later.", {
      code: "RATE_LIMITED",
      retryAfterMs: perUser.retryAfterMs,
    });
  }
  const perIp = rateLimit({
    key: `verify:ip:${clientIp(req)}`,
    limit: 10,
    windowMs: 60 * 60_000,
  });
  if (!perIp.ok) {
    return jsonError(429, "Too many verification attempts from this address.", {
      code: "RATE_LIMITED",
      retryAfterMs: perIp.retryAfterMs,
    });
  }

  const contentType = req.headers.get("content-type") ?? "";
  const isMultipart = contentType.toLowerCase().startsWith("multipart/form-data");
  const isJson = contentType.toLowerCase().includes("application/json");

  if (!isMultipart && !isJson) {
    return jsonError(415, "Expected multipart/form-data or application/json");
  }

  let file: File | null = null;
  let preUploadedUrl: string | null = null;

  if (isJson) {
    const body = (await req.json().catch(() => null)) as
      | { screenshotUrl?: string }
      | null;
    if (
      body?.screenshotUrl &&
      body.screenshotUrl.startsWith("/api/uploads/verifications/")
    ) {
      preUploadedUrl = body.screenshotUrl;
    } else {
      return jsonError(400, "screenshotUrl is required");
    }
  } else {
    let form: FormData;
    try {
      form = await req.formData();
    } catch {
      return jsonError(400, "Invalid multipart body");
    }
    const raw = form.get("screenshot");
    if (raw instanceof File && raw.size > 0) file = raw;
    const urlField = form.get("screenshotUrl");
    if (typeof urlField === "string" && urlField.startsWith("/api/uploads/verifications/")) {
      preUploadedUrl = urlField;
    }
    if (!file && !preUploadedUrl) {
      return jsonError(400, "Screenshot is required");
    }
  }

  const existing = await findLatestForUser(session.user.id);
  if (existing?.status === "PENDING") {
    return jsonError(409, "You already have a pending verification request.", {
      code: "ALREADY_PENDING",
    });
  }
  if (existing?.status === "APPROVED") {
    return jsonError(409, "This account has already been verified.", {
      code: "ALREADY_APPROVED",
    });
  }

  let stored: { url: string } | null = preUploadedUrl
    ? { url: preUploadedUrl }
    : null;
  try {
    if (!stored && file) {
      stored = await saveVerificationScreenshot(file);
    }
    if (!stored) return jsonError(400, "Screenshot is required");
    const created = await createMembershipRequest({
      userId: session.user.id,
      ignAtRequest: session.user.albionName,
      screenshotUrl: stored.url,
    });
    return jsonOk({ request: created }, 201);
  } catch (err) {
    // Best-effort cleanup — don't leave orphaned bytes if the DB write fails.
    if (stored && !preUploadedUrl) {
      await deleteByUrl(stored.url).catch(() => {
        // Swallow — orphan is preferable to masking the real error.
      });
    }
    if (err instanceof UploadError) {
      return jsonError(400, err.message);
    }
    if (err instanceof MembershipRequestError) {
      const status = err.code === "INVALID_STATE" ? 500 : 409;
      return jsonError(status, err.message, { code: err.code });
    }
    throw err;
  }
});

// Silence method-not-allowed noise for HEAD/GET pings from clients that
// preflight (Next 15 will otherwise 405).
export function GET() {
  return NextResponse.json({ error: "Method not allowed" }, { status: 405 });
}

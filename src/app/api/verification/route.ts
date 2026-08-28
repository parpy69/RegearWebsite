import { NextResponse } from "next/server";
import { jsonError, jsonOk, withSession } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { deleteByUrl, saveVerificationScreenshot, UploadError } from "@/lib/uploads";
import {
  createMembershipRequest,
  findLatestForUser,
  MembershipRequestError,
} from "@/lib/membership";

export const runtime = "nodejs";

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

  const file = form.get("screenshot");
  if (!(file instanceof File) || file.size === 0) {
    return jsonError(400, "Screenshot is required");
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

  let stored: { url: string } | null = null;
  try {
    stored = await saveVerificationScreenshot(file);
    const created = await createMembershipRequest({
      userId: session.user.id,
      ignAtRequest: session.user.albionName,
      screenshotUrl: stored.url,
    });
    return jsonOk({ request: created }, 201);
  } catch (err) {
    // Best-effort cleanup — don't leave orphaned bytes if the DB write fails.
    if (stored) {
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

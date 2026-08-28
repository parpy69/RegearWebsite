import { jsonError, jsonOk, withAuth } from "@/lib/api";
import {
  getSubmissionById,
  submissionUpdateSchema,
  updateSubmission,
  deleteSubmission,
  SubmissionError,
} from "@/lib/submissions";
import { UploadError, saveScreenshot, saveVideo, deleteByUrl } from "@/lib/uploads";
import { canViewSubmission } from "@/lib/permissions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/**
 * GET /api/regear/submissions/[id]
 * Auth required. Submitter + officers/admins may view.
 */
export const GET = withAuth<Ctx>(async (_req, { session, params }) => {
  const { id } = await params;
  const submission = await getSubmissionById(id);
  if (!submission) return jsonError(404, "Submission not found.");

  if (
    !canViewSubmission(
      { id: session.user.id, role: session.user.role },
      { submitterId: submission.submitterId },
    )
  ) {
    return jsonError(403, "You cannot view this submission.");
  }
  return jsonOk({ submission });
});

/**
 * PATCH /api/regear/submissions/[id]
 *
 *   - multipart: `metadata` JSON string, optional `screenshot` and `video`
 *   - json:      { items?, notes?, location?, deathTime?, clearVideo? }
 *
 * Owner may edit while PENDING; officers may edit anytime. Replacing a
 * screenshot or video evicts the previous file from storage.
 */
export const PATCH = withAuth<Ctx>(async (req, { session, params }) => {
  const { id } = await params;
  const existing = await getSubmissionById(id);
  if (!existing) return jsonError(404, "Submission not found.");

  const contentType = req.headers.get("content-type") ?? "";
  let patchJson: unknown;
  let newScreenshotFile: File | null = null;
  let newVideoFile: File | null = null;
  let clearVideo = false;

  if (contentType.startsWith("multipart/form-data")) {
    let form: FormData;
    try {
      form = await req.formData();
    } catch {
      return jsonError(400, "Malformed multipart body.");
    }
    const rawMeta = form.get("metadata");
    if (typeof rawMeta !== "string") return jsonError(400, "Missing `metadata` field.");
    try {
      patchJson = JSON.parse(rawMeta);
    } catch {
      return jsonError(400, "`metadata` must be valid JSON.");
    }
    const s = form.get("screenshot");
    if (s instanceof File && s.size > 0) newScreenshotFile = s;
    const v = form.get("video");
    if (v instanceof File && v.size > 0) newVideoFile = v;
    if (form.get("clearVideo") === "true") clearVideo = true;
  } else {
    try {
      patchJson = await req.json();
    } catch {
      return jsonError(400, "Expected JSON body.");
    }
    if (patchJson && typeof patchJson === "object" && "clearVideo" in patchJson) {
      clearVideo = Boolean((patchJson as Record<string, unknown>).clearVideo);
      delete (patchJson as Record<string, unknown>).clearVideo;
    }
  }

  const parsed = submissionUpdateSchema.safeParse(patchJson);
  if (!parsed.success) {
    return jsonError(400, "Invalid submission data.", {
      issues: parsed.error.flatten(),
    });
  }

  let newScreenshotUrl: string | undefined;
  let newVideoUrl: string | null | undefined;
  const previousScreenshotUrl = newScreenshotFile ? existing.screenshotUrl : null;
  const previousVideoUrl =
    newVideoFile || clearVideo ? existing.ocBreakVideoUrl : null;

  try {
    if (newScreenshotFile) {
      const saved = await saveScreenshot(newScreenshotFile);
      newScreenshotUrl = saved.url;
    }
    if (newVideoFile) {
      const saved = await saveVideo(newVideoFile);
      newVideoUrl = saved.url;
    } else if (clearVideo) {
      newVideoUrl = null;
    }
  } catch (err) {
    if (newScreenshotUrl) await deleteByUrl(newScreenshotUrl).catch(() => {});
    if (typeof newVideoUrl === "string") await deleteByUrl(newVideoUrl).catch(() => {});
    if (err instanceof UploadError) return jsonError(400, err.message);
    throw err;
  }

  try {
    const updated = await updateSubmission({
      id,
      actor: { id: session.user.id, role: session.user.role },
      patch: parsed.data,
      newScreenshotUrl,
      newVideoUrl,
    });
    if (previousScreenshotUrl) await deleteByUrl(previousScreenshotUrl).catch(() => {});
    if (previousVideoUrl) await deleteByUrl(previousVideoUrl).catch(() => {});
    return jsonOk({ submission: updated });
  } catch (err) {
    // Update rejected — roll back any bytes we just wrote.
    if (newScreenshotUrl) await deleteByUrl(newScreenshotUrl).catch(() => {});
    if (typeof newVideoUrl === "string") await deleteByUrl(newVideoUrl).catch(() => {});
    if (err instanceof SubmissionError) return jsonError(err.status, err.message);
    throw err;
  }
});

/**
 * DELETE /api/regear/submissions/[id]
 *
 * Submitter may delete their own submission while it's still PENDING.
 * Officers/admins may delete any submission. Storage cleanup follows.
 */
export const DELETE = withAuth<Ctx>(async (_req, { session, params }) => {
  const { id } = await params;
  try {
    const media = await deleteSubmission({
      id,
      actor: { id: session.user.id, role: session.user.role },
    });
    if (media.screenshotUrl) await deleteByUrl(media.screenshotUrl).catch(() => {});
    if (media.ocBreakVideoUrl) await deleteByUrl(media.ocBreakVideoUrl).catch(() => {});
    return jsonOk({ ok: true });
  } catch (err) {
    if (err instanceof SubmissionError) return jsonError(err.status, err.message);
    throw err;
  }
});

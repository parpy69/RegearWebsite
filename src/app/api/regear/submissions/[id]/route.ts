import { jsonError, jsonOk, withAuth } from "@/lib/api";
import {
  getSubmissionById,
  submissionUpdateSchema,
  updateSubmission,
  deleteSubmission,
  MAX_SCREENSHOTS_PER_SUBMISSION,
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
 *   - multipart: `metadata` JSON, plus:
 *       - `screenshot` (repeated, optional) — new files to append.
 *         `metadata.keepScreenshotIds` (optional) — ids to retain; anything
 *         not listed is deleted. Omit to keep the current set unchanged.
 *       - `video` (optional) — replaces the OC break clip.
 *       - `clearVideo=true` — drops the OC break clip.
 *   - json:      { date?, items?, notes?, location?, deathTime?, keepScreenshotIds?, clearVideo? }
 *
 * Owner may edit while PENDING (including moving to another CTA day);
 * officers may edit anytime and move any ticket to another day.
 */
export const PATCH = withAuth<Ctx>(async (req, { session, params }) => {
  const { id } = await params;
  const existing = await getSubmissionById(id);
  if (!existing) return jsonError(404, "Submission not found.");

  const contentType = req.headers.get("content-type") ?? "";
  let patchJson: unknown;
  const newScreenshotFiles: File[] = [];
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
    for (const s of form.getAll("screenshot")) {
      if (s instanceof File && s.size > 0) newScreenshotFiles.push(s);
    }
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

  if (newScreenshotFiles.length > MAX_SCREENSHOTS_PER_SUBMISSION) {
    return jsonError(
      400,
      `Too many screenshots in one request (max ${MAX_SCREENSHOTS_PER_SUBMISSION}).`,
    );
  }

  const newScreenshotUrls: string[] = [];
  let newVideoUrl: string | null | undefined;
  const previousVideoUrl =
    newVideoFile || clearVideo ? existing.ocBreakVideoUrl : null;

  try {
    for (const shot of newScreenshotFiles) {
      const saved = await saveScreenshot(shot);
      newScreenshotUrls.push(saved.url);
    }
    if (newVideoFile) {
      const saved = await saveVideo(newVideoFile);
      newVideoUrl = saved.url;
    } else if (clearVideo) {
      newVideoUrl = null;
    }
  } catch (err) {
    for (const url of newScreenshotUrls) await deleteByUrl(url).catch(() => {});
    if (typeof newVideoUrl === "string") await deleteByUrl(newVideoUrl).catch(() => {});
    if (err instanceof UploadError) return jsonError(400, err.message);
    throw err;
  }

  try {
    const { submission, removedScreenshotUrls } = await updateSubmission({
      id,
      actor: { id: session.user.id, role: session.user.role },
      patch: parsed.data,
      newScreenshotUrls,
      newVideoUrl,
    });
    for (const url of removedScreenshotUrls) await deleteByUrl(url).catch(() => {});
    if (previousVideoUrl) await deleteByUrl(previousVideoUrl).catch(() => {});
    return jsonOk({ submission });
  } catch (err) {
    // Update rejected — roll back any bytes we just wrote.
    for (const url of newScreenshotUrls) await deleteByUrl(url).catch(() => {});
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
    for (const url of media.screenshotUrls) await deleteByUrl(url).catch(() => {});
    if (media.ocBreakVideoUrl) await deleteByUrl(media.ocBreakVideoUrl).catch(() => {});
    return jsonOk({ ok: true });
  } catch (err) {
    if (err instanceof SubmissionError) return jsonError(err.status, err.message);
    throw err;
  }
});

import { jsonError, jsonOk, withAuth } from "@/lib/api";
import {
  getSubmissionById,
  submissionUpdateSchema,
  updateSubmission,
  deleteSubmission,
  MAX_OC_BREAK_CLIPS,
  MAX_SCREENSHOTS_PER_SUBMISSION,
  SubmissionError,
} from "@/lib/submissions";
import { UploadError, saveScreenshot, saveVideo, deleteByUrl } from "@/lib/uploads";
import { canViewSubmission } from "@/lib/permissions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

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
 * multipart `metadata` JSON may include keepScreenshotIds / keepOcBreakIds.
 * New files: `screenshot` / `video` (repeated), or Blob `screenshotUrl` / `videoUrl`.
 */
export const PATCH = withAuth<Ctx>(async (req, { session, params }) => {
  const { id } = await params;
  const existing = await getSubmissionById(id);
  if (!existing) return jsonError(404, "Submission not found.");

  const contentType = req.headers.get("content-type") ?? "";
  let patchJson: unknown;
  const newScreenshotFiles: File[] = [];
  const newVideoFiles: File[] = [];
  const preUploadedScreenshots: string[] = [];
  const preUploadedVideos: string[] = [];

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
    for (const v of form.getAll("video")) {
      if (v instanceof File && v.size > 0) newVideoFiles.push(v);
    }
    for (const u of form.getAll("screenshotUrl")) {
      if (typeof u === "string" && u.startsWith("/api/uploads/screenshots/")) {
        preUploadedScreenshots.push(u);
      }
    }
    for (const u of form.getAll("videoUrl")) {
      if (typeof u === "string" && u.startsWith("/api/uploads/videos/")) {
        preUploadedVideos.push(u);
      }
    }
  } else {
    try {
      patchJson = await req.json();
    } catch {
      return jsonError(400, "Expected JSON body.");
    }
  }

  const parsed = submissionUpdateSchema.safeParse(patchJson);
  if (!parsed.success) {
    return jsonError(400, "Invalid submission data.", {
      issues: parsed.error.flatten(),
    });
  }

  if (
    newScreenshotFiles.length + preUploadedScreenshots.length >
    MAX_SCREENSHOTS_PER_SUBMISSION
  ) {
    return jsonError(
      400,
      `Too many screenshots in one request (max ${MAX_SCREENSHOTS_PER_SUBMISSION}).`,
    );
  }
  if (newVideoFiles.length + preUploadedVideos.length > MAX_OC_BREAK_CLIPS) {
    return jsonError(
      400,
      `Too many OC-break clips in one request (max ${MAX_OC_BREAK_CLIPS}).`,
    );
  }

  const newScreenshotUrls: string[] = [...preUploadedScreenshots];
  const newOcBreakUrls: string[] = [...preUploadedVideos];

  try {
    for (const shot of newScreenshotFiles) {
      const saved = await saveScreenshot(shot);
      newScreenshotUrls.push(saved.url);
    }
    for (const clip of newVideoFiles) {
      const saved = await saveVideo(clip);
      newOcBreakUrls.push(saved.url);
    }
  } catch (err) {
    for (const url of newScreenshotUrls) {
      if (!preUploadedScreenshots.includes(url)) await deleteByUrl(url).catch(() => {});
    }
    for (const url of newOcBreakUrls) {
      if (!preUploadedVideos.includes(url)) await deleteByUrl(url).catch(() => {});
    }
    if (err instanceof UploadError) return jsonError(400, err.message);
    throw err;
  }

  try {
    const { submission, removedScreenshotUrls, removedOcBreakUrls } =
      await updateSubmission({
        id,
        actor: { id: session.user.id, role: session.user.role },
        patch: parsed.data,
        newScreenshotUrls,
        newOcBreakUrls,
      });
    for (const url of removedScreenshotUrls) await deleteByUrl(url).catch(() => {});
    for (const url of removedOcBreakUrls) await deleteByUrl(url).catch(() => {});
    return jsonOk({ submission });
  } catch (err) {
    for (const url of newScreenshotUrls) {
      if (!preUploadedScreenshots.includes(url)) await deleteByUrl(url).catch(() => {});
    }
    for (const url of newOcBreakUrls) {
      if (!preUploadedVideos.includes(url)) await deleteByUrl(url).catch(() => {});
    }
    if (err instanceof SubmissionError) return jsonError(err.status, err.message);
    throw err;
  }
});

export const DELETE = withAuth<Ctx>(async (_req, { session, params }) => {
  const { id } = await params;
  try {
    const media = await deleteSubmission({
      id,
      actor: { id: session.user.id, role: session.user.role },
    });
    for (const url of media.screenshotUrls) await deleteByUrl(url).catch(() => {});
    for (const url of media.ocBreakUrls) await deleteByUrl(url).catch(() => {});
    return jsonOk({ ok: true });
  } catch (err) {
    if (err instanceof SubmissionError) return jsonError(err.status, err.message);
    throw err;
  }
});

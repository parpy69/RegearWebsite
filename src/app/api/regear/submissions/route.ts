import { NextResponse } from "next/server";
import { jsonError, jsonOk, withAuth } from "@/lib/api";
import {
  createSubmission,
  submissionInclude,
  submissionMetadataSchema,
  SubmissionError,
} from "@/lib/submissions";
import { UploadError, saveScreenshot, saveVideo, deleteByUrl } from "@/lib/uploads";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/regear/submissions
 * Content-Type: multipart/form-data
 *
 * Fields:
 *  - screenshot: File   (required — PNG/JPEG/WEBP, ≤10 MB)
 *  - video:      File   (optional — MP4/WEBM, ≤25 MB, ≤10s enforced client-side)
 *  - metadata:   JSON string { categorySlug, date, items, notes?, location?, deathTime? }
 */
export const POST = withAuth(async (req, { session }) => {
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return jsonError(400, "Expected multipart/form-data.");
  }

  const rawMeta = form.get("metadata");
  if (typeof rawMeta !== "string") {
    return jsonError(400, "Missing `metadata` field.");
  }

  let parsedMeta: unknown;
  try {
    parsedMeta = JSON.parse(rawMeta);
  } catch {
    return jsonError(400, "`metadata` must be valid JSON.");
  }

  const metaResult = submissionMetadataSchema.safeParse(parsedMeta);
  if (!metaResult.success) {
    return jsonError(400, "Invalid submission data.", {
      issues: metaResult.error.flatten(),
    });
  }

  const screenshot = form.get("screenshot");
  if (!(screenshot instanceof File)) {
    return jsonError(400, "Death screenshot is required.");
  }
  const videoField = form.get("video");
  const videoFile = videoField instanceof File && videoField.size > 0 ? videoField : null;

  let savedScreenshot;
  let savedVideo = null;
  try {
    savedScreenshot = await saveScreenshot(screenshot);
    if (videoFile) savedVideo = await saveVideo(videoFile);
  } catch (err) {
    // Roll back partial uploads so we don't orphan bytes on disk.
    if (savedScreenshot) await deleteByUrl(savedScreenshot.url).catch(() => {});
    if (err instanceof UploadError) return jsonError(400, err.message);
    throw err;
  }

  try {
    const created = await createSubmission({
      submitterId: session.user.id,
      meta: metaResult.data,
      screenshotUrl: savedScreenshot.url,
      ocBreakVideoUrl: savedVideo?.url ?? null,
    });
    const withRelations = await prisma.regearSubmission.findUnique({
      where: { id: created.id },
      include: submissionInclude,
    });
    return jsonOk({ submission: withRelations }, 201);
  } catch (err) {
    // Business-logic failure → clean up the media we just wrote.
    await deleteByUrl(savedScreenshot.url).catch(() => {});
    if (savedVideo) await deleteByUrl(savedVideo.url).catch(() => {});
    if (err instanceof SubmissionError) return jsonError(err.status, err.message);
    throw err;
  }
});

/**
 * GET /api/regear/submissions?threadId=<id>
 * Auth required. Returns every submission in the thread with relations.
 */
export const GET = withAuth(async (req) => {
  const url = new URL(req.url);
  const threadId = url.searchParams.get("threadId");
  if (!threadId) return jsonError(400, "`threadId` is required.");

  const rows = await prisma.regearSubmission.findMany({
    where: { regearThreadId: threadId },
    include: submissionInclude,
    orderBy: { createdAt: "desc" },
  });
  return NextResponse.json({ submissions: rows });
});

import { NextResponse } from "next/server";
import { jsonError, jsonOk, withAuth } from "@/lib/api";
import {
  createSubmission,
  MAX_OC_BREAK_CLIPS,
  MAX_SCREENSHOTS_PER_SUBMISSION,
  submissionInclude,
  submissionMetadataSchema,
  SubmissionError,
} from "@/lib/submissions";
import { UploadError, saveScreenshot, saveVideo, deleteByUrl } from "@/lib/uploads";
import { prisma } from "@/lib/prisma";
import { hasAtLeastRole } from "@/lib/permissions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * POST /api/regear/submissions
 * Content-Type: multipart/form-data
 *
 * Fields:
 *  - screenshot: File[]  (optional — PNG/JPEG/WEBP, ≤10 MB each; up to MAX)
 *  - video:      File[]  (optional — MP4/WEBM/GIF, ≤50 MB each; up to 3; ≤10s for video)
 *  - videoUrl / screenshotUrl: pre-uploaded Blob ACL URLs (repeated)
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

  const screenshotFields = form.getAll("screenshot");
  const screenshots = screenshotFields.filter(
    (f): f is File => f instanceof File && f.size > 0,
  );
  const preUploadedScreenshots = form
    .getAll("screenshotUrl")
    .filter((u): u is string => typeof u === "string" && u.startsWith("/api/uploads/screenshots/"));

  const totalShots = screenshots.length + preUploadedScreenshots.length;
  if (totalShots > MAX_SCREENSHOTS_PER_SUBMISSION) {
    return jsonError(
      400,
      `Too many screenshots (max ${MAX_SCREENSHOTS_PER_SUBMISSION}).`,
    );
  }

  const videoFiles = form
    .getAll("video")
    .filter((f): f is File => f instanceof File && f.size > 0);
  const preUploadedVideos = form
    .getAll("videoUrl")
    .filter((u): u is string => typeof u === "string" && u.startsWith("/api/uploads/videos/"));

  const totalClips = videoFiles.length + preUploadedVideos.length;
  if (totalClips > MAX_OC_BREAK_CLIPS) {
    return jsonError(
      400,
      `Too many OC-break clips (max ${MAX_OC_BREAK_CLIPS}).`,
    );
  }

  const savedScreenshotUrls: string[] = [...preUploadedScreenshots];
  const savedOcBreakUrls: string[] = [...preUploadedVideos];
  try {
    for (const shot of screenshots) {
      const saved = await saveScreenshot(shot);
      savedScreenshotUrls.push(saved.url);
    }
    for (const clip of videoFiles) {
      const saved = await saveVideo(clip);
      savedOcBreakUrls.push(saved.url);
    }
  } catch (err) {
    for (const url of savedScreenshotUrls) {
      if (!preUploadedScreenshots.includes(url)) {
        await deleteByUrl(url).catch(() => {});
      }
    }
    for (const url of savedOcBreakUrls) {
      if (!preUploadedVideos.includes(url)) {
        await deleteByUrl(url).catch(() => {});
      }
    }
    if (err instanceof UploadError) return jsonError(400, err.message);
    throw err;
  }

  try {
    const created = await createSubmission({
      submitterId: session.user.id,
      submitterRole: session.user.role,
      meta: metaResult.data,
      screenshotUrls: savedScreenshotUrls,
      ocBreakUrls: savedOcBreakUrls,
    });
    const withRelations = await prisma.regearSubmission.findUnique({
      where: { id: created.id },
      include: submissionInclude,
    });
    return jsonOk({ submission: withRelations }, 201);
  } catch (err) {
    for (const url of savedScreenshotUrls) {
      if (!preUploadedScreenshots.includes(url)) {
        await deleteByUrl(url).catch(() => {});
      }
    }
    for (const url of savedOcBreakUrls) {
      if (!preUploadedVideos.includes(url)) {
        await deleteByUrl(url).catch(() => {});
      }
    }
    if (err instanceof SubmissionError) return jsonError(err.status, err.message);
    throw err;
  }
});

/**
 * GET /api/regear/submissions?threadId=<id>
 */
export const GET = withAuth(async (req, { session }) => {
  const url = new URL(req.url);
  const threadId = url.searchParams.get("threadId");
  if (!threadId) return jsonError(400, "`threadId` is required.");

  const isOfficer = hasAtLeastRole(session.user.role, "OFFICER");
  const rows = await prisma.regearSubmission.findMany({
    where: {
      regearThreadId: threadId,
      ...(isOfficer ? {} : { submitterId: session.user.id }),
    },
    include: submissionInclude,
    orderBy: { createdAt: "desc" },
  });
  return NextResponse.json({ submissions: rows });
});

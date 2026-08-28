import { NextResponse } from "next/server";
import { jsonError, jsonOk, withAuth } from "@/lib/api";
import {
  createSubmission,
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
 *  - screenshot: File[]  (1..MAX — PNG/JPEG/WEBP, ≤10 MB each; players who
 *                        die more than once in a CTA attach every shot)
 *  - video:      File    (optional — MP4/WEBM, ≤50 MB, ≤10s enforced client-side)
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

  if (screenshots.length === 0 && preUploadedScreenshots.length === 0) {
    return jsonError(400, "At least one death screenshot is required.");
  }
  const totalShots = screenshots.length + preUploadedScreenshots.length;
  if (totalShots > MAX_SCREENSHOTS_PER_SUBMISSION) {
    return jsonError(
      400,
      `Too many screenshots (max ${MAX_SCREENSHOTS_PER_SUBMISSION}).`,
    );
  }

  const videoField = form.get("video");
  const videoFile = videoField instanceof File && videoField.size > 0 ? videoField : null;
  const preUploadedVideo =
    typeof form.get("videoUrl") === "string" &&
    String(form.get("videoUrl")).startsWith("/api/uploads/videos/")
      ? String(form.get("videoUrl"))
      : null;

  const savedScreenshotUrls: string[] = [...preUploadedScreenshots];
  let savedVideo: { url: string } | null = preUploadedVideo
    ? { url: preUploadedVideo }
    : null;
  try {
    for (const shot of screenshots) {
      const saved = await saveScreenshot(shot);
      savedScreenshotUrls.push(saved.url);
    }
    if (videoFile) savedVideo = await saveVideo(videoFile);
  } catch (err) {
    // Roll back only files we uploaded in this request (not pre-registered blob URLs).
    for (const url of savedScreenshotUrls) {
      if (!preUploadedScreenshots.includes(url)) {
        await deleteByUrl(url).catch(() => {});
      }
    }
    if (savedVideo && !preUploadedVideo) {
      await deleteByUrl(savedVideo.url).catch(() => {});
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
      ocBreakVideoUrl: savedVideo?.url ?? null,
    });
    const withRelations = await prisma.regearSubmission.findUnique({
      where: { id: created.id },
      include: submissionInclude,
    });
    return jsonOk({ submission: withRelations }, 201);
  } catch (err) {
    // Business-logic failure → clean up media uploaded in this request only.
    for (const url of savedScreenshotUrls) {
      if (!preUploadedScreenshots.includes(url)) {
        await deleteByUrl(url).catch(() => {});
      }
    }
    if (savedVideo && !preUploadedVideo) {
      await deleteByUrl(savedVideo.url).catch(() => {});
    }
    if (err instanceof SubmissionError) return jsonError(err.status, err.message);
    throw err;
  }
});

/**
 * GET /api/regear/submissions?threadId=<id>
 *
 * Auth required. Officers/admins receive every submission in the thread;
 * members receive only their own. This mirrors what the thread page renders,
 * so a member can't sidestep the UI to peek at teammates' regears.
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

/**
 * High-level upload API for regear submissions.
 *
 * Two media kinds:
 *   - screenshot (image, optional on submissions)
 *   - video      (short OC-break clip, optional, ≤10s)
 *
 * All persistence goes through the pluggable storage layer in `./storage`,
 * so swapping to S3/R2 later means implementing one new driver and setting
 * `STORAGE_DRIVER` in env.
 */

import { getStorage, type MediaKind, type StoredMedia } from "@/lib/storage";
import {
  SCREENSHOT_MAX_BYTES,
  VERIFICATION_MAX_BYTES,
  VIDEO_MAX_BYTES,
  VIDEO_MAX_DURATION_SEC,
} from "@/lib/upload-limits";

export {
  SCREENSHOT_MAX_BYTES,
  VERIFICATION_MAX_BYTES,
  VIDEO_MAX_BYTES,
  VIDEO_MAX_DURATION_SEC,
};

export const SCREENSHOT_MIME_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
]);

export const VIDEO_MIME_TYPES = new Set([
  "video/mp4",
  "video/webm",
  "image/gif",
]);
export const VERIFICATION_MIME_TYPES = SCREENSHOT_MIME_TYPES;

const MIME_TO_EXT: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "video/mp4": "mp4",
  "video/webm": "webm",
  "image/gif": "gif",
};

export class UploadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UploadError";
  }
}

// -----------------------------------------------------------------------------
// Screenshot uploads
// -----------------------------------------------------------------------------

export async function saveScreenshot(file: File): Promise<StoredMedia> {
  if (!SCREENSHOT_MIME_TYPES.has(file.type)) {
    throw new UploadError(
      `Unsupported image type "${file.type || "unknown"}". Use PNG, JPEG or WEBP.`,
    );
  }
  if (file.size <= 0) throw new UploadError("Screenshot is empty.");
  if (file.size > SCREENSHOT_MAX_BYTES) {
    throw new UploadError(
      `Screenshot too large (${(file.size / 1024 / 1024).toFixed(1)} MB). Max ${SCREENSHOT_MAX_BYTES / 1024 / 1024} MB.`,
    );
  }
  return putFile(file, "screenshots");
}

// -----------------------------------------------------------------------------
// Guild-membership verification screenshots
// -----------------------------------------------------------------------------

/**
 * Persist a character-select screenshot for an incoming guild-membership
 * verification request. Same MIME/size envelope as death screenshots — the
 * only difference is where it lands on disk (kind = "verifications") so we
 * can key ACLs off the folder in the uploads route.
 */
export async function saveVerificationScreenshot(file: File): Promise<StoredMedia> {
  if (!VERIFICATION_MIME_TYPES.has(file.type)) {
    throw new UploadError(
      `Unsupported image type "${file.type || "unknown"}". Use PNG, JPEG or WEBP.`,
    );
  }
  if (file.size <= 0) throw new UploadError("Screenshot is empty.");
  if (file.size > VERIFICATION_MAX_BYTES) {
    throw new UploadError(
      `Screenshot too large (${(file.size / 1024 / 1024).toFixed(1)} MB). Max ${VERIFICATION_MAX_BYTES / 1024 / 1024} MB.`,
    );
  }
  return putFile(file, "verifications");
}

// -----------------------------------------------------------------------------
// OC-break video uploads
// -----------------------------------------------------------------------------

export async function saveVideo(file: File): Promise<StoredMedia> {
  if (!VIDEO_MIME_TYPES.has(file.type)) {
    throw new UploadError(
      `Unsupported type "${file.type || "unknown"}". Use MP4, WEBM, or GIF.`,
    );
  }
  if (file.size <= 0) throw new UploadError("Video is empty.");
  if (file.size > VIDEO_MAX_BYTES) {
    throw new UploadError(
      `Video too large (${(file.size / 1024 / 1024).toFixed(1)} MB). Max ${VIDEO_MAX_BYTES / 1024 / 1024} MB.`,
    );
  }
  // Duration is enforced client-side via HTMLMediaElement metadata. The size
  // cap above is the server-side safety net. Wire ffprobe here if you want
  // strict server-side duration checking later.
  return putFile(file, "videos");
}

// -----------------------------------------------------------------------------
// Deletion / URL helpers
// -----------------------------------------------------------------------------

/** Delete a file previously stored via saveScreenshot/saveVideo. */
export async function deleteByUrl(url: string | null | undefined): Promise<void> {
  if (!url) return;
  const storage = getStorage();
  const parsed = storage.keyFromUrl(url);
  if (!parsed) return;
  await storage.delete(parsed.kind, parsed.key);
}

/** Introspect a URL — used by the file-serving route to find the right file. */
export function decodeMediaUrl(url: string): { kind: MediaKind; key: string } | null {
  return getStorage().keyFromUrl(url);
}

// -----------------------------------------------------------------------------
// Internal
// -----------------------------------------------------------------------------

async function putFile(file: File, kind: MediaKind): Promise<StoredMedia> {
  const ext = MIME_TO_EXT[file.type];
  if (!ext) throw new UploadError(`Unsupported MIME type "${file.type}".`);
  const bytes = Buffer.from(await file.arrayBuffer());
  return getStorage().put({ bytes, mime: file.type, ext, kind });
}

"use client";

import { upload } from "@vercel/blob/client";
import type { MediaKind } from "@/lib/storage/types";

const EXT: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
  "video/mp4": "mp4",
  "video/webm": "webm",
};

/**
 * Upload a file straight to Vercel Blob from the browser, then register it
 * so the app can serve it through `/api/uploads/...` with ACLs.
 *
 * Returns the ACL URL (`/api/uploads/<kind>/<key>`).
 */
export async function uploadMediaViaBlob(
  file: File,
  kind: MediaKind,
): Promise<string> {
  const ext = EXT[file.type];
  if (!ext) throw new Error(`Unsupported file type: ${file.type}`);

  const blob = await upload(`regear/${kind}/${file.name}`, file, {
    access: "public",
    handleUploadUrl: "/api/blob/upload",
    clientPayload: JSON.stringify({ kind }),
  });

  const res = await fetch("/api/blob/register", {
    method: "POST",
    headers: { "content-type": "application/json" },
    credentials: "include",
    body: JSON.stringify({
      kind,
      remoteUrl: blob.url,
      mime: file.type,
      size: file.size,
      ext,
    }),
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => null)) as
      | { error?: { message?: string } }
      | null;
    throw new Error(data?.error?.message ?? "Failed to register upload");
  }
  const data = (await res.json()) as { media: { url: string } };
  return data.media.url;
}

export function blobUploadsEnabled(): boolean {
  return process.env.NEXT_PUBLIC_USE_BLOB === "true";
}

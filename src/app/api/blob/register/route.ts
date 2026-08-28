import { z } from "zod";
import { jsonError, jsonOk, parseJson, withSession } from "@/lib/api";
import { registerRemoteMedia } from "@/lib/storage/blob";
import type { MediaKind } from "@/lib/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const bodySchema = z.object({
  kind: z.enum(["screenshots", "videos", "verifications"]),
  remoteUrl: z.string().url(),
  mime: z.string().min(3).max(100),
  size: z.number().int().positive().max(50 * 1024 * 1024),
  ext: z.string().regex(/^[a-z0-9]{2,5}$/i),
});

/**
 * After a browser uploads to Vercel Blob, register the object so we can serve
 * it via `/api/uploads/<kind>/<key>` with the normal ACLs.
 */
export const POST = withSession(async (req) => {
  const input = await parseJson(req, bodySchema);

  // Only accept URLs from Vercel Blob hosts — blocks arbitrary SSRF/proxying.
  let host: string;
  try {
    host = new URL(input.remoteUrl).hostname;
  } catch {
    return jsonError(400, "Invalid remote URL");
  }
  if (!host.endsWith(".public.blob.vercel-storage.com") && host !== "blob.vercel-storage.com") {
    return jsonError(400, "Remote URL is not a Vercel Blob object");
  }

  const stored = await registerRemoteMedia({
    kind: input.kind as MediaKind,
    mime: input.mime,
    size: input.size,
    remoteUrl: input.remoteUrl,
    ext: input.ext,
  });
  return jsonOk({ media: stored }, 201);
});

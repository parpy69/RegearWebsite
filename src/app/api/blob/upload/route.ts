import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import type { MediaKind } from "@/lib/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const KINDS = new Set<MediaKind>(["screenshots", "videos", "verifications"]);

const ALLOWED: Record<MediaKind, string[]> = {
  screenshots: ["image/png", "image/jpeg", "image/webp"],
  verifications: ["image/png", "image/jpeg", "image/webp"],
  videos: ["video/mp4", "video/webm", "image/gif"],
};

/**
 * Token endpoint for `@vercel/blob/client` `upload()`.
 * Browser uploads go straight to Blob — bypasses the ~4.5 MB serverless body cap.
 */
export async function POST(request: Request): Promise<NextResponse> {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await request.json()) as HandleUploadBody;

  try {
    const jsonResponse = await handleUpload({
      body,
      request,
      onBeforeGenerateToken: async (_pathname, clientPayload) => {
        let kind: MediaKind = "screenshots";
        if (clientPayload) {
          try {
            const parsed = JSON.parse(clientPayload) as { kind?: string };
            if (parsed.kind && KINDS.has(parsed.kind as MediaKind)) {
              kind = parsed.kind as MediaKind;
            }
          } catch {
            /* keep default */
          }
        }
        return {
          allowedContentTypes: ALLOWED[kind],
          addRandomSuffix: true,
          tokenPayload: JSON.stringify({
            userId: session.user.id,
            kind,
          }),
        };
      },
    });
    return NextResponse.json(jsonResponse);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Upload failed";
    return NextResponse.json({ error: { message } }, { status: 400 });
  }
}

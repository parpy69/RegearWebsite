import { NextResponse } from "next/server";
import { withAuth } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { getStorage, type MediaKind } from "@/lib/storage";
import { canViewSubmission } from "@/lib/permissions";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ kind: string; filename: string }> };

const ALLOWED_KINDS: readonly MediaKind[] = ["screenshots", "videos"] as const;

/**
 * GET /api/uploads/<kind>/<filename>
 *
 *   kind ∈ { "screenshots", "videos" }
 *
 * Auth required + per-submission ACL: only the submitter or an officer/admin
 * may fetch the file. The random 32-hex filenames are unguessable, but we
 * still enforce the check so someone who links out a URL doesn't leak an
 * image to another guild member.
 *
 * Response has `Cache-Control: private` so proxies never share the bytes.
 */
export const GET = withAuth<Ctx>(async (_req, { session, params }) => {
  const { kind, filename } = await params;
  if (!ALLOWED_KINDS.includes(kind as MediaKind)) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  // Locate the submission the file belongs to so we can enforce ACLs.
  const urlToMatch = `/api/uploads/${kind}/${filename}`;
  const submission = await prisma.regearSubmission.findFirst({
    where: {
      OR: [{ screenshotUrl: urlToMatch }, { ocBreakVideoUrl: urlToMatch }],
    },
    select: { id: true, submitterId: true },
  });
  if (!submission) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  if (
    !canViewSubmission(
      { id: session.user.id, role: session.user.role },
      { submitterId: submission.submitterId },
    )
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const stored = await getStorage().get(kind as MediaKind, filename);
  if (!stored) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  return new NextResponse(new Uint8Array(stored.bytes), {
    status: 200,
    headers: {
      "Content-Type": stored.mime,
      "Content-Length": String(stored.size),
      "Cache-Control": "private, max-age=31536000, immutable",
      // Screenshots must never be embedded on third-party sites.
      "Cross-Origin-Resource-Policy": "same-origin",
    },
  });
});

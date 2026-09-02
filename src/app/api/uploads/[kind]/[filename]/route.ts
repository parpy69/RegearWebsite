import { NextResponse } from "next/server";
import { withSession } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { getStorage, type MediaKind } from "@/lib/storage";
import { canViewSubmission, hasAtLeastRole } from "@/lib/permissions";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ kind: string; filename: string }> };

const ALLOWED_KINDS: readonly MediaKind[] = [
  "screenshots",
  "videos",
  "verifications",
] as const;

/**
 * GET /api/uploads/<kind>/<filename>
 *
 *   kind ∈ { "screenshots", "videos", "verifications" }
 *
 * Auth required + per-file ACL:
 *   - `screenshots` / `videos`  → attached to a RegearSubmission. Submitter
 *     or OFFICER/ADMIN may fetch.
 *   - `verifications`           → attached to a GuildMembershipRequest. The
 *     requesting user or an ADMIN may fetch. (OFFICERs deliberately NOT
 *     included — verification screenshots may contain private character info
 *     the user is trusting the admin team with, not the whole officer group.
 *     Adjust here if guild policy differs.)
 *
 * `withSession` (not `withAuth`) so a PENDING user can still see their own
 * uploaded screenshot on the /verify page — they're not ACTIVE yet.
 * Response has `Cache-Control: private` so proxies never share the bytes.
 */
export const GET = withSession<Ctx>(async (_req, { session, params }) => {
  const { kind, filename } = await params;
  if (!ALLOWED_KINDS.includes(kind as MediaKind)) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const urlToMatch = `/api/uploads/${kind}/${filename}`;

  if (kind === "verifications") {
    const request = await prisma.guildMembershipRequest.findFirst({
      where: { screenshotUrl: urlToMatch },
      select: { userId: true },
    });
    if (!request) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    const isOwner = request.userId === session.user.id;
    const isAdmin = hasAtLeastRole(session.user.role, "ADMIN");
    if (!isOwner && !isAdmin) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
  } else {
    // Screenshot / video paths still need ACTIVE + submission-based ACL.
    if (session.user.status !== "ACTIVE") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const submission = await prisma.regearSubmission.findFirst({
      where: {
        OR: [
          { ocBreakVideoUrl: urlToMatch },
          { screenshots: { some: { url: urlToMatch } } },
          { ocBreakClips: { some: { url: urlToMatch } } },
        ],
      },
      select: { id: true, submitterId: true },
    });
    if (!submission) {
      // Staff-chat pictures (and in-flight screenshot uploads) aren't tied to
      // a regear submission. Officers already see every submission; they may
      // fetch unattached screenshot/video keys. Members still 404.
      if (!hasAtLeastRole(session.user.role, "OFFICER")) {
        return NextResponse.json({ error: "Not found" }, { status: 404 });
      }
    } else if (
      !canViewSubmission(
        { id: session.user.id, role: session.user.role },
        { submitterId: submission.submitterId },
      )
    ) {
      // Officer/admin fallback for edge cases where the helper's owner check
      // fails but the role is elevated. Belt-and-braces.
      if (!hasAtLeastRole(session.user.role, "OFFICER")) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
    }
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
      "Cross-Origin-Resource-Policy": "same-origin",
    },
  });
});

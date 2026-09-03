import { jsonError, jsonOk, parseJson, withMinRole } from "@/lib/api";
import {
  reviewSubmission,
  submissionReviewSchema,
  SubmissionError,
} from "@/lib/submissions";
import { OfficerNoteError } from "@/lib/officer-notes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/**
 * POST /api/regear/submissions/[id]/review
 *
 * Officer/admin only. Body: { status: PENDING|APPROVED|REJECTED|REGEARED,
 * reviewNote?: string } — reviewNote, if new, is appended as this officer's
 * own note and never overwrites someone else's.
 *
 * Status transitions drive the tally directly — any officer action here
 * causes every dashboard, thread page and category summary to reflect the
 * new numbers on next fetch (all reads pull straight from the DB).
 */
export const POST = withMinRole<Ctx>("OFFICER", async (req, { session, params }) => {
  const { id } = await params;
  const input = await parseJson(req, submissionReviewSchema);
  try {
    const updated = await reviewSubmission({
      id,
      reviewer: {
        id: session.user.id,
        role: session.user.role,
        albionName: session.user.albionName,
      },
      input,
    });
    return jsonOk({ submission: updated });
  } catch (err) {
    if (err instanceof SubmissionError || err instanceof OfficerNoteError) {
      return jsonError(err.status, err.message);
    }
    throw err;
  }
});

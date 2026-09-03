import { jsonError, jsonOk, parseJson, withMinRole } from "@/lib/api";
import {
  deleteOwnOfficerNote,
  officerNoteBodySchema,
  OfficerNoteError,
  updateOwnOfficerNote,
} from "@/lib/officer-notes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string; noteId: string }> };

/**
 * PATCH /api/regear/submissions/[id]/notes/[noteId]
 *
 * Author-only edit. Officers cannot change someone else's note.
 */
export const PATCH = withMinRole<Ctx>("OFFICER", async (req, { session, params }) => {
  const { id, noteId } = await params;
  const { body } = await parseJson(req, officerNoteBodySchema);
  try {
    await updateOwnOfficerNote({
      noteId,
      submissionId: id,
      actor: { id: session.user.id, role: session.user.role },
      body,
    });
    return jsonOk({ ok: true });
  } catch (err) {
    if (err instanceof OfficerNoteError) return jsonError(err.status, err.message);
    throw err;
  }
});

/**
 * DELETE /api/regear/submissions/[id]/notes/[noteId]
 *
 * Author-only delete.
 */
export const DELETE = withMinRole<Ctx>("OFFICER", async (_req, { session, params }) => {
  const { id, noteId } = await params;
  try {
    await deleteOwnOfficerNote({
      noteId,
      submissionId: id,
      actor: { id: session.user.id, role: session.user.role },
    });
    return jsonOk({ ok: true });
  } catch (err) {
    if (err instanceof OfficerNoteError) return jsonError(err.status, err.message);
    throw err;
  }
});

import { jsonError, jsonOk, parseJson, withMinRole } from "@/lib/api";
import {
  addOfficerNote,
  officerNoteBodySchema,
  OfficerNoteError,
} from "@/lib/officer-notes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/**
 * POST /api/regear/submissions/[id]/notes
 *
 * Officer/admin only. Appends a note authored by the caller. Never overwrites
 * another officer's note.
 */
export const POST = withMinRole<Ctx>("OFFICER", async (req, { session, params }) => {
  const { id } = await params;
  const { body } = await parseJson(req, officerNoteBodySchema);
  try {
    await addOfficerNote({
      submissionId: id,
      actor: {
        id: session.user.id,
        role: session.user.role,
        albionName: session.user.albionName,
      },
      body,
    });
    return jsonOk({ ok: true });
  } catch (err) {
    if (err instanceof OfficerNoteError) return jsonError(err.status, err.message);
    throw err;
  }
});

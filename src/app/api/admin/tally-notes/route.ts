import { UserRole } from "@prisma/client";
import { jsonError, jsonOk, parseJson, withMinRole } from "@/lib/api";
import {
  getOwnTallyNotes,
  saveOwnTallyNotes,
  tallyNotesBodySchema,
  TallyNotesError,
} from "@/lib/tally-admin-notes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/admin/tally-notes — caller's personal tally scratchpad. */
export const GET = withMinRole(UserRole.OFFICER, async (_req, { session }) => {
  const body = await getOwnTallyNotes(session.user.id);
  return jsonOk({ body });
});

/** PUT /api/admin/tally-notes — save the caller's personal tally scratchpad. */
export const PUT = withMinRole(UserRole.OFFICER, async (req, { session }) => {
  const { body } = await parseJson(req, tallyNotesBodySchema);
  try {
    const saved = await saveOwnTallyNotes({
      userId: session.user.id,
      role: session.user.role,
      body,
    });
    return jsonOk({ body: saved });
  } catch (err) {
    if (err instanceof TallyNotesError) return jsonError(err.status, err.message);
    throw err;
  }
});

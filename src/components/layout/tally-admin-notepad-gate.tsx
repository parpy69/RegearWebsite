import { getSession } from "@/lib/auth";
import { hasAtLeastRole } from "@/lib/permissions";
import { getOwnTallyNotes } from "@/lib/tally-admin-notes";
import { TallyAdminNotepad } from "@/components/layout/tally-admin-notepad";

/** Officer+ personal tally notebox. Per-user — nobody else can read it. */
export async function TallyAdminNotepadGate() {
  const session = await getSession();
  if (!session || session.user.status !== "ACTIVE") return null;
  if (!hasAtLeastRole(session.user.role, "OFFICER")) return null;
  const initialBody = await getOwnTallyNotes(session.user.id);
  return <TallyAdminNotepad initialBody={initialBody} />;
}

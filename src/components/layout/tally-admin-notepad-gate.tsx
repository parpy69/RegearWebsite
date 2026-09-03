import { getSession } from "@/lib/auth";
import { hasAtLeastRole } from "@/lib/permissions";
import { getOwnTallyNotes } from "@/lib/tally-admin-notes";
import { TallyAdminNotepad } from "@/components/layout/tally-admin-notepad";

/** ADMIN/OWNER only. Officers never mount the tally notebox. */
export async function TallyAdminNotepadGate() {
  const session = await getSession();
  if (!session || session.user.status !== "ACTIVE") return null;
  if (!hasAtLeastRole(session.user.role, "ADMIN")) return null;
  const initialBody = await getOwnTallyNotes(session.user.id);
  return <TallyAdminNotepad initialBody={initialBody} />;
}

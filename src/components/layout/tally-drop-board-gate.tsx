import { getSession } from "@/lib/auth";
import { hasAtLeastRole } from "@/lib/permissions";
import { TallyDropBoard } from "@/components/layout/tally-drop-board";

/** Mounts the officer drop board for ACTIVE OFFICER+ only. */
export async function TallyDropBoardGate() {
  const session = await getSession();
  if (!session || session.user.status !== "ACTIVE") return null;
  if (!hasAtLeastRole(session.user.role, "OFFICER")) return null;
  return <TallyDropBoard />;
}

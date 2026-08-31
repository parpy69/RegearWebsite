import type { Metadata } from "next";
import { requireActiveSession } from "@/lib/auth";
import { hasAtLeastRole } from "@/lib/permissions";
import { getTournament } from "@/lib/tournament";
import { TournamentBracket } from "@/components/bracket/tournament-bracket";

export const metadata: Metadata = { title: "Bracket" };
export const dynamic = "force-dynamic";

export default async function BracketPage() {
  const { user } = await requireActiveSession();
  const bracket = await getTournament();
  const canEdit = hasAtLeastRole(user.role, "ADMIN");

  return <TournamentBracket initial={bracket} canEdit={canEdit} />;
}

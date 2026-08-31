import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  emptyBracket,
  normalizeBracket,
  type BracketSize,
  type BracketState,
} from "@/lib/bracket";

const TOURNAMENT_ID = "current";

export async function getTournament(): Promise<BracketState> {
  const row = await prisma.tournament.findUnique({
    where: { id: TOURNAMENT_ID },
  });
  if (!row) return emptyBracket();
  return normalizeBracket({
    title: row.title,
    size: row.size,
    matches: row.matches,
    prizePool: row.prizePool,
    rules: row.rules,
  });
}

export async function saveTournament(
  state: BracketState,
  updatedById: string,
): Promise<BracketState> {
  const next = normalizeBracket(state);
  const matches = JSON.parse(JSON.stringify(next.matches)) as Prisma.InputJsonValue;
  const row = await prisma.tournament.upsert({
    where: { id: TOURNAMENT_ID },
    create: {
      id: TOURNAMENT_ID,
      title: next.title,
      size: next.size,
      matches,
      prizePool: next.prizePool,
      rules: next.rules,
      updatedById,
    },
    update: {
      title: next.title,
      size: next.size,
      matches,
      prizePool: next.prizePool,
      rules: next.rules,
      updatedById,
    },
  });
  return normalizeBracket({
    title: row.title,
    size: row.size as BracketSize,
    matches: row.matches,
    prizePool: row.prizePool,
    rules: row.rules,
  });
}

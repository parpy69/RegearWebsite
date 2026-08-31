import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  emptyBracket,
  normalizeBracket,
  type BracketState,
} from "@/lib/bracket";

const TOURNAMENT_ID = "current";

export type TournamentSnapshot = {
  bracket: BracketState;
  updatedAt: string | null;
};

function fromRow(row: {
  title: string;
  size: number;
  matches: unknown;
  prizePool: string;
  rules: string;
  updatedAt: Date;
}): TournamentSnapshot {
  return {
    bracket: normalizeBracket({
      title: row.title,
      size: row.size,
      matches: row.matches,
      prizePool: row.prizePool,
      rules: row.rules,
    }),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function getTournamentSnapshot(): Promise<TournamentSnapshot> {
  const row = await prisma.tournament.findUnique({
    where: { id: TOURNAMENT_ID },
  });
  if (!row) return { bracket: emptyBracket(), updatedAt: null };
  return fromRow(row);
}

export async function getTournament(): Promise<BracketState> {
  return (await getTournamentSnapshot()).bracket;
}

export async function saveTournament(
  state: BracketState,
  updatedById: string,
): Promise<TournamentSnapshot> {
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
  return fromRow(row);
}

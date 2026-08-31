import { z } from "zod";
import { UserRole } from "@prisma/client";
import { jsonOk, parseJson, withAuth, withMinRole } from "@/lib/api";
import { BRACKET_SIZES } from "@/lib/bracket";
import { getTournamentSnapshot, saveTournament } from "@/lib/tournament";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const matchSchema = z.object({
  teamA: z.string().max(48),
  teamB: z.string().max(48),
  scoreA: z.number().int().min(0).max(99).nullable(),
  scoreB: z.number().int().min(0).max(99).nullable(),
});

const bodySchema = z.object({
  title: z.string().trim().min(1).max(80),
  size: z.union([z.literal(4), z.literal(8), z.literal(16)]),
  matches: z.record(z.string(), matchSchema),
  prizePool: z.string().max(2000).optional().default(""),
  rules: z.string().max(4000).optional().default(""),
});

export const GET = withAuth(async () => {
  const snap = await getTournamentSnapshot();
  const res = jsonOk(snap);
  res.headers.set("Cache-Control", "no-store, max-age=0");
  return res;
});

export const PATCH = withMinRole(UserRole.ADMIN, async (req, { session }) => {
  const body = await parseJson(req, bodySchema);
  if (!BRACKET_SIZES.includes(body.size)) {
    body.size = 8;
  }
  const snap = await saveTournament(body, session.user.id);
  const res = jsonOk(snap);
  res.headers.set("Cache-Control", "no-store, max-age=0");
  return res;
});

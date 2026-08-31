/** Single-elim bracket state. Safe for client + server. */

export const BRACKET_SIZES = [4, 8, 16] as const;
export type BracketSize = (typeof BRACKET_SIZES)[number];

export interface BracketMatch {
  teamA: string;
  teamB: string;
  scoreA: number | null;
  scoreB: number | null;
}

export interface BracketState {
  title: string;
  size: BracketSize;
  matches: Record<string, BracketMatch>;
  prizePool: string;
  rules: string;
}

export const DEFAULT_TITLE = "500m 20v20 TOURNAMENT";

export const DEFAULT_PRIZE_POOL = `1st — TBD
2nd — TBD
3rd — TBD`;

export const DEFAULT_RULES = `• 20v20 single elimination
• Best of 1 unless called otherwise
• No-show = forfeit
• Admin call is final`;

export function matchKey(round: number, slot: number): string {
  return `r${round}-${slot}`;
}

export function parseMatchKey(key: string): { round: number; slot: number } | null {
  const m = /^r(\d+)-(\d+)$/.exec(key);
  if (!m) return null;
  return { round: Number(m[1]), slot: Number(m[2]) };
}

export function roundCount(size: BracketSize): number {
  return Math.log2(size);
}

export function matchesInRound(size: BracketSize, round: number): number {
  return size / 2 / 2 ** round;
}

export function emptyMatch(): BracketMatch {
  return { teamA: "", teamB: "", scoreA: null, scoreB: null };
}

export function emptyBracket(
  size: BracketSize = 8,
  title = DEFAULT_TITLE,
): BracketState {
  const matches: Record<string, BracketMatch> = {};
  const rounds = roundCount(size);
  for (let r = 0; r < rounds; r++) {
    const n = matchesInRound(size, r);
    for (let s = 0; s < n; s++) {
      matches[matchKey(r, s)] = emptyMatch();
    }
  }
  return {
    title,
    size,
    matches,
    prizePool: DEFAULT_PRIZE_POOL,
    rules: DEFAULT_RULES,
  };
}

export function normalizeBracket(raw: unknown): BracketState {
  const fallback = emptyBracket();
  if (!raw || typeof raw !== "object") return fallback;
  const o = raw as Partial<BracketState>;
  const size = BRACKET_SIZES.includes(o.size as BracketSize)
    ? (o.size as BracketSize)
    : 8;
  const rawTitle = typeof o.title === "string" ? o.title.trim() : "";
  const base = emptyBracket(
    size,
    !rawTitle || rawTitle === "20v20 Tournament" ? DEFAULT_TITLE : rawTitle,
  );
  if (typeof o.prizePool === "string" && o.prizePool.trim()) {
    base.prizePool = o.prizePool;
  }
  if (typeof o.rules === "string" && o.rules.trim()) {
    base.rules = o.rules;
  }
  if (o.matches && typeof o.matches === "object") {
    for (const key of Object.keys(base.matches)) {
      const m = (o.matches as Record<string, Partial<BracketMatch>>)[key];
      if (!m || typeof m !== "object") continue;
      base.matches[key] = {
        teamA: typeof m.teamA === "string" ? m.teamA : "",
        teamB: typeof m.teamB === "string" ? m.teamB : "",
        scoreA: Number.isFinite(m.scoreA) ? Number(m.scoreA) : null,
        scoreB: Number.isFinite(m.scoreB) ? Number(m.scoreB) : null,
      };
    }
  }
  return base;
}

export type Side = "A" | "B";

export function matchWinner(m: BracketMatch): Side | null {
  const a = m.teamA.trim();
  const b = m.teamB.trim();
  if (!a && !b) return null;
  if (m.scoreA == null || m.scoreB == null) return null;
  if (m.scoreA === m.scoreB) return null;
  if (m.scoreA > m.scoreB) return a ? "A" : null;
  return b ? "B" : null;
}

export function winnerName(m: BracketMatch): string {
  const w = matchWinner(m);
  if (w === "A") return m.teamA.trim();
  if (w === "B") return m.teamB.trim();
  return "";
}

export function roundLabel(size: BracketSize, round: number): string {
  const last = roundCount(size) - 1;
  if (round === last) return "Final";
  if (round === last - 1) return "Semifinals";
  if (round === last - 2) return "Quarterfinals";
  return `Round of ${matchesInRound(size, round) * 2}`;
}

export function championName(state: BracketState): string {
  const last = roundCount(state.size) - 1;
  return winnerName(state.matches[matchKey(last, 0)] ?? emptyMatch());
}

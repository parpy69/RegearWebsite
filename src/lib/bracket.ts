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

export const DEFAULT_RULES = `• 8-team 20v20
• Winners bracket is single elimination
• QF + SF losers drop into the losers bracket for 3rd
• Best of 1 unless called otherwise
• No-show = forfeit
• Admin call is final`;

export function matchKey(round: number, slot: number): string {
  return `r${round}-${slot}`;
}

export function loserMatchKey(round: number, slot: number): string {
  return `l${round}-${slot}`;
}

export function hasLosersBracket(size: BracketSize): boolean {
  return size === 8;
}

/** 8-team consolation: QF losers → SF drop-in → 3rd place. */
export const LOSER_MATCH_KEYS = [
  loserMatchKey(0, 0),
  loserMatchKey(0, 1),
  loserMatchKey(1, 0),
  loserMatchKey(1, 1),
  loserMatchKey(2, 0),
] as const;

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
  if (hasLosersBracket(size)) {
    for (const key of LOSER_MATCH_KEYS) {
      matches[key] = emptyMatch();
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

/** Wipe matches / change size. Title, prize pool, and rules stay. */
export function rebuildBracket(
  prev: BracketState,
  size: BracketSize = prev.size,
): BracketState {
  return {
    ...emptyBracket(size, prev.title),
    prizePool: prev.prizePool,
    rules: prev.rules,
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
  return seedBracket(base);
}

export type Side = "A" | "B";

export function matchWinner(m: BracketMatch, need = 1): Side | null {
  const a = m.teamA.trim();
  const b = m.teamB.trim();
  if (!a && !b) return null;
  if (m.scoreA == null || m.scoreB == null) return null;
  if (m.scoreA === m.scoreB) return null;
  const high = Math.max(m.scoreA, m.scoreB);
  if (high < need) return null;
  if (m.scoreA > m.scoreB) return a ? "A" : null;
  return b ? "B" : null;
}

export function winnerName(m: BracketMatch, need = 1): string {
  const w = matchWinner(m, need);
  if (w === "A") return m.teamA.trim();
  if (w === "B") return m.teamB.trim();
  return "";
}

export function loserName(m: BracketMatch, need = 1): string {
  const w = matchWinner(m, need);
  if (w === "A") return m.teamB.trim();
  if (w === "B") return m.teamA.trim();
  return "";
}

function placeTeams(m: BracketMatch, teamA: string, teamB: string): BracketMatch {
  const a = teamA.trim();
  const b = teamB.trim();
  return {
    teamA: a,
    teamB: b,
    scoreA: m.teamA.trim() === a && a ? m.scoreA : null,
    scoreB: m.teamB.trim() === b && b ? m.scoreB : null,
  };
}

function slotFromFeeder(
  current: string,
  incoming: string,
  feeder: BracketMatch,
): string {
  if (incoming) return incoming;
  const cur = current.trim();
  if (cur && (cur === feeder.teamA.trim() || cur === feeder.teamB.trim())) {
    return "";
  }
  return cur;
}

function placeFromFeeders(
  child: BracketMatch,
  feedA: BracketMatch,
  needA: number,
  feedB: BracketMatch,
  needB: number,
): BracketMatch {
  const nextA = slotFromFeeder(child.teamA, winnerName(feedA, needA), feedA);
  const nextB = slotFromFeeder(child.teamB, winnerName(feedB, needB), feedB);
  return {
    teamA: nextA,
    teamB: nextB,
    scoreA: child.teamA.trim() === nextA && nextA ? child.scoreA : null,
    scoreB: child.teamB.trim() === nextB && nextB ? child.scoreB : null,
  };
}

export function seedWinnersBracket(state: BracketState): BracketState {
  const rounds = roundCount(state.size);
  const m = { ...state.matches };
  for (let r = 0; r < rounds - 1; r++) {
    const n = matchesInRound(state.size, r);
    for (let s = 0; s < n; s += 2) {
      const childKey = matchKey(r + 1, s / 2);
      const ka = matchKey(r, s);
      const kb = matchKey(r, s + 1);
      m[childKey] = placeFromFeeders(
        m[childKey] ?? emptyMatch(),
        m[ka] ?? emptyMatch(),
        winsNeededForKey(state.size, ka),
        m[kb] ?? emptyMatch(),
        winsNeededForKey(state.size, kb),
      );
    }
  }
  return { ...state, matches: m };
}

export function seedBracket(state: BracketState): BracketState {
  return seedLosersBracket(seedWinnersBracket(state));
}

/** Loser only once the series is actually over. */
export function resolvedLoser(
  state: BracketState,
  round: number,
  slot: number,
): string {
  const key = matchKey(round, slot);
  const m = state.matches[key] ?? emptyMatch();
  return loserName(m, winsNeededForKey(state.size, key));
}

export function seedLosersBracket(state: BracketState): BracketState {
  if (!hasLosersBracket(state.size)) return state;
  const m = { ...state.matches };
  const take = (key: string) => m[key] ?? emptyMatch();

  const l00 = placeTeams(
    take(loserMatchKey(0, 0)),
    resolvedLoser(state, 0, 0),
    resolvedLoser(state, 0, 1),
  );
  const l01 = placeTeams(
    take(loserMatchKey(0, 1)),
    resolvedLoser(state, 0, 2),
    resolvedLoser(state, 0, 3),
  );
  m[loserMatchKey(0, 0)] = l00;
  m[loserMatchKey(0, 1)] = l01;

  const l10 = placeTeams(
    take(loserMatchKey(1, 0)),
    winnerName(l00),
    resolvedLoser(state, 1, 1),
  );
  const l11 = placeTeams(
    take(loserMatchKey(1, 1)),
    winnerName(l01),
    resolvedLoser(state, 1, 0),
  );
  m[loserMatchKey(1, 0)] = l10;
  m[loserMatchKey(1, 1)] = l11;

  m[loserMatchKey(2, 0)] = placeTeams(
    take(loserMatchKey(2, 0)),
    winnerName(l10),
    winnerName(l11),
  );

  return { ...state, matches: m };
}

export function roundLabel(size: BracketSize, round: number): string {
  const last = roundCount(size) - 1;
  if (round === last) return "Final";
  if (round === last - 1) return "Semifinals";
  if (round === last - 2) return "Quarterfinals";
  return `Round of ${matchesInRound(size, round) * 2}`;
}

export function roundFormat(size: BracketSize, round: number): string {
  const last = roundCount(size) - 1;
  if (round === last) return "Best of 5";
  if (round === last - 1) return "Best of 3";
  return "1 Round";
}

/** Games needed to take the series. Bo1=1, Bo3=2, Bo5=3. */
export function winsNeededForKey(size: BracketSize, key: string): number {
  const wr = /^r(\d+)-/.exec(key);
  if (wr) {
    const round = Number(wr[1]);
    const last = roundCount(size) - 1;
    if (round === last) return 3;
    if (round === last - 1) return 2;
    return 1;
  }
  const lr = /^l(\d+)-/.exec(key);
  if (lr && Number(lr[1]) === 2) return 2;
  return 1;
}

export function championName(state: BracketState): string {
  const last = roundCount(state.size) - 1;
  const key = matchKey(last, 0);
  return winnerName(
    state.matches[key] ?? emptyMatch(),
    winsNeededForKey(state.size, key),
  );
}

export function runnerUpName(state: BracketState): string {
  const last = roundCount(state.size) - 1;
  const key = matchKey(last, 0);
  return loserName(
    state.matches[key] ?? emptyMatch(),
    winsNeededForKey(state.size, key),
  );
}

export function thirdPlaceName(state: BracketState): string {
  if (!hasLosersBracket(state.size)) return "";
  const key = loserMatchKey(2, 0);
  return winnerName(
    state.matches[key] ?? emptyMatch(),
    winsNeededForKey(state.size, key),
  );
}

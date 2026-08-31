import { describe, expect, it } from "vitest";
import {
  championName,
  emptyBracket,
  loserMatchKey,
  matchKey,
  matchWinner,
  normalizeBracket,
  rebuildBracket,
  roundCount,
  seedBracket,
  seedLosersBracket,
  thirdPlaceName,
} from "@/lib/bracket";

describe("bracket", () => {
  it("builds an 8-team tree", () => {
    const b = emptyBracket(8);
    expect(roundCount(8)).toBe(3);
    expect(Object.keys(b.matches)).toHaveLength(12);
    expect(b.matches[matchKey(0, 0)]).toEqual({
      teamA: "",
      teamB: "",
      scoreA: null,
      scoreB: null,
    });
  });

  it("picks a winner from scores", () => {
    expect(
      matchWinner({ teamA: "Alpha", teamB: "Beta", scoreA: 2, scoreB: 1 }),
    ).toBe("A");
    expect(
      matchWinner({ teamA: "Alpha", teamB: "Beta", scoreA: 1, scoreB: 2 }),
    ).toBe("B");
    expect(
      matchWinner({ teamA: "Alpha", teamB: "Beta", scoreA: 1, scoreB: 1 }),
    ).toBeNull();
    expect(
      matchWinner(
        { teamA: "Alpha", teamB: "Beta", scoreA: 1, scoreB: 0 },
        2,
      ),
    ).toBeNull();
    expect(
      matchWinner(
        { teamA: "Alpha", teamB: "Beta", scoreA: 2, scoreB: 1 },
        2,
      ),
    ).toBe("A");
    expect(
      matchWinner(
        { teamA: "Alpha", teamB: "Beta", scoreA: 2, scoreB: 0 },
        3,
      ),
    ).toBeNull();
    expect(
      matchWinner(
        { teamA: "Alpha", teamB: "Beta", scoreA: 3, scoreB: 1 },
        3,
      ),
    ).toBe("A");
  });

  it("names the champion from the final", () => {
    const b = emptyBracket(4, "Test");
    b.matches[matchKey(1, 0)] = {
      teamA: "Wolves",
      teamB: "Hawks",
      scoreA: 3,
      scoreB: 1,
    };
    expect(championName(b)).toBe("Wolves");
  });

  it("normalizes junk input", () => {
    const b = normalizeBracket({ title: "  Clash  ", size: 99, matches: {} });
    expect(b.title).toBe("Clash");
    expect(b.size).toBe(8);
  });

  it("rebuild keeps prize pool and rules", () => {
    const b = emptyBracket(8, "Test");
    b.prizePool = "1st — 80m";
    b.rules = "Custom rules stay";
    const next = rebuildBracket(b, 16);
    expect(next.size).toBe(16);
    expect(next.prizePool).toBe("1st — 80m");
    expect(next.rules).toBe("Custom rules stay");
    expect(next.matches[matchKey(0, 0)]).toEqual({
      teamA: "",
      teamB: "",
      scoreA: null,
      scoreB: null,
    });
  });

  it("keeps prize pool and rules", () => {
    const b = normalizeBracket({
      title: "Clash",
      size: 8,
      matches: {},
      prizePool: "1st — 50m",
      rules: "Bo3 finals",
    });
    expect(b.prizePool).toBe("1st — 50m");
    expect(b.rules).toBe("Bo3 finals");
  });

  it("drops QF losers into the losers bracket", () => {
    const b = emptyBracket(8, "Test");
    b.matches[matchKey(0, 0)] = {
      teamA: "Rookie",
      teamB: "Low HP",
      scoreA: 2,
      scoreB: 1,
    };
    b.matches[matchKey(0, 1)] = {
      teamA: "Nadal",
      teamB: "Gangpyo",
      scoreA: 0,
      scoreB: 1,
    };
    const seeded = seedLosersBracket(b);
    expect(seeded.matches[loserMatchKey(0, 0)]).toMatchObject({
      teamA: "Low HP",
      teamB: "Nadal",
    });
  });

  it("drops the opposite SF loser into losers semis", () => {
    const b = emptyBracket(8, "Test");
    b.matches[matchKey(0, 0)] = {
      teamA: "A1",
      teamB: "A2",
      scoreA: 1,
      scoreB: 0,
    };
    b.matches[matchKey(0, 1)] = {
      teamA: "B1",
      teamB: "B2",
      scoreA: 1,
      scoreB: 0,
    };
    b.matches[matchKey(0, 2)] = {
      teamA: "C1",
      teamB: "C2",
      scoreA: 1,
      scoreB: 0,
    };
    b.matches[matchKey(0, 3)] = {
      teamA: "D1",
      teamB: "D2",
      scoreA: 1,
      scoreB: 0,
    };
    b.matches[loserMatchKey(0, 0)] = {
      teamA: "A2",
      teamB: "B2",
      scoreA: 1,
      scoreB: 0,
    };
    b.matches[matchKey(1, 1)] = {
      teamA: "C1",
      teamB: "D1",
      scoreA: 0,
      scoreB: 2,
    };
    const seeded = seedLosersBracket(b);
    expect(seeded.matches[loserMatchKey(1, 0)]).toMatchObject({
      teamA: "A2",
      teamB: "C1",
    });
    expect(thirdPlaceName(seeded)).toBe("");
  });

  it("advances winners when scores are set", () => {
    const b = emptyBracket(8, "Test");
    b.matches[matchKey(0, 0)] = {
      teamA: "Rookie",
      teamB: "Gangpyo",
      scoreA: 3,
      scoreB: 0,
    };
    b.matches[matchKey(0, 1)] = {
      teamA: "Akorthus",
      teamB: "Waterdrip",
      scoreA: 3,
      scoreB: 0,
    };
    b.matches[matchKey(1, 0)] = {
      teamA: "Rookie",
      teamB: "Akorthus",
      scoreA: 0,
      scoreB: 3,
    };
    b.matches[matchKey(1, 1)] = {
      teamA: "Weasked",
      teamB: "Nadal",
      scoreA: 0,
      scoreB: 3,
    };
    const seeded = seedBracket(b);
    expect(seeded.matches[matchKey(1, 0)]).toMatchObject({
      teamA: "Rookie",
      teamB: "Akorthus",
    });
    expect(seeded.matches[matchKey(2, 0)]).toMatchObject({
      teamA: "Akorthus",
      teamB: "Nadal",
    });
  });

  it("does not advance a Bo3 after 1-0", () => {
    const b = emptyBracket(8, "Test");
    b.matches[matchKey(0, 0)] = {
      teamA: "Rookie",
      teamB: "Water",
      scoreA: 1,
      scoreB: 0,
    };
    b.matches[matchKey(0, 1)] = {
      teamA: "1234",
      teamB: "5432",
      scoreA: 1,
      scoreB: 0,
    };
    b.matches[matchKey(1, 0)] = {
      teamA: "Rookie",
      teamB: "1234",
      scoreA: 1,
      scoreB: 0,
    };
    const seeded = seedBracket(b);
    expect(seeded.matches[matchKey(2, 0)]?.teamA).toBe("");
    expect(seeded.matches[matchKey(2, 0)]?.teamB).toBe("");
  });

  it("keeps a dragged team if the series is not over", () => {
    const b = emptyBracket(8, "Test");
    b.matches[matchKey(1, 0)] = {
      teamA: "Rookie",
      teamB: "1234",
      scoreA: 1,
      scoreB: 0,
    };
    b.matches[matchKey(2, 0)] = {
      teamA: "Rookie",
      teamB: "",
      scoreA: null,
      scoreB: null,
    };
    b.matches[loserMatchKey(1, 0)] = {
      teamA: "Akorthus",
      teamB: "Nadal",
      scoreA: 0,
      scoreB: 0,
    };
    b.matches[loserMatchKey(2, 0)] = {
      teamA: "Akorthus",
      teamB: "",
      scoreA: null,
      scoreB: null,
    };
    const seeded = seedBracket(b);
    expect(seeded.matches[matchKey(2, 0)]?.teamA).toBe("Rookie");
    expect(seeded.matches[loserMatchKey(2, 0)]?.teamA).toBe("Akorthus");
  });
});

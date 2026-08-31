import { describe, expect, it } from "vitest";
import {
  championName,
  emptyBracket,
  matchKey,
  matchWinner,
  normalizeBracket,
  roundCount,
} from "@/lib/bracket";

describe("bracket", () => {
  it("builds an 8-team tree", () => {
    const b = emptyBracket(8);
    expect(roundCount(8)).toBe(3);
    expect(Object.keys(b.matches)).toHaveLength(7);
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
});

import { describe, expect, it } from "vitest";
import { tallyNotesBodySchema } from "../src/lib/tally-admin-notes";

describe("tallyNotesBodySchema", () => {
  it("allows empty (clear the pad)", () => {
    expect(tallyNotesBodySchema.parse({ body: "" })).toEqual({ body: "" });
  });

  it("accepts a normal note", () => {
    expect(tallyNotesBodySchema.parse({ body: "DPS 29–31 still in HA12" }).body).toBe(
      "DPS 29–31 still in HA12",
    );
  });

  it("rejects over 8000 chars", () => {
    expect(tallyNotesBodySchema.safeParse({ body: "x".repeat(8001) }).success).toBe(
      false,
    );
    expect(tallyNotesBodySchema.safeParse({ body: "x".repeat(8000) }).success).toBe(
      true,
    );
  });
});

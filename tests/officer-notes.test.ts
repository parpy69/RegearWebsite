import { describe, expect, it } from "vitest";
import { officerNoteBodySchema, officerNotesForDisplay } from "../src/lib/officer-notes";

const base = {
  reviewNote: null as string | null,
  reviewNoteById: null as string | null,
  reviewNoteBy: null as { id: string; albionName: string } | null,
  reviewedAt: null as Date | null,
  updatedAt: new Date("2026-09-02T19:14:00Z"),
  officerNotes: [] as Array<{
    id: string;
    authorId: string | null;
    authorNameSnap: string;
    body: string;
    createdAt: Date;
  }>,
};

describe("officerNoteBodySchema", () => {
  it("rejects empty and oversized notes", () => {
    expect(officerNoteBodySchema.safeParse({ body: "" }).success).toBe(false);
    expect(officerNoteBodySchema.safeParse({ body: "   " }).success).toBe(false);
    expect(officerNoteBodySchema.safeParse({ body: "ok" }).success).toBe(true);
    expect(
      officerNoteBodySchema.safeParse({ body: "x".repeat(2001) }).success,
    ).toBe(false);
  });
});

describe("officerNotesForDisplay", () => {
  it("returns per-officer rows in order", () => {
    const notes = officerNotesForDisplay({
      ...base,
      officerNotes: [
        {
          id: "n1",
          authorId: "skye",
          authorNameSnap: "EmpressSkye",
          body: "kindly choose the correct date",
          createdAt: new Date("2026-09-02T20:00:00Z"),
        },
        {
          id: "n2",
          authorId: "emp",
          authorNameSnap: "Empress",
          body: "Final warning for late posting.",
          createdAt: new Date("2026-09-02T21:00:00Z"),
        },
      ],
    });
    expect(notes.map((n) => n.authorNameSnap)).toEqual(["EmpressSkye", "Empress"]);
    expect(notes.every((n) => !n.legacy)).toBe(true);
  });

  it("surfaces the legacy shared reviewNote when the table is empty", () => {
    const notes = officerNotesForDisplay({
      ...base,
      reviewNote: "FF vs CCTV follow-up",
      reviewNoteById: "skye",
      reviewNoteBy: { id: "skye", albionName: "EmpressSkye" },
      reviewedAt: new Date("2026-09-02T20:00:00Z"),
    });
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatchObject({
      id: "legacy",
      authorId: "skye",
      authorNameSnap: "EmpressSkye",
      body: "FF vs CCTV follow-up",
      legacy: true,
    });
  });

  it("does not duplicate a migrated legacy note that is already in the table", () => {
    const notes = officerNotesForDisplay({
      ...base,
      reviewNote: "same",
      reviewNoteBy: { id: "skye", albionName: "EmpressSkye" },
      officerNotes: [
        {
          id: "n1",
          authorId: "skye",
          authorNameSnap: "EmpressSkye",
          body: "same",
          createdAt: new Date("2026-09-02T20:00:00Z"),
        },
      ],
    });
    expect(notes).toHaveLength(1);
    expect(notes[0].id).toBe("n1");
    expect(notes[0].legacy).toBeUndefined();
  });
});

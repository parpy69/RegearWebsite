import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { hasAtLeastRole, type Role } from "@/lib/permissions";

const MAX_NOTE = 2000;

export class OfficerNoteError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "OfficerNoteError";
    this.status = status;
  }
}

export const officerNoteBodySchema = z.object({
  body: z.string().trim().min(1, "Note cannot be empty").max(MAX_NOTE),
});

export type OfficerNoteView = {
  id: string;
  authorId: string | null;
  authorNameSnap: string;
  body: string;
  createdAt: Date;
  legacy?: boolean;
};

export type OfficerNoteClient = {
  id: string;
  authorId: string | null;
  authorNameSnap: string;
  body: string;
  createdAt: string;
  legacy?: boolean;
};

export function toClientOfficerNotes(notes: OfficerNoteView[]): OfficerNoteClient[] {
  return notes.map((n) => ({
    id: n.id,
    authorId: n.authorId,
    authorNameSnap: n.authorNameSnap,
    body: n.body,
    createdAt: n.createdAt.toISOString(),
    legacy: n.legacy,
  }));
}

export function officerNotesForDisplay(submission: {
  reviewNote: string | null;
  reviewNoteById: string | null;
  reviewNoteBy: { id: string; albionName: string } | null;
  reviewedAt: Date | string | null;
  updatedAt: Date | string;
  officerNotes: Array<{
    id: string;
    authorId: string | null;
    authorNameSnap: string;
    body: string;
    createdAt: Date | string;
  }>;
}): OfficerNoteView[] {
  const asDate = (v: Date | string): Date => (v instanceof Date ? v : new Date(v));
  const rows: OfficerNoteView[] = submission.officerNotes.map((n) => ({
    id: n.id,
    authorId: n.authorId,
    authorNameSnap: n.authorNameSnap,
    body: n.body,
    createdAt: asDate(n.createdAt),
  }));
  if (submission.reviewNote) {
    const dup = rows.some((n) => n.body === submission.reviewNote);
    if (!dup) {
      rows.unshift({
        id: "legacy",
        authorId: submission.reviewNoteById ?? submission.reviewNoteBy?.id ?? null,
        authorNameSnap: submission.reviewNoteBy?.albionName ?? "Officer",
        body: submission.reviewNote,
        createdAt: asDate(submission.reviewedAt ?? submission.updatedAt),
        legacy: true,
      });
    }
  }
  return rows;
}

function assertOfficer(role: Role): void {
  if (!hasAtLeastRole(role, "OFFICER")) {
    throw new OfficerNoteError(403, "Only officers can add notes.");
  }
}

async function migrateLegacyNote(submissionId: string): Promise<void> {
  const existing = await prisma.regearSubmission.findUnique({
    where: { id: submissionId },
    select: {
      reviewNote: true,
      reviewNoteById: true,
      reviewedAt: true,
      updatedAt: true,
      reviewNoteBy: { select: { albionName: true } },
      _count: { select: { officerNotes: true } },
    },
  });
  if (!existing?.reviewNote) return;
  if (existing._count.officerNotes > 0) return;

  await prisma.$transaction([
    prisma.submissionOfficerNote.create({
      data: {
        submissionId,
        authorId: existing.reviewNoteById,
        authorNameSnap: existing.reviewNoteBy?.albionName ?? "Officer",
        body: existing.reviewNote,
        createdAt: existing.reviewedAt ?? existing.updatedAt,
      },
    }),
    prisma.regearSubmission.update({
      where: { id: submissionId },
      data: { reviewNote: null, reviewNoteById: null },
    }),
  ]);
}

export async function addOfficerNote(args: {
  submissionId: string;
  actor: { id: string; role: Role; albionName: string };
  body: string;
}): Promise<void> {
  assertOfficer(args.actor.role);
  const body = args.body.trim();
  if (!body) throw new OfficerNoteError(400, "Note cannot be empty.");

  const submission = await prisma.regearSubmission.findUnique({
    where: { id: args.submissionId },
    select: { id: true },
  });
  if (!submission) throw new OfficerNoteError(404, "Submission not found.");

  await migrateLegacyNote(args.submissionId);
  await prisma.submissionOfficerNote.create({
    data: {
      submissionId: args.submissionId,
      authorId: args.actor.id,
      authorNameSnap: args.actor.albionName,
      body,
    },
  });
}

async function loadOwnNote(args: {
  noteId: string;
  submissionId: string;
  actorId: string;
}): Promise<{ id: string }> {
  if (args.noteId === "legacy") {
    await migrateLegacyNote(args.submissionId);
    const migrated = await prisma.submissionOfficerNote.findFirst({
      where: { submissionId: args.submissionId },
      orderBy: { createdAt: "asc" },
    });
    if (!migrated) throw new OfficerNoteError(404, "Note not found.");
    if (migrated.authorId !== args.actorId) {
      throw new OfficerNoteError(403, "You can only change your own note.");
    }
    return { id: migrated.id };
  }

  const note = await prisma.submissionOfficerNote.findUnique({
    where: { id: args.noteId },
    select: { authorId: true, submissionId: true },
  });
  if (!note || note.submissionId !== args.submissionId) {
    throw new OfficerNoteError(404, "Note not found.");
  }
  if (note.authorId !== args.actorId) {
    throw new OfficerNoteError(403, "You can only change your own note.");
  }
  return { id: args.noteId };
}

export async function updateOwnOfficerNote(args: {
  noteId: string;
  submissionId: string;
  actor: { id: string; role: Role };
  body: string;
}): Promise<void> {
  assertOfficer(args.actor.role);
  const body = args.body.trim();
  if (!body) throw new OfficerNoteError(400, "Note cannot be empty.");

  const note = await loadOwnNote({
    noteId: args.noteId,
    submissionId: args.submissionId,
    actorId: args.actor.id,
  });
  await prisma.submissionOfficerNote.update({
    where: { id: note.id },
    data: { body },
  });
}

export async function deleteOwnOfficerNote(args: {
  noteId: string;
  submissionId: string;
  actor: { id: string; role: Role };
}): Promise<void> {
  assertOfficer(args.actor.role);
  const note = await loadOwnNote({
    noteId: args.noteId,
    submissionId: args.submissionId,
    actorId: args.actor.id,
  });
  await prisma.submissionOfficerNote.delete({ where: { id: note.id } });
}

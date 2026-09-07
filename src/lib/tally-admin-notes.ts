import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { hasAtLeastRole, type Role } from "@/lib/permissions";

export const MAX_TALLY_NOTES_LENGTH = 8000;

export class TallyNotesError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "TallyNotesError";
    this.status = status;
  }
}

export const tallyNotesBodySchema = z.object({
  body: z.string().max(MAX_TALLY_NOTES_LENGTH, "Note is too long"),
});

export async function getOwnTallyNotes(userId: string): Promise<string> {
  const row = await prisma.user.findUnique({
    where: { id: userId },
    select: { tallyNotes: true },
  });
  return row?.tallyNotes ?? "";
}

export async function saveOwnTallyNotes(args: {
  userId: string;
  role: Role;
  body: string;
}): Promise<string> {
  if (!hasAtLeastRole(args.role, "OFFICER")) {
    throw new TallyNotesError(403, "Only officers can use tally notes.");
  }
  const body = args.body.slice(0, MAX_TALLY_NOTES_LENGTH);
  await prisma.user.update({
    where: { id: args.userId },
    data: { tallyNotes: body.length > 0 ? body : null },
  });
  return body;
}

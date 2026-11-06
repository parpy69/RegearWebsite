import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  MAX_PARTIES,
  cloneParties,
  newParty,
  normalizeParties,
  slotIds,
  type CompParty,
  type CtaEventSummary,
  type CtaEventView,
} from "@/lib/cta-comp";

export class CtaError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
    this.name = "CtaError";
  }
}

function toJson(parties: CompParty[]): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(parties)) as Prisma.InputJsonValue;
}

function isUniqueViolation(err: unknown): boolean {
  return (
    err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002"
  );
}

export async function listCtaEvents(): Promise<CtaEventSummary[]> {
  const rows = await prisma.ctaEvent.findMany({
    orderBy: { createdAt: "desc" },
    take: 50,
    select: {
      id: true,
      title: true,
      startsAt: true,
      signupsOpen: true,
      parties: true,
      createdAt: true,
      _count: { select: { signups: true } },
    },
  });
  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    startsAt: row.startsAt,
    signupsOpen: row.signupsOpen,
    slotCount: slotIds(normalizeParties(row.parties)).size,
    signupCount: row._count.signups,
    createdAt: row.createdAt.toISOString(),
  }));
}

export async function getCtaEventView(id: string): Promise<CtaEventView | null> {
  const row = await prisma.ctaEvent.findUnique({
    where: { id },
    include: {
      signups: {
        select: {
          slotId: true,
          userId: true,
          user: { select: { albionName: true } },
        },
      },
    },
  });
  if (!row) return null;
  const parties = normalizeParties(row.parties);
  const live = slotIds(parties);
  return {
    id: row.id,
    title: row.title,
    startsAt: row.startsAt,
    notes: row.notes,
    signupsOpen: row.signupsOpen,
    parties,
    signups: row.signups
      .filter((s) => live.has(s.slotId))
      .map((s) => ({
        slotId: s.slotId,
        userId: s.userId,
        albionName: s.user.albionName,
      })),
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function requireView(id: string): Promise<CtaEventView> {
  const view = await getCtaEventView(id);
  if (!view) throw new CtaError(404, "CTA not found.");
  return view;
}

export async function createCtaEvent(
  input: {
    title: string;
    startsAt: string;
    parties?: CompParty[];
    partyCount?: number;
  },
  createdById: string,
): Promise<string> {
  const blankCount = Math.min(Math.max(input.partyCount ?? 1, 1), MAX_PARTIES);
  const parties = input.parties?.length
    ? cloneParties(input.parties)
    : Array.from({ length: blankCount }, (_, i) => newParty(i));
  const row = await prisma.ctaEvent.create({
    data: {
      title: input.title,
      startsAt: input.startsAt,
      parties: toJson(parties),
      createdById,
    },
    select: { id: true },
  });
  return row.id;
}

export async function duplicateCtaEvent(
  id: string,
  createdById: string,
): Promise<string> {
  const src = await requireView(id);
  const row = await prisma.ctaEvent.create({
    data: {
      title: `${src.title} (copy)`.slice(0, 80),
      startsAt: src.startsAt,
      notes: src.notes,
      parties: toJson(cloneParties(src.parties)),
      createdById,
    },
    select: { id: true },
  });
  return row.id;
}

export async function updateCtaEvent(
  id: string,
  patch: {
    title?: string;
    startsAt?: string;
    notes?: string;
    signupsOpen?: boolean;
    parties?: unknown;
  },
): Promise<void> {
  await requireView(id);
  const parties =
    patch.parties === undefined ? undefined : normalizeParties(patch.parties);
  const data: Prisma.CtaEventUpdateInput = {
    title: patch.title,
    startsAt: patch.startsAt,
    notes: patch.notes,
    signupsOpen: patch.signupsOpen,
    parties: parties ? toJson(parties) : undefined,
  };
  if (!parties) {
    await prisma.ctaEvent.update({ where: { id }, data });
    return;
  }
  // Spots that were deleted from the comp take their sign-ups with them.
  await prisma.$transaction([
    prisma.ctaEvent.update({ where: { id }, data }),
    prisma.ctaSignup.deleteMany({
      where: { eventId: id, slotId: { notIn: [...slotIds(parties)] } },
    }),
  ]);
}

export async function deleteCtaEvent(id: string): Promise<void> {
  await requireView(id);
  await prisma.ctaEvent.delete({ where: { id } });
}

/** Claim an empty spot. One per person — leave your current spot first. */
export async function signUpForSlot(
  eventId: string,
  userId: string,
  slotId: string,
  opts: { ignoreClosed?: boolean } = {},
): Promise<void> {
  const view = await requireView(eventId);
  if (!view.signupsOpen && !opts.ignoreClosed) {
    throw new CtaError(403, "Sign-ups are closed for this CTA.");
  }
  if (!slotIds(view.parties).has(slotId)) {
    throw new CtaError(404, "That spot no longer exists.");
  }
  const holder = view.signups.find((s) => s.slotId === slotId);
  if (holder?.userId === userId) return;
  if (holder) throw new CtaError(409, `${holder.albionName} already has that spot.`);
  if (view.signups.some((s) => s.userId === userId)) {
    throw new CtaError(409, "Leave your current spot first.");
  }
  try {
    await prisma.ctaSignup.create({ data: { eventId, userId, slotId } });
  } catch (err) {
    if (isUniqueViolation(err)) {
      throw new CtaError(409, "Someone just took that spot.");
    }
    throw err;
  }
}

export async function leaveCta(eventId: string, userId: string): Promise<void> {
  await prisma.ctaSignup.deleteMany({ where: { eventId, userId } });
}

/**
 * Staff move. Empty target → move; occupied target → swap the two players.
 * Works across parties since slot ids are unique per event.
 */
export async function moveSignup(
  eventId: string,
  userId: string,
  toSlotId: string,
): Promise<void> {
  const view = await requireView(eventId);
  if (!slotIds(view.parties).has(toSlotId)) {
    throw new CtaError(404, "That spot no longer exists.");
  }
  const mover = view.signups.find((s) => s.userId === userId);
  if (!mover) throw new CtaError(404, "That player isn't signed up anymore.");
  if (mover.slotId === toSlotId) return;
  const target = view.signups.find((s) => s.slotId === toSlotId);
  const where = (uid: string) => ({ eventId_userId: { eventId, userId: uid } });
  try {
    if (!target) {
      await prisma.ctaSignup.update({
        where: where(userId),
        data: { slotId: toSlotId },
      });
      return;
    }
    // Park the mover first so the (eventId, slotId) unique never collides.
    await prisma.$transaction([
      prisma.ctaSignup.update({
        where: where(userId),
        data: { slotId: `swap-${userId}` },
      }),
      prisma.ctaSignup.update({
        where: where(target.userId),
        data: { slotId: mover.slotId },
      }),
      prisma.ctaSignup.update({
        where: where(userId),
        data: { slotId: toSlotId },
      }),
    ]);
  } catch (err) {
    if (isUniqueViolation(err)) {
      throw new CtaError(409, "The sheet changed — refresh and try again.");
    }
    throw err;
  }
}

import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type { Role } from "@/lib/permissions";
import {
  MAX_PARTIES,
  redactCtaView,
  cloneParties,
  newParty,
  normalizeParties,
  applySlotOp,
  ctaSpotLabel,
  parseCtaRole,
  resolveCtaStart,
  slotIds,
  type SlotOp,
  type CompParty,
  type CtaRole,
  type CtaEventSummary,
  type CtaEventView,
  type CtaLogAction,
  type CtaLogEntry,
} from "@/lib/cta-comp";

type Actor = { id: string; albionName: string };

/** Best-effort: a failed log write never undoes the sign-up change. */
async function writeLog(
  eventId: string,
  rows: {
    action: CtaLogAction;
    userId: string;
    name: string;
    actorName?: string | null;
    fromSpot?: string | null;
    toSpot?: string | null;
  }[],
): Promise<void> {
  try {
    await prisma.ctaLog.createMany({
      data: rows.map((r) => ({ eventId, ...r })),
    });
  } catch (err) {
    console.error("[cta] log write failed", err);
  }
}

export async function listCtaLog(eventId: string): Promise<CtaLogEntry[]> {
  const rows = await prisma.ctaLog.findMany({
    where: { eventId },
    orderBy: { createdAt: "desc" },
    take: 300,
  });
  return rows.map((r) => ({
    id: r.id,
    action: r.action as CtaLogAction,
    userId: r.userId,
    name: r.name,
    actorName: r.actorName,
    fromSpot: r.fromSpot,
    toSpot: r.toSpot,
    createdAt: r.createdAt.toISOString(),
  }));
}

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

export const CTA_LIST_PAGE = 50;

/** Newest first. `before` = createdAt cursor for "Load more". */
export async function listCtaEvents(
  opts: { before?: Date; take?: number } = {},
): Promise<{ events: CtaEventSummary[]; hasMore: boolean }> {
  const take = opts.take ?? CTA_LIST_PAGE;
  const rows = await prisma.ctaEvent.findMany({
    where: opts.before ? { createdAt: { lt: opts.before } } : undefined,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: take + 1,
    select: {
      id: true,
      title: true,
      startsAt: true,
      startTime: true,
      endedAt: true,
      signupsOpen: true,
      parties: true,
      createdAt: true,
      signups: { select: { slotId: true } },
    },
  });
  const events = rows.slice(0, take).map((row) => {
    const live = slotIds(normalizeParties(row.parties));
    return {
      id: row.id,
      title: row.title,
      startsAt: row.startsAt,
      signupsOpen: row.signupsOpen,
      slotCount: live.size,
      signupCount: row.signups.length,
      placedCount: row.signups.filter((s) => s.slotId && live.has(s.slotId))
        .length,
      startTime: row.startTime?.toISOString() ?? null,
      endedAt: row.endedAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
    };
  });
  return { events, hasMore: rows.length > take };
}

export async function getCtaEventView(
  id: string,
): Promise<CtaEventView | null> {
  const row = await prisma.ctaEvent.findUnique({
    where: { id },
    include: {
      signups: {
        select: {
          slotId: true,
          userId: true,
          role: true,
          note: true,
          late: true,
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
    // A spot deleted from the comp drops its player back onto the list.
    signups: row.signups.map((s) => ({
      slotId: s.slotId && live.has(s.slotId) ? s.slotId : null,
      userId: s.userId,
      albionName: s.user.albionName,
      role: parseCtaRole(s.role),
      note: s.note ?? "",
      late: s.late,
    })),
    startTime: row.startTime?.toISOString() ?? null,
    endedAt: row.endedAt?.toISOString() ?? null,
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** For the browser tab title. */
export async function getCtaEventTitle(id: string): Promise<string | null> {
  const row = await prisma.ctaEvent.findUnique({
    where: { id },
    select: { title: true },
  });
  return row?.title ?? null;
}

/** What `viewer` may see: other people's sign-up notes are staff-only. */
export async function getCtaEventViewFor(
  id: string,
  viewer: { id: string; role: Role },
): Promise<CtaEventView | null> {
  const view = await getCtaEventView(id);
  return view ? redactCtaView(view, viewer) : null;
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
      startTime: resolveCtaStart(input.startsAt, new Date()),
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
      // "Sat 18:00 UTC" on a copy means the next Saturday, not the original's.
      startTime: resolveCtaStart(src.startsAt, new Date()),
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
    /** true = end now (also closes sign-ups), false = back to upcoming / live. */
    ended?: boolean;
    parties?: unknown;
    /** updatedAt the editor started from; a mismatch means someone else saved. */
    baseUpdatedAt?: string;
  },
): Promise<void> {
  const current = await requireView(id);
  const ending = patch.ended === true && !current.endedAt;
  const parties =
    patch.parties === undefined ? undefined : normalizeParties(patch.parties);
  const startChanged =
    patch.startsAt !== undefined && patch.startsAt !== current.startsAt;
  const data: Prisma.CtaEventUpdateManyMutationInput = {
    title: patch.title,
    startsAt: patch.startsAt,
    startTime: startChanged
      ? resolveCtaStart(patch.startsAt ?? "", new Date())
      : undefined,
    notes: patch.notes,
    signupsOpen: ending ? false : patch.signupsOpen,
    endedAt: ending ? new Date() : patch.ended === false ? null : undefined,
    parties: parties ? toJson(parties) : undefined,
  };
  if (!parties) {
    await prisma.ctaEvent.update({ where: { id }, data });
    return;
  }
  await prisma.$transaction(async (tx) => {
    const res = await tx.ctaEvent.updateMany({
      where: {
        id,
        ...(patch.baseUpdatedAt
          ? { updatedAt: new Date(patch.baseUpdatedAt) }
          : {}),
      },
      data,
    });
    if (res.count === 0) {
      throw new CtaError(
        409,
        "Someone else changed this comp while you were editing.",
      );
    }
    // People in spots that were deleted go back onto the sign-up list.
    await tx.ctaSignup.updateMany({
      where: { eventId: id, slotId: { notIn: [...slotIds(parties)] } },
      data: { slotId: null },
    });
  });
}

/**
 * Apply one spot edit to the current comp. Optimistic concurrency on
 * updatedAt: if someone else saved in between, re-read and re-apply.
 */
export async function applyCtaSlotOp(
  id: string,
  slotId: string,
  op: SlotOp,
): Promise<void> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const row = await prisma.ctaEvent.findUnique({
      where: { id },
      select: { parties: true, updatedAt: true },
    });
    if (!row) throw new CtaError(404, "CTA not found.");
    const next = applySlotOp(normalizeParties(row.parties), slotId, op);
    if (!next) throw new CtaError(404, "That spot no longer exists.");
    const res = await prisma.ctaEvent.updateMany({
      where: { id, updatedAt: row.updatedAt },
      data: { parties: toJson(next) },
    });
    if (res.count === 1) return;
  }
  throw new CtaError(409, "Too many edits at once. Try again.");
}

export async function deleteCtaEvent(id: string): Promise<void> {
  await requireView(id);
  await prisma.ctaEvent.delete({ where: { id } });
}

/**
 * Join the sign-up list, or update your role / note if already on it
 * (undefined fields are left alone). Staff place people into spots afterwards.
 */
export async function signUpForCta(
  eventId: string,
  userId: string,
  fields: { role?: CtaRole | null; note?: string; late?: boolean },
  opts: { ignoreClosed?: boolean } = {},
): Promise<void> {
  const view = await requireView(eventId);
  if (view.endedAt && !opts.ignoreClosed) {
    throw new CtaError(403, "This CTA has ended.");
  }
  const note = fields.note === undefined ? undefined : fields.note || null;
  if (view.signups.some((s) => s.userId === userId)) {
    await prisma.ctaSignup.updateMany({
      where: { eventId, userId },
      data: { role: fields.role, note, late: fields.late },
    });
    return;
  }
  if (!view.signupsOpen && !opts.ignoreClosed) {
    throw new CtaError(403, "Sign-ups are closed for this CTA.");
  }
  try {
    const row = await prisma.ctaSignup.create({
      data: {
        eventId,
        userId,
        slotId: null,
        role: fields.role ?? null,
        note: note ?? null,
        late: fields.late ?? false,
      },
      select: { user: { select: { albionName: true } } },
    });
    await writeLog(eventId, [
      { action: "JOIN", userId, name: row.user.albionName },
    ]);
  } catch (err) {
    if (!isUniqueViolation(err)) throw err;
  }
}

/** `actor` set and not the player = an admin removed them. */
export async function leaveCta(
  eventId: string,
  userId: string,
  actor?: Actor,
  opts: { allowEnded?: boolean } = {},
): Promise<void> {
  const view = await getCtaEventView(eventId);
  if (view?.endedAt && !opts.allowEnded) {
    throw new CtaError(403, "This CTA has ended.");
  }
  const res = await prisma.ctaSignup.deleteMany({ where: { eventId, userId } });
  const was = view?.signups.find((s) => s.userId === userId);
  if (!view || !was || res.count === 0) return;
  const removed = actor && actor.id !== userId;
  await writeLog(eventId, [
    {
      action: removed ? "REMOVED" : "LEAVE",
      userId,
      name: was.albionName,
      actorName: removed ? actor.albionName : null,
      fromSpot: was.slotId ? ctaSpotLabel(view.parties, was.slotId) : null,
    },
  ]);
}

/**
 * Staff placement. `toSlotId` null → back to the sign-up list. Occupied
 * target → swap, so the occupant takes the mover's old place (spot or list).
 */
export async function moveSignup(
  eventId: string,
  userId: string,
  toSlotId: string | null,
  actor?: Actor,
): Promise<void> {
  const view = await requireView(eventId);
  if (toSlotId !== null && !slotIds(view.parties).has(toSlotId)) {
    throw new CtaError(404, "That spot no longer exists.");
  }
  const mover = view.signups.find((s) => s.userId === userId);
  if (!mover) throw new CtaError(404, "That player isn't signed up anymore.");
  if (mover.slotId === toSlotId) return;
  const target =
    toSlotId === null
      ? undefined
      : view.signups.find((s) => s.slotId === toSlotId);
  const where = (uid: string) => ({ eventId_userId: { eventId, userId: uid } });
  const label = (slotId: string | null) =>
    slotId ? ctaSpotLabel(view.parties, slotId) : null;
  const logMoves = () =>
    writeLog(eventId, [
      {
        action: "MOVED",
        userId,
        name: mover.albionName,
        actorName: actor?.albionName ?? null,
        fromSpot: label(mover.slotId),
        toSpot: label(toSlotId),
      },
      ...(target
        ? [
            {
              action: "MOVED" as const,
              userId: target.userId,
              name: target.albionName,
              actorName: actor?.albionName ?? null,
              fromSpot: label(target.slotId),
              toSpot: label(mover.slotId),
            },
          ]
        : []),
    ]);
  try {
    if (!target) {
      await prisma.ctaSignup.update({
        where: where(userId),
        data: { slotId: toSlotId },
      });
      await logMoves();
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
    await logMoves();
  } catch (err) {
    if (isUniqueViolation(err)) {
      throw new CtaError(409, "The sheet changed — refresh and try again.");
    }
    throw err;
  }
}

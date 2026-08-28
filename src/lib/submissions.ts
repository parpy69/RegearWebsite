/**
 * Submission business logic.
 *
 * All server-side rules for creating and updating regear submissions live
 * here. API routes and tests both consume this module — the goal is that
 * validation and permission checks are impossible to bypass from the
 * outside.
 */

import type { Prisma, RegearSubmission, SubmissionStatus } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { env } from "@/lib/env";
import { parseDateOnly, todayInTimezone } from "@/lib/date";
import { isKnownCategorySlug } from "@/lib/category-seeds";
import { getCategoryBySlug } from "@/lib/categories";
import { getOrCreateThread, findThread } from "@/lib/threads";
import { getItemsByIds } from "@/lib/items";
import { canModifySubmission, type Role } from "@/lib/permissions";

// -----------------------------------------------------------------------------
// Validation schemas — reused by API + tests
// -----------------------------------------------------------------------------

export const MAX_ITEMS_PER_SUBMISSION = 30;
export const MAX_QUANTITY_PER_ITEM = 999;
export const MAX_NOTES_LENGTH = 2000;
export const MAX_LOCATION_LENGTH = 120;
export const MAX_TIME_LENGTH = 40;
// Albion gear runs T3–T8. We allow T3 so rookies who die in low tier can still
// log it; the picker defaults to T8 so ZVZ submissions stay one click.
export const MIN_ITEM_TIER = 3;
export const MAX_ITEM_TIER = 8;
export const DEFAULT_ITEM_TIER = 8;

export const submissionItemSchema = z.object({
  itemId: z.string().min(1, "itemId is required"),
  tier: z.coerce
    .number()
    .int()
    .min(MIN_ITEM_TIER, `tier must be at least T${MIN_ITEM_TIER}`)
    .max(MAX_ITEM_TIER, `tier must be at most T${MAX_ITEM_TIER}`),
  quantity: z.coerce
    .number()
    .int()
    .min(1, "quantity must be at least 1")
    .max(MAX_QUANTITY_PER_ITEM, `quantity must be at most ${MAX_QUANTITY_PER_ITEM}`),
});

export const submissionItemsSchema = z
  .array(submissionItemSchema)
  .min(1, "A submission must contain at least one item")
  .max(
    MAX_ITEMS_PER_SUBMISSION,
    `Too many items (max ${MAX_ITEMS_PER_SUBMISSION})`,
  )
  .transform((items) => {
    // Collapse duplicate (item, tier) entries by summing quantities. The DB
    // unique constraint is on (submissionId, itemId, tier), so different tiers
    // of the same base item stay as separate rows.
    const byKey = new Map<string, { itemId: string; tier: number; quantity: number }>();
    for (const it of items) {
      const key = `${it.itemId}#${it.tier}`;
      const cur = byKey.get(key);
      if (cur) cur.quantity = Math.min(cur.quantity + it.quantity, MAX_QUANTITY_PER_ITEM);
      else byKey.set(key, { itemId: it.itemId, tier: it.tier, quantity: it.quantity });
    }
    return [...byKey.values()];
  });

export const submissionMetadataSchema = z.object({
  categorySlug: z
    .string()
    .min(1)
    .refine(isKnownCategorySlug, "Unknown category"),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "date must be YYYY-MM-DD")
    .refine((v) => parseDateOnly(v) !== null, "date must be a valid calendar date"),
  items: submissionItemsSchema,
  notes: z.string().max(MAX_NOTES_LENGTH).optional().nullable(),
  location: z.string().max(MAX_LOCATION_LENGTH).optional().nullable(),
  deathTime: z.string().max(MAX_TIME_LENGTH).optional().nullable(),
});

export type SubmissionMetadataInput = z.infer<typeof submissionMetadataSchema>;

// Update accepts a subset — thread stays fixed, items optional, notes/location
// individually replaceable.
export const submissionUpdateSchema = z.object({
  items: submissionItemsSchema.optional(),
  notes: z.string().max(MAX_NOTES_LENGTH).optional().nullable(),
  location: z.string().max(MAX_LOCATION_LENGTH).optional().nullable(),
  deathTime: z.string().max(MAX_TIME_LENGTH).optional().nullable(),
});
export type SubmissionUpdateInput = z.infer<typeof submissionUpdateSchema>;

// -----------------------------------------------------------------------------
// Business rule helpers
// -----------------------------------------------------------------------------

export class SubmissionError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "SubmissionError";
    this.status = status;
  }
}

/** Reject dates in the future (guild timezone). */
function assertNotFuture(date: Date): void {
  const today = todayInTimezone(env.GUILD_TIMEZONE);
  if (date.getTime() > today.getTime()) {
    throw new SubmissionError(400, "Cannot submit a regear for a future date.");
  }
}

/** Verify that every referenced item exists. */
async function assertItemsExist(
  items: { itemId: string; tier: number; quantity: number }[],
): Promise<void> {
  const ids = Array.from(new Set(items.map((i) => i.itemId)));
  const found = await getItemsByIds(ids);
  const missing = ids.filter((id) => !found.has(id));
  if (missing.length > 0) {
    throw new SubmissionError(400, `Unknown item id(s): ${missing.join(", ")}`);
  }
}

// -----------------------------------------------------------------------------
// Create
// -----------------------------------------------------------------------------

export interface CreateSubmissionArgs {
  submitterId: string;
  meta: SubmissionMetadataInput;
  screenshotUrl: string;
  ocBreakVideoUrl?: string | null;
}

export async function createSubmission(
  args: CreateSubmissionArgs,
): Promise<RegearSubmission> {
  const { meta, submitterId, screenshotUrl, ocBreakVideoUrl } = args;
  const date = parseDateOnly(meta.date);
  if (!date) throw new SubmissionError(400, "Invalid date.");

  assertNotFuture(date);
  await assertItemsExist(meta.items);

  const category = await getCategoryBySlug(meta.categorySlug);
  if (!category) throw new SubmissionError(400, "Unknown category.");

  // Idempotent thread lookup — creates today's thread if it doesn't exist.
  const threadResult = await getOrCreateThread(meta.categorySlug, date);
  if (!threadResult) throw new SubmissionError(400, "Failed to resolve thread.");

  return prisma.$transaction(async (tx) => {
    const created = await tx.regearSubmission.create({
      data: {
        submitterId,
        regearThreadId: threadResult.thread.id,
        screenshotUrl,
        ocBreakVideoUrl: ocBreakVideoUrl ?? null,
        notes: meta.notes ?? null,
        location: meta.location ?? null,
        deathTime: meta.deathTime ?? null,
        status: "PENDING",
        items: {
          createMany: {
            data: meta.items.map((it) => ({
              itemId: it.itemId,
              tier: it.tier,
              quantity: it.quantity,
            })),
          },
        },
      },
    });
    return created;
  });
}

// -----------------------------------------------------------------------------
// Read
// -----------------------------------------------------------------------------

export const submissionInclude = {
  submitter: {
    select: { id: true, name: true, albionName: true, role: true, avatarUrl: true },
  },
  regearThread: {
    include: { category: true },
  },
  items: {
    include: {
      item: {
        select: {
          id: true,
          name: true,
          tier: true,
          enchantment: true,
          itemType: true,
          slot: true,
        },
      },
    },
    orderBy: { item: { name: "asc" } },
  },
} satisfies Prisma.RegearSubmissionInclude;

export type SubmissionWithRelations = Prisma.RegearSubmissionGetPayload<{
  include: typeof submissionInclude;
}>;

export async function getSubmissionById(
  id: string,
): Promise<SubmissionWithRelations | null> {
  return prisma.regearSubmission.findUnique({
    where: { id },
    include: submissionInclude,
  });
}

export async function listSubmissionsForThread(
  threadId: string,
): Promise<SubmissionWithRelations[]> {
  return prisma.regearSubmission.findMany({
    where: { regearThreadId: threadId },
    include: submissionInclude,
    orderBy: { createdAt: "desc" },
  });
}

// -----------------------------------------------------------------------------
// Update
// -----------------------------------------------------------------------------

export interface UpdateSubmissionArgs {
  id: string;
  actor: { id: string; role: Role };
  patch: SubmissionUpdateInput;
  newScreenshotUrl?: string;
  /** `undefined` = no change, `null` = clear, string = replace. */
  newVideoUrl?: string | null;
}

export async function updateSubmission(
  args: UpdateSubmissionArgs,
): Promise<SubmissionWithRelations> {
  const { id, actor, patch, newScreenshotUrl, newVideoUrl } = args;
  const existing = await prisma.regearSubmission.findUnique({
    where: { id },
    select: { id: true, submitterId: true, status: true, screenshotUrl: true },
  });
  if (!existing) throw new SubmissionError(404, "Submission not found.");

  if (
    !canModifySubmission(actor, {
      submitterId: existing.submitterId,
      status: existing.status as SubmissionStatus,
    })
  ) {
    throw new SubmissionError(
      403,
      "This submission can no longer be edited. Once an officer has processed it, only officers can make changes.",
    );
  }

  if (patch.items) await assertItemsExist(patch.items);

  return prisma.$transaction(async (tx) => {
    if (patch.items) {
      // Replace items wholesale — simplest correct semantics.
      await tx.submissionItem.deleteMany({ where: { submissionId: id } });
      await tx.submissionItem.createMany({
        data: patch.items.map((it) => ({
          submissionId: id,
          itemId: it.itemId,
          tier: it.tier,
          quantity: it.quantity,
        })),
      });
    }

    const updated = await tx.regearSubmission.update({
      where: { id },
      data: {
        ...(patch.notes !== undefined ? { notes: patch.notes } : {}),
        ...(patch.location !== undefined ? { location: patch.location } : {}),
        ...(patch.deathTime !== undefined ? { deathTime: patch.deathTime } : {}),
        ...(newScreenshotUrl ? { screenshotUrl: newScreenshotUrl } : {}),
        ...(newVideoUrl !== undefined ? { ocBreakVideoUrl: newVideoUrl } : {}),
      },
      include: submissionInclude,
    });
    return updated;
  });
}

// -----------------------------------------------------------------------------
// Status transitions (officer / admin only)
// -----------------------------------------------------------------------------

export const REVIEW_STATUSES = ["PENDING", "APPROVED", "REJECTED", "REGEARED"] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];

export const submissionReviewSchema = z.object({
  status: z.enum(REVIEW_STATUSES),
  reviewNote: z.string().max(MAX_NOTES_LENGTH).optional().nullable(),
});
export type SubmissionReviewInput = z.infer<typeof submissionReviewSchema>;

export interface ReviewSubmissionArgs {
  id: string;
  reviewer: { id: string; role: Role };
  input: SubmissionReviewInput;
}

/**
 * Change a submission's status. Only OFFICER/ADMIN callers should reach
 * this function — API layer must gate that. Setting status back to PENDING
 * clears the reviewer stamp so the submitter can edit again.
 */
export async function reviewSubmission(
  args: ReviewSubmissionArgs,
): Promise<SubmissionWithRelations> {
  const { id, reviewer, input } = args;
  if (reviewer.role !== "OFFICER" && reviewer.role !== "ADMIN") {
    throw new SubmissionError(403, "Only officers can review submissions.");
  }
  const existing = await prisma.regearSubmission.findUnique({
    where: { id },
    select: { id: true, status: true },
  });
  if (!existing) throw new SubmissionError(404, "Submission not found.");

  const clearing = input.status === "PENDING";
  return prisma.regearSubmission.update({
    where: { id },
    data: {
      status: input.status,
      reviewNote: input.reviewNote ?? null,
      reviewedById: clearing ? null : reviewer.id,
      reviewedAt: clearing ? null : new Date(),
    },
    include: submissionInclude,
  });
}

// -----------------------------------------------------------------------------
// Delete (submitter while PENDING, or officer any time)
// -----------------------------------------------------------------------------

export interface DeleteSubmissionArgs {
  id: string;
  actor: { id: string; role: Role };
}

export interface DeletedMedia {
  screenshotUrl: string;
  ocBreakVideoUrl: string | null;
}

/**
 * Delete a submission and return the media urls that were attached so the
 * caller can clean them up in the storage backend.
 */
export async function deleteSubmission(
  args: DeleteSubmissionArgs,
): Promise<DeletedMedia> {
  const { id, actor } = args;
  const existing = await prisma.regearSubmission.findUnique({
    where: { id },
    select: {
      submitterId: true,
      status: true,
      screenshotUrl: true,
      ocBreakVideoUrl: true,
    },
  });
  if (!existing) throw new SubmissionError(404, "Submission not found.");

  const isSelf = existing.submitterId === actor.id;
  const isOfficer = actor.role === "OFFICER" || actor.role === "ADMIN";
  if (!isOfficer && !(isSelf && existing.status === "PENDING")) {
    throw new SubmissionError(
      403,
      "You can only delete your own submissions while they are pending.",
    );
  }

  await prisma.regearSubmission.delete({ where: { id } });
  return {
    screenshotUrl: existing.screenshotUrl,
    ocBreakVideoUrl: existing.ocBreakVideoUrl,
  };
}

/**
 * Aggregation lives in `@/lib/aggregation` — every officer view (thread page,
 * officer dashboard, category summary, global remainder) calls into that
 * module so the numbers stay consistent.
 */

/** True when `findThread` can locate a thread for this exact category+date. */
export async function threadExists(slug: string, date: Date): Promise<boolean> {
  return (await findThread(slug, date)) !== null;
}

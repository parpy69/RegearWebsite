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
import { parseDateOnly, todayInTimezone, formatDateOnly } from "@/lib/date";
import { isThreadCategorySlug, T10_REGEAR_SLUG, getCategorySeed } from "@/lib/category-seeds";
import { getCategoryBySlug } from "@/lib/categories";
import { getEligibilityForUser } from "@/lib/eligibility";
import { getOrCreateThread, findThread } from "@/lib/threads";
import { getItemsByIds } from "@/lib/items";
import { canModifySubmission, hasAtLeastRole, type Role } from "@/lib/permissions";
import { userCanAccessCategory } from "@/lib/category-access";
import { getUserCategorySlugs } from "@/lib/category-access";
import { MAX_OC_BREAK_CLIPS } from "@/lib/upload-limits";
import {
  DEFAULT_ITEM_TIER,
  MAX_ITEM_TIER,
  MIN_ITEM_TIER,
} from "@/lib/item-tiers";
import { addOfficerNote } from "@/lib/officer-notes";
import {
  allowedTiersForItem,
  formatAllowedTiers,
  hasBsShoeTierException,
  hasT10TierAccess,
  hasBrimstoneT11Access,
  unlocksAllItemTiers,
  actorUnlocksAllItemTiers,
} from "@/lib/item-tier-locks";
import {
  formatItemThreadRestriction,
  itemAllowedOnThread,
} from "@/lib/item-thread-locks";
import {
  blankToNull,
  diffSubmissionItems,
  type ItemSnap,
  type SubmissionEditEntry,
} from "@/lib/submission-edit-log";

export { MAX_OC_BREAK_CLIPS };
export { DEFAULT_ITEM_TIER, MAX_ITEM_TIER, MIN_ITEM_TIER };

// -----------------------------------------------------------------------------
// Validation schemas — reused by API + tests
// -----------------------------------------------------------------------------

export const MAX_ITEMS_PER_SUBMISSION = 30;
export const MAX_QUANTITY_PER_ITEM = 999;
export const MAX_NOTES_LENGTH = 2000;
export const MAX_LOCATION_LENGTH = 120;
export const MAX_TIME_LENGTH = 40;
// A single submission can attach up to this many death screenshots — a player
// who dies multiple times in one CTA proves every death without spawning a
// bunch of near-duplicate submissions.
export const MAX_SCREENSHOTS_PER_SUBMISSION = 6;

/** User-facing status label for regear submission badges (DB enum stays REJECTED). */
export function formatSubmissionStatusLabel(status: SubmissionStatus | string): string {
  if (status === "REJECTED") return "Denied";
  if (status === "APPROVED") return "Approved";
  if (status === "PENDING") return "Pending";
  if (status === "REGEARED") return "Delivered";
  return status.charAt(0).toUpperCase() + status.slice(1).toLowerCase();
}

function formatDeliveredAt(value: Date | string): string | null {
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** e.g. "Approved by Skadi" / "Delivered by Skadi · Sep 9, 4:12 PM". */
export function formatReviewActionBy(
  status: SubmissionStatus | string,
  reviewerName: string | null | undefined,
  reviewedAt?: Date | string | null,
): string | null {
  if (!reviewerName) return null;
  if (status === "APPROVED") return `Approved by ${reviewerName}`;
  if (status === "REJECTED") return `Denied by ${reviewerName}`;
  if (status === "REGEARED") {
    const when = reviewedAt ? formatDeliveredAt(reviewedAt) : null;
    return when
      ? `Delivered by ${reviewerName} · ${when}`
      : `Delivered by ${reviewerName}`;
  }
  return null;
}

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
    .refine(isThreadCategorySlug, "Unknown category"),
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

// Update accepts a subset — items/notes optional. Optional `date` moves the
// submission to that calendar day's thread. Optional `categorySlug` (officer+)
// moves it to another category thread (e.g. DPS → Healer).
// `keepScreenshotIds` names the surviving screenshots after the edit; anything
// not listed is deleted. Combined with the new files uploaded in the same
// multipart request this gives the client full control over the final set.
export const submissionUpdateSchema = z.object({
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "date must be YYYY-MM-DD")
    .refine((v) => parseDateOnly(v) !== null, "date must be a valid calendar date")
    .optional(),
  categorySlug: z
    .string()
    .min(1)
    .refine(isThreadCategorySlug, "Unknown category")
    .optional(),
  items: submissionItemsSchema.optional(),
  notes: z.string().max(MAX_NOTES_LENGTH).optional().nullable(),
  location: z.string().max(MAX_LOCATION_LENGTH).optional().nullable(),
  deathTime: z.string().max(MAX_TIME_LENGTH).optional().nullable(),
  keepScreenshotIds: z.array(z.string().min(1)).max(MAX_SCREENSHOTS_PER_SUBMISSION).optional(),
  /** Surviving OC-break clip ids after edit; omit to leave clips unchanged. */
  keepOcBreakIds: z.array(z.string().min(1)).max(MAX_OC_BREAK_CLIPS).optional(),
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

/** Block member writes when the daily thread is locked. */
function assertThreadOpenForMember(
  thread: { isLocked: boolean },
  actor: { role: Role },
): void {
  if (!thread.isLocked) return;
  if (hasAtLeastRole(actor.role, "OFFICER")) return;
  throw new SubmissionError(403, "Submissions are closed for this day.");
}

/** Verify that every referenced item exists. */
async function assertItemsExist(
  items: { itemId: string; tier: number; quantity: number }[],
  /** Items already on the ticket; those stay valid after being removed. */
  keep: readonly { itemId: string }[] = [],
): Promise<void> {
  const ids = Array.from(new Set(items.map((i) => i.itemId)));
  const found = await getItemsByIds(ids);
  const missing = ids.filter((id) => !found.has(id));
  if (missing.length > 0) {
    throw new SubmissionError(400, `Unknown item id(s): ${missing.join(", ")}`);
  }
  const kept = new Set(keep.map((i) => i.itemId));
  for (const item of found.values()) {
    if (item.hiddenAt && !kept.has(item.id)) {
      throw new SubmissionError(400, `${item.name} can't be requested anymore.`);
    }
  }
}

async function assertItemsAllowedOnThread(
  items: { itemId: string }[],
  threadSlug: string,
  submitterId: string,
): Promise<void> {
  const slugs = await getUserCategorySlugs(submitterId);
  const hasT10 = slugs.includes(T10_REGEAR_SLUG);
  const ids = Array.from(new Set(items.map((i) => i.itemId)));
  const found = await getItemsByIds(ids);
  for (const it of items) {
    const item = found.get(it.itemId);
    if (!item) continue;
    if (!itemAllowedOnThread(item.name, threadSlug, { hasT10 })) {
      throw new SubmissionError(
        400,
        formatItemThreadRestriction(item.name, threadSlug),
      );
    }
  }
}

/** Reject tiers that aren't in the item's guild lock (e.g. T10 Heavy Mace). */
async function assertItemTiersAllowed(
  items: { itemId: string; tier: number }[],
  opts: { submitterId: string; threadSlug: string; actorRole?: Role },
): Promise<void> {
  const [slugs, eligibility] = await Promise.all([
    getUserCategorySlugs(opts.submitterId),
    getEligibilityForUser(opts.submitterId),
  ]);
  const lockOpts = {
    eligibility,
    allowBsShoeTiers: hasBsShoeTierException(slugs, opts.threadSlug),
    unlockAllTiers: unlocksAllItemTiers(opts.threadSlug),
    bypassT10Lock: actorUnlocksAllItemTiers(opts.actorRole),
    hasT10Regear: hasT10TierAccess(slugs),
    hasBrimstoneT11: hasBrimstoneT11Access(slugs),
    threadSlug: opts.threadSlug,
  };
  const ids = Array.from(new Set(items.map((i) => i.itemId)));
  const found = await getItemsByIds(ids);
  for (const it of items) {
    const item = found.get(it.itemId);
    if (!item) continue;
    const allowed = allowedTiersForItem(item.name, {
      ...lockOpts,
      itemTiers: item.allowedTiers,
    });
    if (!allowed.includes(it.tier)) {
      throw new SubmissionError(
        400,
        `${item.name} is locked to ${formatAllowedTiers(allowed)}.`,
      );
    }
  }
}

// -----------------------------------------------------------------------------
// Create
// -----------------------------------------------------------------------------

export interface CreateSubmissionArgs {
  submitterId: string;
  /** Guild role — used to enforce category (thread) access for members. */
  submitterRole: Role;
  meta: SubmissionMetadataInput;
  /** Death screenshot URLs (optional). Up to MAX_SCREENSHOTS_PER_SUBMISSION. */
  screenshotUrls: string[];
  /** OC-break clip URLs (optional). Up to MAX_OC_BREAK_CLIPS. */
  ocBreakUrls?: string[];
}

export async function createSubmission(
  args: CreateSubmissionArgs,
): Promise<RegearSubmission> {
  const { meta, submitterId, submitterRole, screenshotUrls, ocBreakUrls = [] } =
    args;
  const date = parseDateOnly(meta.date);
  if (!date) throw new SubmissionError(400, "Invalid date.");

  if (!Array.isArray(screenshotUrls)) {
    throw new SubmissionError(400, "Invalid screenshot list.");
  }
  if (screenshotUrls.length > MAX_SCREENSHOTS_PER_SUBMISSION) {
    throw new SubmissionError(
      400,
      `Too many screenshots (max ${MAX_SCREENSHOTS_PER_SUBMISSION}).`,
    );
  }
  if (!Array.isArray(ocBreakUrls)) {
    throw new SubmissionError(400, "Invalid OC-break list.");
  }
  if (ocBreakUrls.length > MAX_OC_BREAK_CLIPS) {
    throw new SubmissionError(
      400,
      `Too many OC-break clips (max ${MAX_OC_BREAK_CLIPS}).`,
    );
  }

  assertNotFuture(date);
  await assertItemsExist(meta.items);
  await assertItemsAllowedOnThread(
    meta.items,
    meta.categorySlug,
    submitterId,
  );
  await assertItemTiersAllowed(meta.items, {
    submitterId,
    threadSlug: meta.categorySlug,
  });

  const category = await getCategoryBySlug(meta.categorySlug);
  if (!category) throw new SubmissionError(400, "Unknown category.");

  const allowed = await userCanAccessCategory({
    userId: submitterId,
    role: submitterRole,
    categoryId: category.id,
  });
  if (!allowed) {
    throw new SubmissionError(
      403,
      "You don't have access to this regear category.",
    );
  }

  // Idempotent thread lookup — creates today's thread if it doesn't exist.
  const threadResult = await getOrCreateThread(meta.categorySlug, date);
  if (!threadResult) throw new SubmissionError(400, "Failed to resolve thread.");
  if (threadResult.thread.isLocked) {
    throw new SubmissionError(403, "Submissions are closed for this day.");
  }

  // Nested create is one statement from Prisma's POV — don't wrap in
  // `$transaction(async …)` (that path dies on Neon/PgBouncer).
  return prisma.regearSubmission.create({
    data: {
      submitterId,
      regearThreadId: threadResult.thread.id,
      // Legacy mirror of first clip for older readers / ACL fallbacks.
      ocBreakVideoUrl: ocBreakUrls[0] ?? null,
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
      ...(screenshotUrls.length > 0
        ? {
            screenshots: {
              createMany: {
                data: screenshotUrls.map((url, i) => ({ url, sortOrder: i })),
              },
            },
          }
        : {}),
      ...(ocBreakUrls.length > 0
        ? {
            ocBreakClips: {
              createMany: {
                data: ocBreakUrls.map((url, i) => ({ url, sortOrder: i })),
              },
            },
          }
        : {}),
    },
  });
}

// -----------------------------------------------------------------------------
// Read
// -----------------------------------------------------------------------------

export const submissionInclude = {
  submitter: {
    select: {
      id: true,
      albionName: true,
      role: true,
      avatarUrl: true,
      chestNumber: true,
      categoryAccess: {
        where: { category: { slug: T10_REGEAR_SLUG } },
        select: { id: true },
        take: 1,
      },
    },
  },
  reviewedBy: {
    select: { id: true, albionName: true },
  },
  deliveredBy: {
    select: { id: true, albionName: true },
  },
  reviewNoteBy: {
    select: { id: true, albionName: true },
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
          allowedTiers: true,
        },
      },
    },
    orderBy: { item: { name: "asc" } },
  },
  screenshots: {
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
  },
  ocBreakClips: {
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
  },
  editLogs: {
    orderBy: { createdAt: "desc" as const },
    take: 30,
  },
  officerNotes: {
    orderBy: { createdAt: "asc" as const },
  },
} satisfies Prisma.RegearSubmissionInclude;

export type SubmissionWithRelations = Prisma.RegearSubmissionGetPayload<{
  include: typeof submissionInclude;
}>;

export function submitterHasT10Regear(
  submitter: Pick<SubmissionWithRelations["submitter"], "categoryAccess">,
): boolean {
  return submitter.categoryAccess.length > 0;
}

/** Prefer clip rows; fall back to legacy single `ocBreakVideoUrl`. */
export function ocBreakClipsForDisplay(
  submission: Pick<SubmissionWithRelations, "ocBreakClips" | "ocBreakVideoUrl">,
): Array<{ id: string; url: string }> {
  if (submission.ocBreakClips.length > 0) {
    return submission.ocBreakClips.map((c) => ({ id: c.id, url: c.url }));
  }
  if (submission.ocBreakVideoUrl) {
    return [{ id: "legacy", url: submission.ocBreakVideoUrl }];
  }
  return [];
}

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
  opts: { submitterId?: string } = {},
): Promise<SubmissionWithRelations[]> {
  return prisma.regearSubmission.findMany({
    where: {
      regearThreadId: threadId,
      ...(opts.submitterId ? { submitterId: opts.submitterId } : {}),
    },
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
  /**
   * URLs of newly uploaded screenshots to append to the surviving set.
   * The caller is responsible for having already run `saveScreenshot` and
   * for cleaning up the bytes if the DB write throws.
   */
  newScreenshotUrls?: string[];
  /** Newly uploaded OC-break clip URLs to append (with keepOcBreakIds). */
  newOcBreakUrls?: string[];
}

/** URLs of media files that were dropped and now need cleanup on disk. */
export interface UpdateResult {
  submission: SubmissionWithRelations;
  removedScreenshotUrls: string[];
  removedOcBreakUrls: string[];
}

export async function updateSubmission(
  args: UpdateSubmissionArgs,
): Promise<UpdateResult> {
  const { id, actor, patch, newScreenshotUrls, newOcBreakUrls } = args;
  const existing = await prisma.regearSubmission.findUnique({
    where: { id },
    select: {
      id: true,
      submitterId: true,
      status: true,
      notes: true,
      location: true,
      deathTime: true,
      ocBreakVideoUrl: true,
      regearThread: {
        select: {
          id: true,
          isLocked: true,
          date: true,
          category: { select: { id: true, slug: true, name: true } },
        },
      },
      items: {
        select: {
          itemId: true,
          tier: true,
          quantity: true,
          item: { select: { name: true } },
        },
      },
      screenshots: { select: { id: true, url: true, sortOrder: true } },
      ocBreakClips: { select: { id: true, url: true, sortOrder: true } },
    },
  });
  if (!existing) throw new SubmissionError(404, "Submission not found.");

  assertThreadOpenForMember(existing.regearThread, actor);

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

  // Optional move to another calendar day and/or category thread.
  const currentSlug = existing.regearThread.category.slug;
  const currentIso = formatDateOnly(existing.regearThread.date);
  const nextSlug = patch.categorySlug ?? currentSlug;
  const nextIso = patch.date ?? currentIso;

  if (patch.categorySlug !== undefined && patch.categorySlug !== currentSlug) {
    if (!hasAtLeastRole(actor.role, "OFFICER")) {
      throw new SubmissionError(
        403,
        "Only officers can move a ticket to another thread.",
      );
    }
  }

  let nextThreadId: string | undefined;
  let nextCategoryName: string | undefined;
  if (nextSlug !== currentSlug || nextIso !== currentIso) {
    const nextDate = parseDateOnly(nextIso);
    if (!nextDate) throw new SubmissionError(400, "Invalid date.");
    assertNotFuture(nextDate);

    const moved = await getOrCreateThread(nextSlug, nextDate);
    if (!moved) throw new SubmissionError(400, "Unknown category.");
    assertThreadOpenForMember(moved.thread, actor);
    nextThreadId = moved.thread.id;
    nextCategoryName = moved.category.name;
  }

  const itemThreadSlug = nextSlug;

  if (patch.items) {
    await assertItemsExist(patch.items, existing.items);
    await assertItemsAllowedOnThread(
      patch.items,
      itemThreadSlug,
      existing.submitterId,
    );
    await assertItemTiersAllowed(patch.items, {
      submitterId: existing.submitterId,
      threadSlug: itemThreadSlug,
      actorRole: actor.role,
    });
  } else if (nextSlug !== currentSlug) {
    await assertItemsAllowedOnThread(
      existing.items,
      itemThreadSlug,
      existing.submitterId,
    );
    await assertItemTiersAllowed(existing.items, {
      submitterId: existing.submitterId,
      threadSlug: itemThreadSlug,
      actorRole: actor.role,
    });
  }

  // Resolve the screenshot diff. If keepScreenshotIds is undefined, the
  // caller isn't managing screenshots in this request → keep everything as
  // is. If it's provided, anything not listed is deleted.
  const keepIds =
    patch.keepScreenshotIds !== undefined
      ? new Set(patch.keepScreenshotIds)
      : null;
  const survivors = keepIds
    ? existing.screenshots.filter((s) => keepIds.has(s.id))
    : existing.screenshots;
  if (keepIds) {
    for (const wantedId of keepIds) {
      if (!existing.screenshots.some((s) => s.id === wantedId)) {
        throw new SubmissionError(
          400,
          `Unknown screenshot id: ${wantedId}`,
        );
      }
    }
  }
  const removed = existing.screenshots.filter(
    (s) => !survivors.some((k) => k.id === s.id),
  );
  const additions = newScreenshotUrls ?? [];
  const finalCount = survivors.length + additions.length;
  if (finalCount > MAX_SCREENSHOTS_PER_SUBMISSION) {
    throw new SubmissionError(
      400,
      `Too many screenshots (max ${MAX_SCREENSHOTS_PER_SUBMISSION}).`,
    );
  }

  // OC-break clips — same keep/append semantics as screenshots.
  // Legacy single URL is treated as a virtual clip with id "legacy".
  const legacyClip =
    existing.ocBreakClips.length === 0 && existing.ocBreakVideoUrl
      ? [{ id: "legacy", url: existing.ocBreakVideoUrl, sortOrder: 0 }]
      : [];
  const existingClips =
    existing.ocBreakClips.length > 0 ? existing.ocBreakClips : legacyClip;

  const keepClipIds =
    patch.keepOcBreakIds !== undefined
      ? new Set(patch.keepOcBreakIds)
      : null;
  const clipSurvivors = keepClipIds
    ? existingClips.filter((c) => keepClipIds.has(c.id))
    : existingClips;
  if (keepClipIds) {
    for (const wantedId of keepClipIds) {
      if (!existingClips.some((c) => c.id === wantedId)) {
        throw new SubmissionError(400, `Unknown OC-break clip id: ${wantedId}`);
      }
    }
  }
  const removedClips = existingClips.filter(
    (c) => !clipSurvivors.some((k) => k.id === c.id),
  );
  const clipAdditions = newOcBreakUrls ?? [];
  const finalClipCount = clipSurvivors.length + clipAdditions.length;
  if (finalClipCount > MAX_OC_BREAK_CLIPS) {
    throw new SubmissionError(
      400,
      `Too many OC-break clips (max ${MAX_OC_BREAK_CLIPS}).`,
    );
  }

  const managingClips =
    keepClipIds !== null || clipAdditions.length > 0;

  const nextSortStart = survivors.reduce(
    (m, s) => Math.max(m, s.sortOrder),
    -1,
  );
  const nextClipSortStart = clipSurvivors.reduce(
    (m, c) => Math.max(m, c.sortOrder),
    -1,
  );

  const editEntries: SubmissionEditEntry[] = [];
  if (patch.items) {
    const catalog = await getItemsByIds(patch.items.map((i) => i.itemId));
    const before: ItemSnap[] = existing.items.map((r) => ({
      itemId: r.itemId,
      name: r.item.name,
      tier: r.tier,
      quantity: r.quantity,
    }));
    const after: ItemSnap[] = patch.items.map((it) => ({
      itemId: it.itemId,
      name: catalog.get(it.itemId)?.name ?? it.itemId,
      tier: it.tier,
      quantity: it.quantity,
    }));
    editEntries.push(...diffSubmissionItems(before, after));
  }
  if (nextThreadId) {
    const fromCat =
      getCategorySeed(currentSlug)?.name ??
      existing.regearThread.category.name ??
      currentSlug;
    const toCat =
      nextCategoryName ?? getCategorySeed(nextSlug)?.name ?? nextSlug;
    editEntries.push({
      kind: "moved",
      fromDate: currentIso,
      toDate: nextIso,
      fromCategory: fromCat,
      toCategory: toCat,
    });
  }
  if (patch.notes !== undefined) {
    const from = blankToNull(existing.notes);
    const to = blankToNull(patch.notes);
    if (from !== to) editEntries.push({ kind: "field", field: "notes", from, to });
  }
  if (patch.location !== undefined) {
    const from = blankToNull(existing.location);
    const to = blankToNull(patch.location);
    if (from !== to) editEntries.push({ kind: "field", field: "location", from, to });
  }
  if (patch.deathTime !== undefined) {
    const from = blankToNull(existing.deathTime);
    const to = blankToNull(patch.deathTime);
    if (from !== to) editEntries.push({ kind: "field", field: "deathTime", from, to });
  }
  let actorNameSnap = "";
  if (editEntries.length > 0) {
    const actorRow = await prisma.user.findUnique({
      where: { id: actor.id },
      select: { albionName: true },
    });
    actorNameSnap = actorRow?.albionName ?? "Member";
  }

  const submission = await prisma.$transaction(async (tx) => {
    if (patch.items) {
      // Keep "returned" ticks on lines that survive the edit unchanged.
      const flagged = await tx.submissionItem.findMany({
        where: { submissionId: id, returned: true },
        select: { itemId: true, tier: true },
      });
      const returnedKeys = new Set(flagged.map((f) => `${f.itemId}#${f.tier}`));
      await tx.submissionItem.deleteMany({ where: { submissionId: id } });
      await tx.submissionItem.createMany({
        data: patch.items.map((it) => ({
          submissionId: id,
          itemId: it.itemId,
          tier: it.tier,
          quantity: it.quantity,
          returned: returnedKeys.has(`${it.itemId}#${it.tier}`),
        })),
      });
    }

    if (editEntries.length > 0) {
      await tx.submissionEditLog.create({
        data: {
          submissionId: id,
          actorId: actor.id,
          actorNameSnap,
          entries: editEntries as Prisma.InputJsonValue,
        },
      });
    }

    if (removed.length > 0) {
      await tx.submissionScreenshot.deleteMany({
        where: { id: { in: removed.map((r) => r.id) } },
      });
    }
    if (additions.length > 0) {
      await tx.submissionScreenshot.createMany({
        data: additions.map((url, i) => ({
          submissionId: id,
          url,
          sortOrder: nextSortStart + 1 + i,
        })),
      });
    }

    if (managingClips) {
      // Drop removed real clip rows (not the virtual "legacy" id).
      const removeRealIds = removedClips
        .map((c) => c.id)
        .filter((cid) => cid !== "legacy");
      if (removeRealIds.length > 0) {
        await tx.submissionOcBreakClip.deleteMany({
          where: { id: { in: removeRealIds } },
        });
      }
      // If legacy URL was dropped or we're rewriting clips, clear the column.
      const keepLegacy = clipSurvivors.some((c) => c.id === "legacy");
      if (existing.ocBreakVideoUrl && !keepLegacy) {
        // legacy cleared via column update below
      }
      if (clipAdditions.length > 0) {
        await tx.submissionOcBreakClip.createMany({
          data: clipAdditions.map((url, i) => ({
            submissionId: id,
            url,
            sortOrder: nextClipSortStart + 1 + i,
          })),
        });
      }
      // If we had only legacy and still keeping it, materialize into a row
      // so future edits use real ids.
      if (keepLegacy && existing.ocBreakVideoUrl) {
        const already = await tx.submissionOcBreakClip.findFirst({
          where: { submissionId: id, url: existing.ocBreakVideoUrl },
        });
        if (!already) {
          await tx.submissionOcBreakClip.create({
            data: {
              submissionId: id,
              url: existing.ocBreakVideoUrl,
              sortOrder: 0,
            },
          });
        }
      }
    }

    const finalFirstUrl = managingClips
      ? clipSurvivors[0]?.url ?? clipAdditions[0] ?? null
      : undefined;

    return tx.regearSubmission.update({
      where: { id },
      data: {
        ...(nextThreadId ? { regearThreadId: nextThreadId } : {}),
        ...(patch.notes !== undefined ? { notes: patch.notes } : {}),
        ...(patch.location !== undefined ? { location: patch.location } : {}),
        ...(patch.deathTime !== undefined ? { deathTime: patch.deathTime } : {}),
        ...(managingClips ? { ocBreakVideoUrl: finalFirstUrl } : {}),
      },
      include: submissionInclude,
    });
  });

  return {
    submission,
    removedScreenshotUrls: removed.map((r) => r.url),
    removedOcBreakUrls: removedClips.map((c) => c.url),
  };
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
  reviewer: { id: string; role: Role; albionName: string };
  input: SubmissionReviewInput;
}

/**
 * Change a submission's status. Only OFFICER+ callers should reach this.
 * Setting status back to PENDING clears the reviewer stamp so the submitter
 * can edit again. Officer notes are per-author (`SubmissionOfficerNote`) and
 * are never overwritten here — a non-empty `reviewNote` in the payload is
 * appended as a new note from this reviewer.
 */
export async function reviewSubmission(
  args: ReviewSubmissionArgs,
): Promise<SubmissionWithRelations> {
  const { id, reviewer, input } = args;
  if (reviewer.role !== "OFFICER" && reviewer.role !== "ADMIN" && reviewer.role !== "OWNER") {
    throw new SubmissionError(403, "Only officers can review submissions.");
  }
  const existing = await prisma.regearSubmission.findUnique({
    where: { id },
    select: { id: true, status: true, reviewNote: true },
  });
  if (!existing) throw new SubmissionError(404, "Submission not found.");

  const clearing = input.status === "PENDING";
  if (clearing && reviewer.role !== "ADMIN" && reviewer.role !== "OWNER") {
    throw new SubmissionError(
      403,
      "Only admins can reopen a reviewed submission.",
    );
  }

  const statusChanged = existing.status !== input.status;
  const incoming = input.reviewNote?.trim() ?? "";
  // Stale clients used to resend the shared reviewNote on Approve/Deny.
  // Ignore that echo so we don't duplicate the legacy note as a new row.
  if (incoming && incoming !== (existing.reviewNote ?? "").trim()) {
    await addOfficerNote({
      submissionId: id,
      actor: {
        id: reviewer.id,
        role: reviewer.role,
        albionName: reviewer.albionName,
      },
      body: incoming,
    });
  }

  return prisma.regearSubmission.update({
    where: { id },
    data: {
      status: input.status,
      ...(clearing
        ? { reviewedById: null, reviewedAt: null }
        : statusChanged
          ? { reviewedById: reviewer.id, reviewedAt: new Date() }
          : {}),
      // Who delivered, and when: set when it becomes Delivered, cleared when
      // it moves to any other status.
      ...(statusChanged
        ? input.status === "REGEARED"
          ? { deliveredById: reviewer.id, deliveredAt: new Date() }
          : { deliveredById: null, deliveredAt: null }
        : {}),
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
  screenshotUrls: string[];
  ocBreakUrls: string[];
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
      regearThread: { select: { isLocked: true } },
      screenshots: { select: { url: true } },
      ocBreakClips: { select: { url: true } },
      ocBreakVideoUrl: true,
    },
  });
  if (!existing) throw new SubmissionError(404, "Submission not found.");

  assertThreadOpenForMember(existing.regearThread, actor);

  const isSelf = existing.submitterId === actor.id;
  const isOfficer = actor.role === "OFFICER" || actor.role === "ADMIN" || actor.role === "OWNER";
  if (!isOfficer && !(isSelf && existing.status === "PENDING")) {
    throw new SubmissionError(
      403,
      "You can only delete your own submissions while they are pending.",
    );
  }

  await prisma.regearSubmission.delete({ where: { id } });
  const clipUrls = existing.ocBreakClips.map((c) => c.url);
  if (
    existing.ocBreakVideoUrl &&
    !clipUrls.includes(existing.ocBreakVideoUrl)
  ) {
    clipUrls.push(existing.ocBreakVideoUrl);
  }
  return {
    screenshotUrls: existing.screenshots.map((s) => s.url),
    ocBreakUrls: clipUrls,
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

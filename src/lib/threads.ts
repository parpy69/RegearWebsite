import type { Category, RegearThread } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { env } from "@/lib/env";
import { addDays, shouldAutoLockThread, todayInTimezone } from "@/lib/date";
import { getCategoryBySlug } from "@/lib/categories";
import {
  categoryHasThreads,
  THREAD_CATEGORY_SEEDS,
} from "@/lib/category-seeds";
import { hasAtLeastRole, type Role } from "@/lib/permissions";

/**
 * Daily thread persistence. Threads are keyed by `(categoryId, date)` where
 * `date` is a UTC-midnight `Date` labelling a full 24h calendar day in the
 * guild's configured timezone.
 *
 * The unique index on `(categoryId, date)` guarantees the "one thread per
 * category per day" invariant at the DATABASE level — any race between
 * concurrent creators is resolved by upsert semantics, never by app-level
 * locking.
 */

export interface CategoryThread {
  category: Category;
  thread: RegearThread;
}

/**
 * Idempotently return the thread for `(categorySlug, date)`. If the row
 * doesn't exist yet, it's created; if it exists, it's returned as-is —
 * NEVER overwritten, so historical threads are preserved.
 */
export async function getOrCreateThread(
  categorySlug: string,
  date: Date,
): Promise<CategoryThread | null> {
  if (!categoryHasThreads(categorySlug)) return null;

  const category = await getCategoryBySlug(categorySlug);
  if (!category) return null;

  const existing = await prisma.regearThread.findUnique({
    where: { categoryId_date: { categoryId: category.id, date } },
  });
  if (existing) {
    return { category, thread: await ensureThreadAutoLock(existing) };
  }

  const due = shouldAutoLockThread(date);
  try {
    const thread = await prisma.regearThread.create({
      data: {
        categoryId: category.id,
        date,
        ...(due
          ? {
              isLocked: true,
              lockedAt: new Date(),
              autoLockedAt: new Date(),
            }
          : {}),
      },
    });
    return { category, thread };
  } catch (err) {
    // Concurrent create — the unique index won; fetch the winner.
    const raced = await prisma.regearThread.findUnique({
      where: { categoryId_date: { categoryId: category.id, date } },
    });
    if (raced) {
      return { category, thread: await ensureThreadAutoLock(raced) };
    }
    throw err;
  }
}

/**
 * Look up an existing thread without creating one. Returns `null` when the
 * category is unknown OR the thread simply hasn't been created yet.
 */
export async function findThread(
  categorySlug: string,
  date: Date,
): Promise<CategoryThread | null> {
  const category = await getCategoryBySlug(categorySlug);
  if (!category) return null;
  const thread = await prisma.regearThread.findUnique({
    where: { categoryId_date: { categoryId: category.id, date } },
  });
  if (!thread) return null;
  return { category, thread: await ensureThreadAutoLock(thread) };
}

/** Today's UTC-midnight `Date`, interpreted in the guild's timezone. */
export function guildToday(now: Date = new Date()): Date {
  return todayInTimezone(env.GUILD_TIMEZONE, now);
}

/**
 * List every prior (or current) thread for a category, newest first. Used
 * for the category archive view.
 */
export async function listThreads(
  categorySlug: string,
  options: { take?: number } = {},
): Promise<RegearThread[]> {
  const category = await getCategoryBySlug(categorySlug);
  if (!category) return [];
  return prisma.regearThread.findMany({
    where: { categoryId: category.id },
    orderBy: { date: "desc" },
    take: options.take,
  });
}

export class ThreadError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "ThreadError";
    this.status = status;
  }
}

/**
 * Lock or unlock a daily thread. Creates the thread row if needed so officers
 * can close a day even when nobody submitted yet.
 * Unlock leaves `autoLockedAt` set so the 10:00 UTC auto-lock won't re-lock it.
 */
export async function setThreadLocked(args: {
  categorySlug: string;
  date: Date;
  isLocked: boolean;
  actor: { id: string; role: Role };
}): Promise<RegearThread> {
  if (!hasAtLeastRole(args.actor.role, "OFFICER")) {
    throw new ThreadError(403, "Only officers can lock threads.");
  }

  const result = await getOrCreateThread(args.categorySlug, args.date);
  if (!result) throw new ThreadError(400, "Unknown category.");

  return prisma.regearThread.update({
    where: { id: result.thread.id },
    data: {
      isLocked: args.isLocked,
      lockedAt: args.isLocked ? new Date() : null,
      lockedById: args.isLocked ? args.actor.id : null,
    },
  });
}

/**
 * Persist the 10:00 UTC auto-lock on one thread once. No-ops if already
 * applied or if the deadline hasn't hit yet. Officer unlocks stay sticky.
 */
export async function ensureThreadAutoLock(
  thread: RegearThread,
  now: Date = new Date(),
): Promise<RegearThread> {
  if (thread.autoLockedAt) return thread;
  if (!shouldAutoLockThread(thread.date, now)) return thread;

  const lockedAt = thread.isLocked ? thread.lockedAt : new Date();
  return prisma.regearThread.update({
    where: { id: thread.id },
    data: {
      isLocked: true,
      lockedAt: lockedAt ?? new Date(),
      // System lock — don't attribute to a user unless an officer already did.
      lockedById: thread.isLocked ? thread.lockedById : null,
      autoLockedAt: now,
    },
  });
}

/**
 * Lock every past-due daily thread (and create yesterday's rows if missing).
 * Called when someone opens /regear after 10:00 UTC — same isLocked flag officers use.
 */
export async function applyDueThreadAutoLocks(
  now: Date = new Date(),
): Promise<{ locked: number; created: number }> {
  const yesterday = addDays(todayInTimezone(env.GUILD_TIMEZONE, now), -1);

  // Ensure every thread category has a yesterday row (created locked when due).
  let created = 0;
  for (const seed of THREAD_CATEGORY_SEEDS) {
    const category = await getCategoryBySlug(seed.slug);
    if (!category) continue;
    const before = await prisma.regearThread.findUnique({
      where: { categoryId_date: { categoryId: category.id, date: yesterday } },
      select: { id: true },
    });
    await getOrCreateThread(seed.slug, yesterday);
    if (!before) created += 1;
  }

  const pending = await prisma.regearThread.findMany({
    where: { autoLockedAt: null },
  });
  let locked = 0;
  for (const thread of pending) {
    if (!shouldAutoLockThread(thread.date, now)) continue;
    const next = await ensureThreadAutoLock(thread, now);
    if (next.autoLockedAt) locked += 1;
  }
  return { locked, created };
}

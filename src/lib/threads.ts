import type { Category, RegearThread } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { env } from "@/lib/env";
import { todayInTimezone } from "@/lib/date";
import { getCategoryBySlug } from "@/lib/categories";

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
  const category = await getCategoryBySlug(categorySlug);
  if (!category) return null;

  const thread = await prisma.regearThread.upsert({
    where: {
      categoryId_date: {
        categoryId: category.id,
        date,
      },
    },
    create: {
      categoryId: category.id,
      date,
    },
    // Preserve everything — an empty update body means the row is untouched
    // (Prisma still updates `updatedAt` because of `@updatedAt`, but content
    // is not changed).
    update: {},
  });

  return { category, thread };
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
  return { category, thread };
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

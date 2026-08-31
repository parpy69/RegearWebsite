import { Prisma, type Category } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  CATEGORY_SEEDS,
  categoryHasThreads,
  isAssignableCategorySlug,
} from "@/lib/category-seeds";

export {
  CATEGORY_SEEDS,
  THREAD_CATEGORY_SEEDS,
  T10_REGEAR_SLUG,
  GUCCI_REGEARS_SLUG,
  getCategorySeed,
  isKnownCategorySlug,
  isThreadCategorySlug,
  categoryHasThreads,
  categoryIsOpenToAll,
  isAssignableCategorySlug,
  type CategorySeed,
} from "@/lib/category-seeds";

// -----------------------------------------------------------------------------
// Persistence
// -----------------------------------------------------------------------------

/**
 * Cache flag: within a single Node process we only need to hit the DB once.
 * `upsertMany`-style idempotency means concurrent processes are safe too.
 */
let seededOnce = false;

/**
 * Ensure all catalog categories exist in the database. Idempotent — safe to
 * call from any server component or route handler. Uses upserts so re-runs
 * after a seed name/order change are picked up automatically.
 */
export async function ensureCategoriesSeeded(): Promise<void> {
  if (seededOnce) {
    const count = await prisma.category.count();
    if (count >= CATEGORY_SEEDS.length) return;
  }
  await prisma.$transaction(
    CATEGORY_SEEDS.map((c, idx) =>
      prisma.category.upsert({
        where: { slug: c.slug },
        create: {
          slug: c.slug,
          name: c.name,
          description: c.description,
          sortOrder: idx,
          isActive: true,
        },
        update: {
          name: c.name,
          description: c.description,
          sortOrder: idx,
          isActive: true,
        },
      }),
    ),
  );
  seededOnce = true;
}

/** Reset the in-memory seed cache. Useful for tests. */
export function resetCategorySeedCache(): void {
  seededOnce = false;
}

/**
 * Fetch the seeded categories in display order. Seeds them first if this
 * process hasn't done so yet.
 */
export async function listCategories(): Promise<Category[]> {
  await ensureCategoriesSeeded();
  return prisma.category.findMany({
    where: { isActive: true },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
  });
}

/** Look up a single category by slug. Seeds first if needed. Returns null if unknown. */
export async function getCategoryBySlug(slug: string): Promise<Category | null> {
  const seed = CATEGORY_SEEDS.find((c) => c.slug === slug);
  if (!seed) return null;
  await ensureCategoriesSeeded();
  return prisma.category.findUnique({ where: { slug } });
}

/**
 * Active categories that have daily regear threads (excludes roster-only flags
 * like T10 regear).
 */
export async function listThreadCategories(): Promise<Category[]> {
  const all = await listCategories();
  return all.filter((c) => categoryHasThreads(c.slug));
}

/** Categories officers assign on Users (excludes open-to-all threads). */
export async function listAssignableCategories(): Promise<Category[]> {
  const all = await listCategories();
  return all.filter((c) => isAssignableCategorySlug(c.slug));
}

/** Re-export Prisma error helper for callers that want to catch unique-violation. */
export function isUniqueViolation(err: unknown): boolean {
  return (
    err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002"
  );
}

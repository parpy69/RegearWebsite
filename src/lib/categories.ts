import { Prisma, type Category } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  CATEGORY_SEEDS,
  CUSTOM_FLAG_ROLE_PREFIX,
  CUSTOM_THREAD_ROLE_PREFIX,
  categoryHasThreads,
  isAssignableCategorySlug,
  isCustomRoleSlug,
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
  isCustomRoleSlug,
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
  for (const [idx, c] of CATEGORY_SEEDS.entries()) {
    await prisma.category.upsert({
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
    });
  }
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
  if (!seed) {
    // Admin-created roles live only in the database.
    if (!isCustomRoleSlug(slug)) return null;
    return prisma.category.findUnique({ where: { slug } });
  }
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

// -----------------------------------------------------------------------------
// Admin-created roles
// -----------------------------------------------------------------------------

export class CustomRoleError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "CustomRoleError";
    this.status = status;
  }
}

export const MAX_CUSTOM_ROLE_NAME_LENGTH = 32;

function slugifyRoleName(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/g, "");
}

/** Custom (admin-created) roles, newest last. Includes archived ones when asked. */
export async function listCustomRoles(
  opts: { includeInactive?: boolean } = {},
): Promise<Category[]> {
  const rows = await prisma.category.findMany({
    where: {
      OR: [
        { slug: { startsWith: CUSTOM_THREAD_ROLE_PREFIX } },
        { slug: { startsWith: CUSTOM_FLAG_ROLE_PREFIX } },
      ],
      ...(opts.includeInactive ? {} : { isActive: true }),
    },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
  });
  return rows.filter((r) => isCustomRoleSlug(r.slug));
}

/**
 * Create a role an admin can hand out manually.
 *   withThread=true  → gets its own daily regear thread (slug `role-…`)
 *   withThread=false → roster flag only (slug `flag-…`), e.g. for tier eligibility
 */
export async function createCustomRole(args: {
  name: string;
  withThread: boolean;
}): Promise<Category> {
  await ensureCategoriesSeeded();
  const name = args.name.trim().replace(/\s+/g, " ");
  if (name.length < 2) {
    throw new CustomRoleError(400, "Role name must be at least 2 characters.");
  }
  if (name.length > MAX_CUSTOM_ROLE_NAME_LENGTH) {
    throw new CustomRoleError(
      400,
      `Role name must be at most ${MAX_CUSTOM_ROLE_NAME_LENGTH} characters.`,
    );
  }
  const base = slugifyRoleName(name);
  if (!base) {
    throw new CustomRoleError(
      400,
      "Role name needs at least one letter or number.",
    );
  }

  // Active names are unique across built-in and custom roles, case-insensitively.
  const clash = await prisma.category.findFirst({
    where: { name: { equals: name, mode: "insensitive" }, isActive: true },
    select: { id: true },
  });
  if (clash) {
    throw new CustomRoleError(409, `A role named "${name}" already exists.`);
  }

  const prefix = args.withThread
    ? CUSTOM_THREAD_ROLE_PREFIX
    : CUSTOM_FLAG_ROLE_PREFIX;
  let slug = `${prefix}${base}`;
  for (let n = 2; await prisma.category.findUnique({ where: { slug } }); n += 1) {
    slug = `${prefix}${base}-${n}`;
  }

  // Custom roles sort after every built-in one.
  const last = await prisma.category.findFirst({
    orderBy: { sortOrder: "desc" },
    select: { sortOrder: true },
  });
  const sortOrder = Math.max(1000, (last?.sortOrder ?? 0) + 1);

  try {
    return await prisma.category.create({
      data: {
        slug,
        name,
        description: args.withThread
          ? "Custom role with its own daily regear thread."
          : "Custom roster flag — no daily thread.",
        sortOrder,
        isActive: true,
      },
    });
  } catch (err) {
    if (isUniqueViolation(err)) {
      throw new CustomRoleError(409, "That role already exists. Try again.");
    }
    throw err;
  }
}

/**
 * Retire a custom role. Threads and submissions already filed under it are
 * kept (threads are FK-restricted), so this hides the role instead of
 * deleting the row, and takes it away from everyone who held it.
 */
export async function archiveCustomRole(id: string): Promise<Category> {
  const role = await prisma.category.findUnique({ where: { id } });
  if (!role || !isCustomRoleSlug(role.slug)) {
    throw new CustomRoleError(404, "Custom role not found.");
  }
  await prisma.userCategoryAccess.deleteMany({ where: { categoryId: id } });
  return prisma.category.update({
    where: { id },
    data: { isActive: false },
  });
}

/** Re-export Prisma error helper for callers that want to catch unique-violation. */
export function isUniqueViolation(err: unknown): boolean {
  return (
    err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002"
  );
}

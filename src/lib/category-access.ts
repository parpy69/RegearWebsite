import type { Category, UserRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ensureCategoriesSeeded, listThreadCategories } from "@/lib/categories";
import { categoryHasThreads } from "@/lib/category-seeds";
import { hasAtLeastRole, type Role } from "@/lib/permissions";

/** Officers+ see every category thread regardless of assigned access. */
export function bypassesCategoryAccess(role: Role | UserRole): boolean {
  return hasAtLeastRole(role, "OFFICER");
}

/** Category ids the user is explicitly assigned. Empty if none. */
export async function getUserCategoryIds(userId: string): Promise<string[]> {
  const rows = await prisma.userCategoryAccess.findMany({
    where: { userId },
    select: { categoryId: true },
  });
  return rows.map((r) => r.categoryId);
}

export async function getUserCategorySlugs(userId: string): Promise<string[]> {
  const rows = await prisma.userCategoryAccess.findMany({
    where: { userId },
    select: { category: { select: { slug: true } } },
  });
  return rows.map((r) => r.category.slug);
}

/**
 * Thread categories visible on /regear for this actor.
 * OFFICER+ → all thread categories. MEMBER → only assigned thread ones.
 * Roster-only flags (T10 regear) are never listed here.
 */
export async function listCategoriesForUser(args: {
  userId: string;
  role: Role | UserRole;
}): Promise<Category[]> {
  if (bypassesCategoryAccess(args.role)) {
    return listThreadCategories();
  }
  await ensureCategoriesSeeded();
  const rows = await prisma.category.findMany({
    where: {
      isActive: true,
      userAccess: { some: { userId: args.userId } },
    },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
  });
  return rows.filter((c) => categoryHasThreads(c.slug));
}

export async function userCanAccessCategory(args: {
  userId: string;
  role: Role | UserRole;
  categoryId: string;
}): Promise<boolean> {
  if (bypassesCategoryAccess(args.role)) return true;
  const row = await prisma.userCategoryAccess.findUnique({
    where: {
      userId_categoryId: {
        userId: args.userId,
        categoryId: args.categoryId,
      },
    },
    select: { id: true },
  });
  return Boolean(row);
}

export async function userCanAccessCategorySlug(args: {
  userId: string;
  role: Role | UserRole;
  categorySlug: string;
}): Promise<boolean> {
  if (bypassesCategoryAccess(args.role)) return true;
  await ensureCategoriesSeeded();
  const category = await prisma.category.findUnique({
    where: { slug: args.categorySlug },
    select: { id: true },
  });
  if (!category) return false;
  return userCanAccessCategory({
    userId: args.userId,
    role: args.role,
    categoryId: category.id,
  });
}

/**
 * Replace a user's category access with the given category ids.
 * Returns the slugs that were applied (validated against known categories).
 */
export async function setUserCategoryAccess(args: {
  userId: string;
  categoryIds: string[];
}): Promise<{ categoryIds: string[]; slugs: string[] }> {
  await ensureCategoriesSeeded();
  const uniqueIds = Array.from(new Set(args.categoryIds));

  const valid = await prisma.category.findMany({
    where: { id: { in: uniqueIds }, isActive: true },
    select: { id: true, slug: true },
  });
  if (valid.length !== uniqueIds.length) {
    throw new CategoryAccessError("One or more category ids are invalid");
  }

  await prisma.$transaction(async (tx) => {
    await tx.userCategoryAccess.deleteMany({ where: { userId: args.userId } });
    if (valid.length > 0) {
      await tx.userCategoryAccess.createMany({
        data: valid.map((c) => ({
          userId: args.userId,
          categoryId: c.id,
        })),
      });
    }
  });

  return {
    categoryIds: valid.map((c) => c.id),
    slugs: valid.map((c) => c.slug),
  };
}

export class CategoryAccessError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CategoryAccessError";
  }
}

/**
 * Admin-defined regear eligibility (tier ceiling + per-item tiers) for roles
 * and individual players. Persistence for the `TierEligibility` table; the
 * pure tier maths lives in `item-tier-locks.ts`.
 *
 * The table is new. Until `prisma db push` has been run against the database
 * the reads below treat it as "no rules" so the rest of the site keeps
 * working; the write paths surface a clear error instead.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { MAX_ITEM_TIER, MIN_ITEM_TIER } from "@/lib/item-tiers";
import {
  itemLockKey,
  NO_TIER_ELIGIBILITY,
  type TierEligibilityGrants,
} from "@/lib/item-tier-locks";

/** Tier ceilings an admin can grant. 10 = up to T10, 11 = everything. */
export const CEILING_OPTIONS = [10, 11] as const;
export const MAX_ELIGIBILITY_ITEMS = 60;

export type EligibilityScope =
  | { type: "role"; categoryId: string }
  | { type: "user"; userId: string };

export interface EligibilityItemRule {
  itemId: string;
  name: string;
  tiers: number[];
}

export interface EligibilityRules {
  ceiling: number | null;
  items: EligibilityItemRule[];
}

export class EligibilityError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "EligibilityError";
    this.status = status;
  }
}

/** True when the `TierEligibility` table / its columns don't exist yet. */
export function isEligibilityTableMissing(err: unknown): boolean {
  return (
    err instanceof Prisma.PrismaClientKnownRequestError &&
    (err.code === "P2021" || err.code === "P2022")
  );
}

const MISSING_TABLE_MESSAGE =
  "Eligibility rules need a one-time database update. Run `npm run db:push` against the production database, then try again.";

function scopeWhere(scope: EligibilityScope): Prisma.TierEligibilityWhereInput {
  return scope.type === "role"
    ? { categoryId: scope.categoryId }
    : { userId: scope.userId };
}

// -----------------------------------------------------------------------------
// Read: what rules does this role / player have (admin editor)
// -----------------------------------------------------------------------------

export async function getEligibilityRules(
  scope: EligibilityScope,
): Promise<EligibilityRules> {
  let rows;
  try {
    rows = await prisma.tierEligibility.findMany({
      where: scopeWhere(scope),
      include: { item: { select: { id: true, name: true } } },
      orderBy: { createdAt: "asc" },
    });
  } catch (err) {
    if (isEligibilityTableMissing(err)) {
      throw new EligibilityError(503, MISSING_TABLE_MESSAGE);
    }
    throw err;
  }

  let ceiling: number | null = null;
  const items: EligibilityItemRule[] = [];
  for (const r of rows) {
    if (r.itemId == null) {
      if (r.maxTier != null) ceiling = Math.max(ceiling ?? 0, r.maxTier);
    } else if (r.item) {
      items.push({
        itemId: r.item.id,
        name: r.item.name,
        tiers: [...r.tiers].sort((a, b) => b - a),
      });
    }
  }
  return { ceiling, items };
}

// -----------------------------------------------------------------------------
// Write: replace the whole rule set for a role / player
// -----------------------------------------------------------------------------

export async function setEligibilityRules(
  scope: EligibilityScope,
  input: {
    ceiling: number | null;
    items: { itemId: string; tiers: number[] }[];
  },
): Promise<EligibilityRules> {
  if (
    input.ceiling != null &&
    !(CEILING_OPTIONS as readonly number[]).includes(input.ceiling)
  ) {
    throw new EligibilityError(400, "Tier ceiling must be T10 or T11.");
  }

  // One row per item, tiers de-duplicated and kept inside the guild range.
  const byItem = new Map<string, Set<number>>();
  for (const it of input.items) {
    const set = byItem.get(it.itemId) ?? new Set<number>();
    for (const t of it.tiers) {
      if (!Number.isInteger(t) || t < MIN_ITEM_TIER || t > MAX_ITEM_TIER) {
        throw new EligibilityError(
          400,
          `Tiers must be between T${MIN_ITEM_TIER} and T${MAX_ITEM_TIER}.`,
        );
      }
      set.add(t);
    }
    byItem.set(it.itemId, set);
  }
  for (const [itemId, set] of byItem) {
    if (set.size === 0) byItem.delete(itemId);
  }
  if (byItem.size > MAX_ELIGIBILITY_ITEMS) {
    throw new EligibilityError(
      400,
      `Too many items (max ${MAX_ELIGIBILITY_ITEMS}).`,
    );
  }

  const itemIds = [...byItem.keys()];
  if (itemIds.length > 0) {
    const found = await prisma.item.count({ where: { id: { in: itemIds } } });
    if (found !== itemIds.length) {
      throw new EligibilityError(400, "One or more items don't exist.");
    }
  }

  if (scope.type === "role") {
    const role = await prisma.category.findUnique({
      where: { id: scope.categoryId },
      select: { id: true, isActive: true },
    });
    if (!role || !role.isActive) {
      throw new EligibilityError(404, "Role not found.");
    }
  } else {
    const user = await prisma.user.findUnique({
      where: { id: scope.userId },
      select: { id: true },
    });
    if (!user) throw new EligibilityError(404, "User not found.");
  }

  const owner =
    scope.type === "role"
      ? { categoryId: scope.categoryId }
      : { userId: scope.userId };

  // Sequential writes — Neon/PgBouncer kills `$transaction(async …)`.
  try {
    await prisma.tierEligibility.deleteMany({ where: scopeWhere(scope) });
    const data: Prisma.TierEligibilityCreateManyInput[] = [];
    if (input.ceiling != null) {
      data.push({ ...owner, maxTier: input.ceiling, tiers: [] });
    }
    for (const [itemId, tiers] of byItem) {
      data.push({
        ...owner,
        itemId,
        tiers: [...tiers].sort((a, b) => b - a),
      });
    }
    if (data.length > 0) {
      await prisma.tierEligibility.createMany({ data });
    }
  } catch (err) {
    if (isEligibilityTableMissing(err)) {
      throw new EligibilityError(503, MISSING_TABLE_MESSAGE);
    }
    throw err;
  }

  return getEligibilityRules(scope);
}

/** Drop a role's rules (used when the role is retired). Never throws. */
export async function clearRoleEligibility(categoryId: string): Promise<void> {
  try {
    await prisma.tierEligibility.deleteMany({ where: { categoryId } });
  } catch (err) {
    if (!isEligibilityTableMissing(err)) throw err;
  }
}

// -----------------------------------------------------------------------------
// Read: effective eligibility for one player (submission checks + UI)
// -----------------------------------------------------------------------------

/**
 * A player's own rules plus the rules of every role they currently hold,
 * flattened into what the tier-lock maths needs. Returns "no extra
 * eligibility" if the table hasn't been created yet.
 */
export async function getEligibilityForUser(
  userId: string,
): Promise<TierEligibilityGrants> {
  let rows;
  try {
    rows = await prisma.tierEligibility.findMany({
      where: {
        OR: [
          { userId },
          {
            category: {
              isActive: true,
              userAccess: { some: { userId } },
            },
          },
        ],
      },
      select: {
        maxTier: true,
        tiers: true,
        item: { select: { name: true } },
      },
    });
  } catch (err) {
    if (isEligibilityTableMissing(err)) return NO_TIER_ELIGIBILITY;
    throw err;
  }

  let ceiling: number | null = null;
  const itemGrants: Record<string, number[]> = {};
  for (const r of rows) {
    if (!r.item) {
      if (r.maxTier != null) ceiling = Math.max(ceiling ?? 0, r.maxTier);
      continue;
    }
    const key = itemLockKey(r.item.name);
    itemGrants[key] = Array.from(
      new Set([...(itemGrants[key] ?? []), ...r.tiers]),
    ).sort((a, b) => b - a);
  }
  return { ceiling, itemGrants };
}

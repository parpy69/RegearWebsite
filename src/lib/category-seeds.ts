/**
 * Edge-safe category catalog — pure data, no Prisma imports.
 *
 * Split out from `categories.ts` so it can be imported from middleware
 * (which runs on the edge runtime and cannot pull in `@prisma/client`).
 * `categories.ts` re-exports these values so app code can continue to
 * import everything from a single place.
 */

export interface CategorySeed {
  slug: string;
  name: string;
  description: string;
  /** Theme token accent — used when `color` is not set. */
  accent: "primary" | "accent" | "success" | "warning" | "destructive";
  /** Optional hex override for the category card on /regear. */
  color?: string;
  /**
   * When false, this is a roster flag only (e.g. T10 regear approval) —
   * no daily regear thread / tally / queue. Defaults to true.
   */
  hasThreads?: boolean;
  /**
   * When true, every ACTIVE member can open and post — no combat-role
   * assignment required. Hidden from the Users combat-role chips.
   */
  openToAll?: boolean;
}

/** Roster flag: approved for T10 regears. No daily thread. */
export const T10_REGEAR_SLUG = "t10-regear";

/** Open daily thread — no combat-role assignment required. */
export const GUCCI_REGEARS_SLUG = "gucci-regears";

export const CATEGORY_SEEDS: readonly CategorySeed[] = [
  {
    slug: "tank",
    name: "Tank",
    description: "Frontline. Heavy plate, taunts, engage tools.",
    accent: "primary",
    color: "#3b82f6",
  },
  {
    slug: "dps",
    name: "DPS",
    description: "Damage dealers — melee bruisers and ranged carries.",
    accent: "destructive",
  },
  {
    slug: "healer",
    name: "Healer",
    description: "Cleric, druid, and holy staff line — keeping the ball alive.",
    accent: "success",
  },
  {
    slug: "support",
    name: "Support",
    description: "Utility, CC, and buffs. Locus, silences, defensive shouts.",
    accent: "accent",
  },
  {
    slug: "runho-bs",
    name: "Runho BS",
    description: "Runho battle squad kit.",
    accent: "warning",
  },
  {
    slug: "rookie-bs",
    name: "Rookie BS",
    description: "Rookie battle squad kit — entry-level ZVZ gear.",
    accent: "warning",
  },
  {
    slug: "akorthus-bs",
    name: "Akorthus BS",
    description: "Akorthus battle squad kit.",
    accent: "warning",
  },
  {
    slug: GUCCI_REGEARS_SLUG,
    name: "Gucci Regears",
    description: "Open thread — every member can post.",
    accent: "success",
    color: "#8b5cf6",
    openToAll: true,
  },
  {
    slug: T10_REGEAR_SLUG,
    name: "T10 regear",
    description:
      "Approved for T10 regears. Roster flag only — no daily thread.",
    accent: "primary",
    hasThreads: false,
  },
] as const;

const BY_SLUG = new Map(CATEGORY_SEEDS.map((c) => [c.slug, c]));

export function getCategorySeed(slug: string): CategorySeed | undefined {
  return BY_SLUG.get(slug);
}

export function isKnownCategorySlug(slug: string): boolean {
  return BY_SLUG.has(slug);
}

/** True when this category has daily regear threads (not roster-only flags). */
export function categoryHasThreads(slug: string): boolean {
  const seed = BY_SLUG.get(slug);
  if (!seed) return false;
  return seed.hasThreads !== false;
}

/** Known slug that is allowed on /regear/<slug>/… routes. */
export function isThreadCategorySlug(slug: string): boolean {
  return categoryHasThreads(slug);
}

export const THREAD_CATEGORY_SEEDS: readonly CategorySeed[] =
  CATEGORY_SEEDS.filter((c) => c.hasThreads !== false);

export function categoryIsOpenToAll(slug: string): boolean {
  return getCategorySeed(slug)?.openToAll === true;
}

/** Combat-role / roster chips on Users — not open-to-all threads. */
export function isAssignableCategorySlug(slug: string): boolean {
  return isKnownCategorySlug(slug) && !categoryIsOpenToAll(slug);
}

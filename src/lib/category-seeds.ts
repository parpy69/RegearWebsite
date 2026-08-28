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
}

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
    color: "#73435f",
  },
  {
    slug: "rookie-bs",
    name: "Rookie BS",
    description: "Rookie battle squad kit — entry-level ZVZ gear.",
    accent: "primary",
    color: "#73435f",
  },
  {
    slug: "akorthus-bs",
    name: "Akorthus BS",
    description: "Akorthus battle squad kit.",
    accent: "accent",
    color: "#73435f",
  },
] as const;

const BY_SLUG = new Map(CATEGORY_SEEDS.map((c) => [c.slug, c]));

export function getCategorySeed(slug: string): CategorySeed | undefined {
  return BY_SLUG.get(slug);
}

export function isKnownCategorySlug(slug: string): boolean {
  return BY_SLUG.has(slug);
}

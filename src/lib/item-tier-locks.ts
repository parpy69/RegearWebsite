/**
 * Per-item allowed regear tiers. Client picker + server create/update
 * both read this so members can't POST a T10 Heavy Mace around the UI.
 */
import { DEFAULT_ITEM_TIER, ITEM_TIER_OPTIONS } from "@/lib/item-tiers";
import { GUCCI_REGEARS_SLUG, T10_REGEAR_SLUG } from "@/lib/category-seeds";

export const RUNHO_BS_SLUG = "runho-bs";
export const ROOKIE_BS_SLUG = "rookie-bs";
export const AKORTHUS_BS_SLUG = "akorthus-bs";

export interface ItemTierLockOptions {
  /**
   * Runho / Rookie BS roster (or posting on those threads):
   * shoes T8–T9, Incubus Mace T7–T8.
   */
  allowBsShoeTiers?: boolean;
  /**
   * Gucci Return thread — every item can use T7–T11 unless a Gucci lock
   * exists, and the T10 roster gate does not apply.
   */
  unlockAllTiers?: boolean;
  /** Daily thread slug — used for per-item Gucci overrides. */
  threadSlug?: string;
  /** Submitter has the T10 regear roster flag. Required to pick T10/T11. */
  hasT10Regear?: boolean;
  /** Akorthus BS roster: T11 Brimstone only, no other T10/T11. */
  hasBrimstoneT11?: boolean;
  /** ADMIN/OWNER edit — can still set T10/T11 without the roster flag. */
  bypassT10Lock?: boolean;
  /** `Item.allowedTiers`: tiers set when an admin added the item on the site. */
  itemTiers?: readonly number[];
  /** Admin-defined eligibility (roles / players) — see `TierEligibility`. */
  eligibility?: TierEligibilityGrants;
}

/**
 * Admin-defined regear eligibility for one player (their own rules plus those
 * of every role they hold). Plain JSON so it can be passed to client components.
 */
export interface TierEligibilityGrants {
  /** Highest tier unlocked by a tier-ceiling rule: 10, 11, or null for none. */
  ceiling: number | null;
  /** `itemLockKey(item name)` → extra tiers allowed for that item. */
  itemGrants: Record<string, number[]>;
}

export const NO_TIER_ELIGIBILITY: TierEligibilityGrants = {
  ceiling: null,
  itemGrants: {},
};

function lockKey(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLowerCase();
}

/** Normalised item-name key used by `TierEligibilityGrants.itemGrants`. */
export const itemLockKey = lockKey;

const T7 = [7] as const;
const T7_T8 = [8, 7] as const;
const T8 = [8] as const;
const T9 = [9] as const;
const T8_T9 = [9, 8] as const;
const T10 = [10] as const;
const T9_T10 = [10, 9] as const;
const T9_T10_T11 = [11, 10, 9] as const;

const LOCKS = new Map<string, readonly number[]>();

function add(tiers: readonly number[], names: readonly string[]): void {
  for (const name of names) LOCKS.set(lockKey(name), tiers);
}

add(T7, [
  "BMS",
  "Black Monk Staff",
  "Black Monk Stave",
  "Staff of Balance",
  "Hoarfrost",
  "Icicle",
  "Incubus Mace",
]);

add(T8, [
  "1H Mace",
  "Heavy Mace",
  "Bedrock",
  "Great Arcane",
  "Earthrune",
  "1H Hammer",
  "1H Arcane",
  "Dreadstorm",
  "Camlan",
  "Morningstar",
  "Grovekeeper",
  "TrueBolt Hammer",
  "Great Hammer",
  "HOJ",
  "Forgehammer",
  "Polehammer",
  "Oathkeeper",
  "Locus",
  "Carving",
  "Glaive",
  "Spirithunter",
  "Iron Clad",
  "Soulscythe",
  "Grailseeker",
  "Rootbound",
  "Primal Staff",
  "Stillgaze Staff",
  "Wild Staff",
  "1H Nature",
  "Blight Staff",
  "Rampant Staff",
  "Forgebark Staff",
  "Infernal Staff",
  "Great Holy Staff",
  "Redemption Staff",
  "Fallen Staff",
  "Hallowfall",
  "Exalted Staff",
  "Enigmatic",
  "Occult",
  "Evensong",
  "Unbreakable Ward",
  "Blueflame Torch",
  "Shadowcaller",
  "Lifecurse",
  "Damnation",
  "Rotcaller",
  "Timelocked Grimoire",
  "Mistwalker Jacket",
  "Feyscale Hat",
  "Royal Cowl",
]);

/** T8 locked for everyone except Runho/Rookie BS (those get T8–T9). */
export const BS_SHOE_TIER_ITEMS = [
  "Mistwalker Shoes",
  "Shoe of Tenacity",
  "Hellion Shoes",
  "Royal Shoes",
  "Stalker Shoes",
  "Hunter Shoes",
  "Mercenary Shoes",
  "Boots of Valor",
  "Duskweaver Boots",
  "Judicator Boots",
  "Graveguard Boots",
  "Guardian Boots",
  "Cleric Sandals",
  "Scholar Sandals",
  "Mage Sandals",
  "Royal Sandals",
  "Druid Sandals",
  "Feyscale Sandals",
  "Purity Sandals",
  "Cultist Sandals",
] as const;

add(T8, BS_SHOE_TIER_ITEMS);

add(T9, [
  "Mistcaller",
  "Leering Cane",
  "Facebreaker",
  "Sarco Shield",
  "Cryptcandle",
  "Celestial Censer",
  "Muisak",
  "Eye of Secret",
  "Jacket of Tenacity",
  "Hellion Jacket",
  "Assassin Jacket",
  "Hunter Jacket",
  "Mercenary Jacket",
  "Stalker Jacket",
  "Soldier Armor",
  "Scholar Robe",
  "Cleric Robe",
  "Druid Robe",
  "Cultist Robe",
]);

add(T8_T9, [
  "Druid Cowl",
  "Hellion Hood",
  "Assassin Hood",
  "Dragonslayer Hood",
  "Dragon Slayer Hood",
  "Guardian Helmet",
  "Soldier Helmet",
  "Demon Helmet",
  "Mercenary Hood",
  "Mistwalker Hood",
  "Stalker Hood",
  "Royal Hood",
  "Tenacity Hood",
  "Judicator Helmet",
  "Knight Helmet",
  "Scholar Cowl",
  "Cleric Cowl",
  "Mage Cowl",
  "Cowl of Purity",
  "Royal Jacket",
  "Dragonslayer Jacket",
  "Dragon Slayer Jacket",
  "Royal Armor",
  "Royal Robe",
  "Feyscale Robe",
]);

add(T9_T10, [
  "Duskweaver Armor",
  "Judicator Armor",
  "Armor of Valor",
  "Demon Armor",
  "Guardian Armor",
  "Knight Armor",
  "Astral Aegis Shield",
  "Aegis Shield",
  "Caitiff Shield",
  "Mage Robe",
  "Robe of Purity",
  "Fist of Ava",
  "Ravenstrike",
  "Hellfire Hands",
  "Ursine Maulers",
  "Spiked Gauntlet",
  "BattleBracer",
  "Blazing",
  "Dawnsong",
  "Flamewalker Staff",
  "Wildfire Staff",
  "Wildfire",
  "Witchwork",
  "Permafrost",
  "Astral Staff",
  "Siegebow",
  "Weeping",
  "Heavy Crossbow",
  "Bloodletter",
  "Demonfang",
  "Bridled Fury",
  "Wailing Bow",
  "Longbow",
  "Badon",
  "Mistpiercer",
  "Bearpaws",
  "Carioncaller",
  "Halberd",
  "Galatine Pair",
  "Kingmaker",
  "Infinity Blade",
  "Clarent Blade",
  "Heron Spear",
  "Daybreaker",
  "Riftglaive",
  "Quarterstaff",
  "Infernal Scythe",
  "Lightcaller",
  "Realmbreaker",
  "Energy Shaper",
  "Great Frost Staff",
]);

add(T9_T10_T11, ["Brimstone"]);

/** Wins over Gucci's global T7–T11 unlock. */
const GUCCI_LOCKS = new Map<string, readonly number[]>();
function addGucci(tiers: readonly number[], names: readonly string[]): void {
  for (const name of names) GUCCI_LOCKS.set(lockKey(name), tiers);
}
addGucci(T10, ["Dragonslayer Jacket", "Dragon Slayer Jacket"]);

/** DPS thread — jacket itself is T9 (any DPS submitter). */
const DPS_LOCKS = new Map<string, readonly number[]>();
for (const name of ["Dragonslayer Jacket", "Dragon Slayer Jacket"]) {
  DPS_LOCKS.set(lockKey(name), T9);
}

const BS_SHOE_KEYS = new Set(BS_SHOE_TIER_ITEMS.map(lockKey));
const BS_INCUBUS_KEYS = new Set(["incubus mace"]);

export function hasBsShoeTierException(
  categorySlugs: readonly string[],
  threadSlug?: string,
): boolean {
  if (threadSlug === RUNHO_BS_SLUG || threadSlug === ROOKIE_BS_SLUG)
    return true;
  return categorySlugs.some((s) => s === RUNHO_BS_SLUG || s === ROOKIE_BS_SLUG);
}

const T10_ACCESS_SLUGS = new Set([
  T10_REGEAR_SLUG,
  RUNHO_BS_SLUG,
  ROOKIE_BS_SLUG,
  AKORTHUS_BS_SLUG,
]);

/** T10/T11 picks: T10 approved roster, or Runho / Rookie / Akorthus BS roster. */
export function hasT10TierAccess(categorySlugs: readonly string[]): boolean {
  return categorySlugs.some((s) => T10_ACCESS_SLUGS.has(s));
}

export function hasBrimstoneT11Access(
  categorySlugs: readonly string[],
): boolean {
  return categorySlugs.includes(AKORTHUS_BS_SLUG);
}

export function unlocksAllItemTiers(threadSlug?: string): boolean {
  return threadSlug === GUCCI_REGEARS_SLUG;
}

/** ADMIN / OWNER can set any guild tier when editing a ticket. Players cannot. */
export function actorUnlocksAllItemTiers(role?: string | null): boolean {
  return role === "ADMIN" || role === "OWNER";
}

/** High → low, same order as the dropdown. */
const BRIMSTONE_KEYS = new Set(["brimstone"]);

/** Sub-T10 tiers that still need the T10 roster (everyone else stays lower). */
const T10_ROSTER_ONLY_TIERS = new Map<string, readonly number[]>([
  [lockKey("Royal Armor"), [9]],
  [lockKey("Royal Robe"), [9]],
  [lockKey("Royal Jacket"), [9]],
  [lockKey("Feyscale Robe"), [9]],
]);

function applyT10RosterGate(
  key: string,
  allowed: readonly number[],
  {
    hasT10Regear = false,
    hasBrimstoneT11 = false,
    bypassT10Lock = false,
    unlockAllTiers = false,
    eligibility,
  }: ItemTierLockOptions,
): readonly number[] {
  // Gucci Return: anyone on that thread can pick T10/T11.
  if (bypassT10Lock || hasT10Regear || unlockAllTiers) return allowed;
  // Admin-defined tier ceiling: 11 behaves like the T10 roster; 10 stops at T10.
  const ceiling = eligibility?.ceiling ?? null;
  if (ceiling != null && ceiling >= 11) return allowed;
  const rosterOnly = T10_ROSTER_ONLY_TIERS.get(key) ?? [];
  if (ceiling != null && ceiling >= 10) {
    return allowed.filter(
      (t) => t <= 10 || (hasBrimstoneT11 && t === 11 && BRIMSTONE_KEYS.has(key)),
    );
  }
  if (hasBrimstoneT11 && BRIMSTONE_KEYS.has(key)) {
    return allowed.filter((t) => t < 10 || t === 11);
  }
  return allowed.filter((t) => t < 10 && !rosterOnly.includes(t));
}

/** Tiers an admin granted for this exact item (roles + player), if any. */
function withItemGrants(
  key: string,
  allowed: readonly number[],
  eligibility: TierEligibilityGrants | undefined,
): readonly number[] {
  const extra = eligibility?.itemGrants[key];
  if (!extra || extra.length === 0) return allowed;
  return Array.from(new Set([...allowed, ...extra])).sort((a, b) => b - a);
}

export function allowedTiersForItem(
  name: string,
  opts: ItemTierLockOptions = {},
): readonly number[] {
  const { allowBsShoeTiers = false, unlockAllTiers = false, threadSlug } = opts;
  const key = lockKey(name);
  const gucciLock = GUCCI_LOCKS.get(key);
  let allowed: readonly number[];
  if (gucciLock && threadSlug === GUCCI_REGEARS_SLUG) {
    allowed = gucciLock;
  } else {
    const dpsLock = DPS_LOCKS.get(key);
    if (dpsLock && threadSlug === "dps") {
      allowed = dpsLock;
    } else if (unlockAllTiers) {
      allowed = ITEM_TIER_OPTIONS;
    } else if (allowBsShoeTiers && BS_SHOE_KEYS.has(key)) {
      allowed = T8_T9;
    } else if (allowBsShoeTiers && BS_INCUBUS_KEYS.has(key)) {
      allowed = T7_T8;
    } else {
      allowed =
        LOCKS.get(key) ??
        (opts.itemTiers?.length
          ? [...opts.itemTiers].sort((a, b) => b - a)
          : ITEM_TIER_OPTIONS);
    }
  }
  return withItemGrants(
    key,
    applyT10RosterGate(key, allowed, opts),
    opts.eligibility,
  );
}

export function isItemTierLockedToOne(
  name: string,
  opts?: ItemTierLockOptions,
): boolean {
  return allowedTiersForItem(name, opts).length === 1;
}

/** Prefer current / T8 when still legal, else the lowest allowed tier. */
export function snapItemTier(
  allowed: readonly number[],
  preferred?: number,
): number {
  if (allowed.length === 0) return preferred ?? DEFAULT_ITEM_TIER;
  if (preferred != null && allowed.includes(preferred)) return preferred;
  if (allowed.includes(DEFAULT_ITEM_TIER)) return DEFAULT_ITEM_TIER;
  return Math.min(...allowed);
}

export function formatAllowedTiers(allowed: readonly number[]): string {
  return [...allowed]
    .sort((a, b) => a - b)
    .map((t) => `T${t}`)
    .join(", ");
}

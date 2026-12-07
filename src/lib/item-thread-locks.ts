/**
 * Some catalog items are only legal on certain daily threads.
 * Unlisted items stay available everywhere.
 */
import { GUCCI_REGEARS_SLUG } from "@/lib/category-seeds";

export const RUNHO_BS_SLUG = "runho-bs";
export const ROOKIE_BS_SLUG = "rookie-bs";
export const AKORTHUS_BS_SLUG = "akorthus-bs";
export const SANKAI_BS_SLUG = "sankai-bs";
export const TANK_SLUG = "tank";
export const DPS_SLUG = "dps";

const BATTLE_SQUAD_AND_GUCCI = [
  RUNHO_BS_SLUG,
  ROOKIE_BS_SLUG,
  AKORTHUS_BS_SLUG,
  GUCCI_REGEARS_SLUG,
] as const;

const DRAGONSLAYER_JACKET_THREADS = [
  ...BATTLE_SQUAD_AND_GUCCI,
  DPS_SLUG,
] as const;

function lockKey(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLowerCase();
}

const THREAD_LOCKS = new Map<string, readonly string[]>();

function restrictTo(slugs: readonly string[], names: readonly string[]): void {
  for (const name of names) THREAD_LOCKS.set(lockKey(name), slugs);
}

restrictTo(DRAGONSLAYER_JACKET_THREADS, [
  "Dragonslayer Jacket",
  "Dragon Slayer Jacket",
]);

restrictTo([TANK_SLUG], [
  "Dragonslayer Hood",
  "Dragon Slayer Hood",
]);

const THREAD_LABEL: Record<string, string> = {
  [TANK_SLUG]: "Tank",
  [DPS_SLUG]: "DPS",
  [RUNHO_BS_SLUG]: "Runho BS",
  [ROOKIE_BS_SLUG]: "Rookie BS",
  [AKORTHUS_BS_SLUG]: "Akorthus BS",
  [SANKAI_BS_SLUG]: "Sankai BS",
  [GUCCI_REGEARS_SLUG]: "Gucci Return",
};

export interface ItemThreadAccessOpts {
  /** Kept so callers can pass roster flags without changing signatures. */
  hasT10?: boolean;
}

/** Unrestricted items are always allowed. Restricted ones need a matching thread. */
export function itemAllowedOnThread(
  itemName: string,
  threadSlug: string,
  _opts: ItemThreadAccessOpts = {},
): boolean {
  // Sankai BS may pick any catalog item (tier rules still apply separately).
  if (threadSlug === SANKAI_BS_SLUG) return true;
  const allowed = THREAD_LOCKS.get(lockKey(itemName));
  if (!allowed) return true;
  return allowed.includes(threadSlug);
}

/**
 * Search hide: restricted items stay out unless the picker is on a legal thread.
 * Missing/unknown thread → hide (don't leak onto Tank/DPS/etc.).
 */
export function itemVisibleInSearch(
  itemName: string,
  threadSlug?: string,
  opts: ItemThreadAccessOpts = {},
): boolean {
  const allowed = THREAD_LOCKS.get(lockKey(itemName));
  if (!allowed) return true;
  if (!threadSlug) return false;
  return itemAllowedOnThread(itemName, threadSlug, opts);
}

export function formatItemThreadRestriction(
  itemName: string,
  _threadSlug?: string,
): string {
  const allowed = THREAD_LOCKS.get(lockKey(itemName));
  if (!allowed || allowed.length === 0) {
    return `${itemName} is not available on this thread.`;
  }
  const labels = allowed.map((s) => THREAD_LABEL[s] ?? s);
  return `${itemName} is only available on ${labels.join(", ")}.`;
}

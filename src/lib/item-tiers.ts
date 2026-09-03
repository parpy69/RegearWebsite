/**
 * Guild regear item tiers. Single source for the Lost Items dropdown
 * and submission validation — keep these in lockstep.
 *
 * T7 is flat tier; T8+ covers base and enchant tiers.
 */
export const MIN_ITEM_TIER = 7;
export const MAX_ITEM_TIER = 11;
export const DEFAULT_ITEM_TIER = 8;

/** High → low so the default (T8) sits near the top of the select. */
export const ITEM_TIER_OPTIONS = [11, 10, 9, 8, 7] as const;

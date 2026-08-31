/** Stable key for a dropped tally row (item + tier). */
export type DropKey = `${string}#${number}`;

export function dropKey(itemId: string, tier: number): DropKey {
  return `${itemId}#${tier}`;
}

export const TALLY_DROP_BOARD_REFRESH = "tally-drop-board:refresh";

export interface TallyDropNoticeCard {
  id: string;
  categoryName: string;
  categorySlug: string;
  rangeKey: string;
  rangeLabel: string;
  itemCount: number;
  postedAt: string;
  postedByName: string;
  href: string;
}

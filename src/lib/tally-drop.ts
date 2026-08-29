/** Stable key for a dropped tally row (item + tier). */
export type DropKey = `${string}#${number}`;

export function dropKey(itemId: string, tier: number): DropKey {
  return `${itemId}#${tier}`;
}

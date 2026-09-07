/**
 * Officer-facing gear order on submission cards:
 * weapon → offhand → helm → chest → boots. Unknown slots sink to the end.
 */
const SLOT_RANK: Record<string, number> = {
  mainhand: 0,
  offhand: 1,
  head: 2,
  chest: 3,
  shoes: 4,
  cape: 5,
  bag: 6,
  mount: 7,
  food: 8,
  potion: 9,
};

export function slotRank(slot: string | null | undefined): number {
  if (!slot) return 99;
  return SLOT_RANK[slot] ?? 50;
}

export function sortItemsByGearSlot<
  T extends { tier: number; item: { name: string; slot: string | null } },
>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => {
    const bySlot = slotRank(a.item.slot) - slotRank(b.item.slot);
    if (bySlot !== 0) return bySlot;
    return a.item.name.localeCompare(b.item.name) || a.tier - b.tier;
  });
}

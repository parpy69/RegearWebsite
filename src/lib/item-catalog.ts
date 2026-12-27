import { prisma } from "@/lib/prisma";
import { isValidItemName, normalizeItemName } from "@/lib/items";
import { MAX_ITEM_TIER, MIN_ITEM_TIER } from "@/lib/item-tiers";
import {
  buildStockNameIndex,
  parseStockLog,
  stockNameKey,
} from "@/lib/stock-log-parse";
import { NEW_ITEM_GROUPS, stockGroupOf } from "@/lib/stock-groups";

/** Admin add / remove for the regear item list (Guild Inventory page). */

export interface CatalogItem {
  id: string;
  name: string;
  group: string;
  removed: boolean;
}

export class CatalogError extends Error {}

export async function listCatalogItems(): Promise<CatalogItem[]> {
  const items = await prisma.item.findMany({
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      slot: true,
      stockGroup: true,
      hiddenAt: true,
    },
  });
  return items.map((i) => ({
    id: i.id,
    name: i.name,
    group: stockGroupOf(i).id,
    removed: i.hiddenAt !== null,
  }));
}

export async function addCatalogItem(input: {
  name: string;
  group: string;
  tiers: number[];
  gameName?: string;
}): Promise<void> {
  const name = input.name.trim().replace(/\s+/g, " ");
  const gameName = input.gameName?.trim().replace(/\s+/g, " ") || null;
  const group = NEW_ITEM_GROUPS[input.group];
  const tiers = [...new Set(input.tiers)].sort((a, b) => a - b);
  if (!isValidItemName(name)) throw new CatalogError("Enter an item name.");
  if (!group) throw new CatalogError("Pick a table for this item.");
  if (
    tiers.length === 0 ||
    tiers.some((t) => t < MIN_ITEM_TIER || t > MAX_ITEM_TIER)
  ) {
    throw new CatalogError("Pick at least one tier.");
  }

  // Also catches the other name of an existing item ("Hand of Justice" = HOJ).
  const items = await prisma.item.findMany({
    select: { id: true, name: true, gameName: true, hiddenAt: true },
  });
  const index = buildStockNameIndex(items);
  const clashId =
    index.get(stockNameKey(name)) ??
    (gameName ? index.get(stockNameKey(gameName)) : undefined);
  const clash = items.find((i) => i.id === clashId);
  if (clash) {
    throw new CatalogError(
      clash.hiddenAt
        ? `${clash.name} was removed before. Put it back from Removed items instead.`
        : `Already on the list as ${clash.name}.`,
    );
  }

  const item = await prisma.item.create({
    data: {
      name,
      normalizedName: normalizeItemName(name),
      itemType: group.itemType,
      slot: group.slot,
      stockGroup: input.group,
      allowedTiers: tiers,
      gameName,
    },
    select: { id: true, name: true, gameName: true },
  });
  await fillFromSavedLogs(item);
}

export async function setCatalogItemRemoved(
  id: string,
  removed: boolean,
): Promise<void> {
  const item = await prisma.item.findUnique({
    where: { id },
    select: { id: true, name: true, gameName: true },
  });
  if (!item) throw new CatalogError("Unknown item.");
  await prisma.item.update({
    where: { id },
    data: { hiddenAt: removed ? new Date() : null },
  });
  if (!removed) await fillFromSavedLogs(item);
}

/**
 * Pieces of this item already in the current count (and restocks since) were
 * left out while it wasn't on the list; the saved log lines still have them.
 */
async function fillFromSavedLogs(item: {
  id: string;
  name: string;
  gameName: string | null;
}): Promise<void> {
  const base = await prisma.stockLog.findFirst({
    where: { kind: "COUNT" },
    orderBy: [{ effectiveAt: "desc" }, { createdAt: "desc" }],
    select: { id: true, effectiveAt: true },
  });
  if (!base) return;
  const logs = await prisma.stockLog.findMany({
    where: {
      OR: [
        { id: base.id },
        { kind: "RESTOCK", effectiveAt: { gt: base.effectiveAt } },
      ],
      lines: { none: { itemId: item.id } },
    },
    select: { id: true, rawText: true },
  });
  const index = buildStockNameIndex([item]);
  for (const log of logs) {
    if (!log.rawText) continue;
    // Saved lines are already de-duplicated and hold only what was counted.
    const { totals } = parseStockLog(log.rawText, {
      subtractRemovals: true,
      skipRepeats: false,
    });
    const byTier = new Map<number, number>();
    for (const t of totals.values()) {
      if (!index.has(stockNameKey(t.name))) continue;
      byTier.set(t.tier, (byTier.get(t.tier) ?? 0) + t.quantity);
    }
    const lines = [...byTier]
      .filter(([, quantity]) => quantity !== 0)
      .map(([tier, quantity]) => ({
        logId: log.id,
        itemId: item.id,
        tier,
        quantity,
      }));
    if (lines.length === 0) continue;
    await prisma.$transaction([
      prisma.stockLogLine.createMany({ data: lines }),
      prisma.stockLog.update({
        where: { id: log.id },
        data: {
          pieces: { increment: lines.reduce((n, l) => n + l.quantity, 0) },
        },
      }),
    ]);
  }
}

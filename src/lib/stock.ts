import { prisma } from "@/lib/prisma";
import { countLines, buildStockNameIndex, parseStockLog, stockNameKey } from "@/lib/stock-log-parse";

/**
 * Guild Inventory: left = latest full count + restocks/corrections since it
 * - pieces ticked Dropped since it.
 */

export type StockLogKind = "COUNT" | "RESTOCK" | "ADJUST";

export interface StockRow {
  itemId: string;
  name: string;
  itemType: string | null;
  slot: string | null;
  stockGroup: string | null;
  tier: number;
  counted: number;
  added: number;
  dropped: number;
  left: number;
}

export interface StockLogSummary {
  id: string;
  kind: string;
  label: string;
  effectiveAt: string;
  pieces: number;
  createdByName: string;
  /** The full count current stock starts from. */
  current: boolean;
}

export interface StockOverview {
  countedAt: string | null;
  rows: StockRow[];
  logs: StockLogSummary[];
}

function latestCount() {
  return prisma.stockLog.findFirst({
    where: { kind: "COUNT" },
    orderBy: [{ effectiveAt: "desc" }, { createdAt: "desc" }],
    select: { id: true, effectiveAt: true },
  });
}

export async function loadStock(): Promise<StockOverview> {
  const base = await latestCount();
  const logs = await prisma.stockLog.findMany({
    orderBy: [{ effectiveAt: "desc" }, { createdAt: "desc" }],
    take: 30,
    select: {
      id: true,
      kind: true,
      label: true,
      effectiveAt: true,
      pieces: true,
      createdByName: true,
    },
  });
  const logRows: StockLogSummary[] = logs.map((l) => ({
    ...l,
    effectiveAt: l.effectiveAt.toISOString(),
    current: l.id === base?.id,
  }));
  if (!base) return { countedAt: null, rows: [], logs: logRows };

  const since = { gt: base.effectiveAt };
  const [counted, added, dropped, known, items] = await Promise.all([
    prisma.stockLogLine.findMany({
      where: { logId: base.id },
      select: { itemId: true, tier: true, quantity: true },
    }),
    prisma.stockLogLine.groupBy({
      by: ["itemId", "tier"],
      where: { log: { kind: { not: "COUNT" }, effectiveAt: since } },
      _sum: { quantity: true },
    }),
    prisma.stockDrop.groupBy({
      by: ["itemId", "tier"],
      where: { droppedAt: since },
      _sum: { quantity: true },
    }),
    // Every item + tier ever stocked, so one that ran out still shows as 0.
    prisma.stockLogLine.groupBy({ by: ["itemId", "tier"] }),
    prisma.item.findMany({
      where: { hiddenAt: null },
      select: {
        id: true,
        name: true,
        itemType: true,
        slot: true,
        stockGroup: true,
        allowedTiers: true,
      },
    }),
  ]);

  const byId = new Map(items.map((i) => [i.id, i]));
  const rows = new Map<string, StockRow>();
  const rowFor = (itemId: string, tier: number): StockRow | null => {
    const key = `${itemId}#${tier}`;
    const found = rows.get(key);
    if (found) return found;
    const item = byId.get(itemId);
    if (!item) return null;
    const row: StockRow = {
      itemId,
      name: item.name,
      itemType: item.itemType,
      slot: item.slot,
      stockGroup: item.stockGroup,
      tier,
      counted: 0,
      added: 0,
      dropped: 0,
      left: 0,
    };
    rows.set(key, row);
    return row;
  };
  for (const k of known) rowFor(k.itemId, k.tier);
  // Items added on the site show right away, even before any stock comes in.
  for (const i of items) for (const t of i.allowedTiers) rowFor(i.id, t);
  for (const c of counted) {
    const row = rowFor(c.itemId, c.tier);
    if (row) row.counted += c.quantity;
  }
  for (const a of added) {
    const row = rowFor(a.itemId, a.tier);
    if (row) row.added += a._sum.quantity ?? 0;
  }
  for (const d of dropped) {
    const row = rowFor(d.itemId, d.tier);
    if (row) row.dropped += d._sum.quantity ?? 0;
  }
  const list = [...rows.values()];
  for (const row of list) row.left = row.counted + row.added - row.dropped;
  list.sort(
    (a, b) => a.left - b.left || a.name.localeCompare(b.name) || a.tier - b.tier,
  );
  return { countedAt: base.effectiveAt.toISOString(), rows: list, logs: logRows };
}

export interface StockPreview {
  pieces: number;
  itemTiers: number;
  newestAt: string | null;
  removed: number;
  repeatedLines: number;
  skippedLines: number;
  unreadableLines: number;
  /** Game items the site has no entry for; left out of the stock. */
  unknown: Array<{ name: string; quantity: number }>;
  /** Full count only: where the count disagrees with the stock on the site. */
  differences: Array<{
    name: string;
    tier: number;
    expected: number;
    counted: number;
  }>;
  /** Restock only: what will be added. */
  additions: Array<{ name: string; tier: number; quantity: number }>;
}

export class StockError extends Error {}

/** Read a pasted chest log and, unless `dryRun`, save it. */
export async function submitStockLog(input: {
  kind: "COUNT" | "RESTOCK";
  text: string;
  subtractRemovals: boolean;
  dryRun: boolean;
  actorName: string;
}): Promise<StockPreview> {
  const items = await prisma.item.findMany({
    where: { hiddenAt: null },
    select: { id: true, name: true, gameName: true },
  });
  const index = buildStockNameIndex(items);
  const nameById = new Map(items.map((i) => [i.id, i.name]));
  const base = await latestCount();

  let alreadySaved: Map<string, number> | undefined;
  if (input.kind === "RESTOCK") {
    if (!base) throw new StockError("Add a full count first.");
    const earlier = await prisma.stockLog.findMany({
      where: { kind: "RESTOCK", effectiveAt: { gt: base.effectiveAt } },
      select: { rawText: true },
    });
    alreadySaved = countLines(
      earlier.flatMap((l) => (l.rawText ? l.rawText.split("\n") : [])),
    );
  }

  const parsed = parseStockLog(input.text, {
    subtractRemovals: input.subtractRemovals,
    skipRepeats: true,
    alreadySaved,
    after: input.kind === "RESTOCK" ? base?.effectiveAt : null,
  });

  const lines = new Map<
    string,
    { itemId: string; tier: number; quantity: number }
  >();
  const unknown = new Map<string, number>();
  for (const t of parsed.totals.values()) {
    const itemId = index.get(stockNameKey(t.name));
    if (!itemId) {
      unknown.set(t.name, (unknown.get(t.name) ?? 0) + t.quantity);
      continue;
    }
    const key = `${itemId}#${t.tier}`;
    const line = lines.get(key) ?? { itemId, tier: t.tier, quantity: 0 };
    line.quantity += t.quantity;
    lines.set(key, line);
  }
  const rows = [...lines.values()].filter((l) => l.quantity !== 0);
  const pieces = rows.reduce((n, l) => n + l.quantity, 0);

  const differences: StockPreview["differences"] = [];
  if (input.kind === "COUNT" && base && input.dryRun) {
    const current = await loadStock();
    const expected = new Map(
      current.rows.map((r) => [`${r.itemId}#${r.tier}`, r.left]),
    );
    for (const key of new Set([...expected.keys(), ...lines.keys()])) {
      const was = expected.get(key) ?? 0;
      const now = lines.get(key)?.quantity ?? 0;
      if (was === now) continue;
      const [itemId, tier] = key.split("#");
      differences.push({
        name: nameById.get(itemId) ?? "Unknown item",
        tier: Number(tier),
        expected: was,
        counted: now,
      });
    }
    differences.sort(
      (a, b) =>
        Math.abs(b.counted - b.expected) - Math.abs(a.counted - a.expected),
    );
  }

  if (!input.dryRun) {
    if (rows.length === 0 || !parsed.newestAt) {
      throw new StockError("There is nothing new to save in this log.");
    }
    if (input.kind === "COUNT" && base && parsed.newestAt < base.effectiveAt) {
      throw new StockError(
        "This log is older than your current full count, so it was not saved.",
      );
    }
    await prisma.stockLog.create({
      data: {
        kind: input.kind,
        label: input.kind === "COUNT" ? "Full count" : "Restock",
        effectiveAt: parsed.newestAt,
        pieces,
        rawText: parsed.countedLines.join("\n"),
        createdByName: input.actorName,
        lines: { createMany: { data: rows } },
      },
    });
  }

  return {
    pieces,
    itemTiers: rows.length,
    newestAt: parsed.newestAt?.toISOString() ?? null,
    removed: parsed.removed,
    repeatedLines: parsed.repeatedLines,
    skippedLines: parsed.skippedOld + parsed.skippedSaved,
    unreadableLines: parsed.unreadable.length,
    unknown: [...unknown]
      .map(([name, quantity]) => ({ name, quantity }))
      .sort((a, b) => b.quantity - a.quantity),
    differences,
    additions:
      input.kind === "RESTOCK"
        ? rows
            .map((r) => ({
              name: nameById.get(r.itemId) ?? "Unknown item",
              tier: r.tier,
              quantity: r.quantity,
            }))
            .sort((a, b) => b.quantity - a.quantity)
        : [],
  };
}

export async function adjustStock(input: {
  itemId: string;
  tier: number;
  amount: number;
  actorName: string;
}): Promise<void> {
  if (!(await latestCount())) throw new StockError("Add a full count first.");
  const item = await prisma.item.findUnique({
    where: { id: input.itemId },
    select: { name: true },
  });
  if (!item) throw new StockError("Unknown item.");
  await prisma.stockLog.create({
    data: {
      kind: "ADJUST",
      label: `${item.name} T${input.tier}`,
      effectiveAt: new Date(),
      pieces: input.amount,
      createdByName: input.actorName,
      lines: {
        create: [
          { itemId: input.itemId, tier: input.tier, quantity: input.amount },
        ],
      },
    },
  });
}

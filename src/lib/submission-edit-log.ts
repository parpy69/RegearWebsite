/**
 * Diff + display for regear edit trails (member self-edits and staff).
 * One save → one log row with one or more entries.
 */

export interface ItemSnap {
  itemId: string;
  name: string;
  tier: number;
  quantity: number;
}

export type SubmissionEditEntry =
  | { kind: "added"; name: string; tier: number; quantity: number }
  | { kind: "removed"; name: string; tier: number; quantity: number }
  | { kind: "tier"; name: string; fromTier: number; toTier: number; quantity: number }
  | { kind: "qty"; name: string; tier: number; from: number; to: number }
  | { kind: "returned"; name: string; tier: number; notReturned: boolean }
  | { kind: "itemReturned"; name: string; tier: number; returned: boolean }
  | { kind: "moved"; fromDate: string; toDate: string; fromCategory?: string; toCategory?: string }
  | {
      kind: "field";
      field: "notes" | "location" | "deathTime";
      from: string | null;
      to: string | null;
    };

function itemKey(row: Pick<ItemSnap, "itemId" | "tier">): string {
  return `${row.itemId}#${row.tier}`;
}

/** Diff two item lists into add / remove / tier-change / qty-change entries. */
export function diffSubmissionItems(
  before: readonly ItemSnap[],
  after: readonly ItemSnap[],
): SubmissionEditEntry[] {
  const beforeMap = new Map(before.map((r) => [itemKey(r), r]));
  const afterMap = new Map(after.map((r) => [itemKey(r), r]));
  const usedBefore = new Set<string>();
  const usedAfter = new Set<string>();
  const entries: SubmissionEditEntry[] = [];

  for (const [key, next] of afterMap) {
    const prev = beforeMap.get(key);
    if (!prev) continue;
    usedBefore.add(key);
    usedAfter.add(key);
    if (prev.quantity !== next.quantity) {
      entries.push({
        kind: "qty",
        name: next.name,
        tier: next.tier,
        from: prev.quantity,
        to: next.quantity,
      });
    }
  }

  const leftoverBefore = before.filter((r) => !usedBefore.has(itemKey(r)));
  const leftoverAfter = after.filter((r) => !usedAfter.has(itemKey(r)));

  const beforeByItem = groupByItemId(leftoverBefore);
  const afterByItem = groupByItemId(leftoverAfter);

  for (const [itemId, prevRows] of beforeByItem) {
    const nextRows = afterByItem.get(itemId);
    if (!nextRows || prevRows.length !== 1 || nextRows.length !== 1) continue;
    const prev = prevRows[0];
    const next = nextRows[0];
    usedBefore.add(itemKey(prev));
    usedAfter.add(itemKey(next));
    entries.push({
      kind: "tier",
      name: next.name,
      fromTier: prev.tier,
      toTier: next.tier,
      quantity: next.quantity,
    });
    if (prev.quantity !== next.quantity) {
      entries.push({
        kind: "qty",
        name: next.name,
        tier: next.tier,
        from: prev.quantity,
        to: next.quantity,
      });
    }
  }

  for (const prev of leftoverBefore) {
    if (usedBefore.has(itemKey(prev))) continue;
    entries.push({
      kind: "removed",
      name: prev.name,
      tier: prev.tier,
      quantity: prev.quantity,
    });
  }
  for (const next of leftoverAfter) {
    if (usedAfter.has(itemKey(next))) continue;
    entries.push({
      kind: "added",
      name: next.name,
      tier: next.tier,
      quantity: next.quantity,
    });
  }

  return entries;
}

function groupByItemId(rows: ItemSnap[]): Map<string, ItemSnap[]> {
  const m = new Map<string, ItemSnap[]>();
  for (const r of rows) {
    const list = m.get(r.itemId) ?? [];
    list.push(r);
    m.set(r.itemId, list);
  }
  return m;
}

export function blankToNull(value: string | null | undefined): string | null {
  if (value == null) return null;
  const t = value.trim();
  return t.length === 0 ? null : t;
}

const FIELD_LABEL: Record<"notes" | "location" | "deathTime", string> = {
  notes: "Notes",
  location: "Location",
  deathTime: "Time",
};

export function formatEditEntry(entry: SubmissionEditEntry): string {
  switch (entry.kind) {
    case "added":
      return `Added T${entry.tier} ${entry.name} ×${entry.quantity}`;
    case "removed":
      return `Removed T${entry.tier} ${entry.name} ×${entry.quantity}`;
    case "tier":
      return `${entry.name} T${entry.fromTier} → T${entry.toTier}`;
    case "qty":
      return `${entry.name} T${entry.tier} ×${entry.from} → ×${entry.to}`;
    case "itemReturned":
      return entry.returned
        ? `Marked T${entry.tier} ${entry.name} as returned`
        : `Marked T${entry.tier} ${entry.name} as not returned`;
    case "returned":
      return entry.notReturned
        ? `Marked T${entry.tier} ${entry.name} as not returned`
        : `Marked T${entry.tier} ${entry.name} as returned`;
    case "moved": {
      const fromCat = entry.fromCategory;
      const toCat = entry.toCategory;
      const catChanged = Boolean(fromCat && toCat && fromCat !== toCat);
      const dayChanged = entry.fromDate !== entry.toDate;
      if (catChanged && dayChanged) {
        return `Moved ${fromCat} ${entry.fromDate} → ${toCat} ${entry.toDate}`;
      }
      if (catChanged) return `Moved ${fromCat} → ${toCat}`;
      return `Moved CTA day ${entry.fromDate} → ${entry.toDate}`;
    }
    case "field": {
      const label = FIELD_LABEL[entry.field];
      if (!entry.from && entry.to) return `Set ${label.toLowerCase()} to “${entry.to}”`;
      if (entry.from && !entry.to) return `Cleared ${label.toLowerCase()}`;
      return `${label}: “${entry.from}” → “${entry.to}”`;
    }
    default: {
      const _x: never = entry;
      return String(_x);
    }
  }
}

export function parseEditEntries(raw: unknown): SubmissionEditEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: SubmissionEditEntry[] = [];
  for (const row of raw) {
    if (!row || typeof row !== "object") continue;
    const e = row as SubmissionEditEntry;
    if (
      e.kind === "added" ||
      e.kind === "removed" ||
      e.kind === "tier" ||
      e.kind === "qty" ||
      e.kind === "moved" ||
      e.kind === "field"
    ) {
      out.push(e);
    }
  }
  return out;
}

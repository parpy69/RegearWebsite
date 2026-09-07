import {
  addDays,
  formatDateLong,
  parseDateOnly,
  todayInTimezone,
} from "@/lib/date";
import { env } from "@/lib/env";

export interface TallyRange {
  from: Date | null;
  to: Date | null;
  fromIso: string | null;
  toIso: string | null;
  label: string;
  dayCount: number | null;
}

function isoOf(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function resolveTallyRange(raw: {
  from?: string;
  to?: string;
}): TallyRange {
  const fromDate = raw.from ? parseDateOnly(raw.from) : null;
  const toDate = raw.to ? parseDateOnly(raw.to) : null;

  let effectiveFrom = fromDate;
  let effectiveTo = toDate;
  if (effectiveFrom && effectiveTo && effectiveFrom > effectiveTo) {
    [effectiveFrom, effectiveTo] = [effectiveTo, effectiveFrom];
  }

  const today = todayInTimezone(env.GUILD_TIMEZONE);
  const dayCount =
    effectiveFrom && effectiveTo
      ? Math.round(
          (effectiveTo.getTime() - effectiveFrom.getTime()) / 86_400_000,
        ) + 1
      : null;

  return {
    from: effectiveFrom,
    to: effectiveTo,
    fromIso: effectiveFrom ? isoOf(effectiveFrom) : null,
    toIso: effectiveTo ? isoOf(effectiveTo) : null,
    label: formatRangeLabel(effectiveFrom, effectiveTo, today),
    dayCount,
  };
}

export function tallyRangeQuery(fromIso: string | null, toIso: string | null): string {
  const q = new URLSearchParams();
  if (fromIso) q.set("from", fromIso);
  if (toIso) q.set("to", toIso);
  const s = q.toString();
  return s ? `?${s}` : "";
}

/** Stable key for CategoryTallyDrop rows for the active date filter. */
export function tallyRangeKey(fromIso: string | null, toIso: string | null): string {
  if (!fromIso && !toIso) return "all";
  return `${fromIso ?? ""}:${toIso ?? ""}`;
}

/** Inclusive UTC-midnight bounds. `null` on a side means unbounded. */
export interface TallyRangeBounds {
  from: Date | null;
  to: Date | null;
}

/**
 * Inverse of `tallyRangeKey`. Returns `null` for malformed keys
 * (bad ISO dates). `"all"` and open-ended `"from:"` / `":to"` are valid.
 */
export function parseTallyRangeKey(rangeKey: string): TallyRangeBounds | null {
  if (rangeKey === "all") return { from: null, to: null };
  const idx = rangeKey.indexOf(":");
  if (idx < 0) return null;
  const fromRaw = rangeKey.slice(0, idx);
  const toRaw = rangeKey.slice(idx + 1);
  if (fromRaw === "" && toRaw === "") return { from: null, to: null };
  const from = fromRaw ? parseDateOnly(fromRaw) : null;
  const to = toRaw ? parseDateOnly(toRaw) : null;
  if (fromRaw && !from) return null;
  if (toRaw && !to) return null;
  return { from, to };
}

function dayOrdinal(day: number): string {
  const j = day % 10;
  const k = day % 100;
  if (k !== 11 && j === 1) return `${day}st`;
  if (k !== 12 && j === 2) return `${day}nd`;
  if (k !== 13 && j === 3) return `${day}rd`;
  return `${day}th`;
}

/**
 * Officer-facing range copy for the drop board, e.g. "26th, 27th and 28th".
 * Longer spans stay as "August 26, 2026 → August 28, 2026".
 */
export function formatDroppedRangeLabel(
  fromIso: string | null,
  toIso: string | null,
): string {
  if (!fromIso && !toIso) return "All time";
  const from = fromIso ? parseDateOnly(fromIso) : null;
  const to = toIso ? parseDateOnly(toIso) : null;
  if (from && to) {
    if (from.getTime() === to.getTime()) return `${dayOrdinal(from.getUTCDate())}`;
    const span =
      Math.round((to.getTime() - from.getTime()) / 86_400_000) + 1;
    if (span >= 2 && span <= 5) {
      const ords: string[] = [];
      for (let d = from; d.getTime() <= to.getTime(); d = addDays(d, 1)) {
        ords.push(dayOrdinal(d.getUTCDate()));
      }
      if (ords.length === 2) return `${ords[0]} and ${ords[1]}`;
      return `${ords.slice(0, -1).join(", ")} and ${ords[ords.length - 1]}`;
    }
    return `${formatDateLong(from)} → ${formatDateLong(to)}`;
  }
  if (from) return `${formatDateLong(from)} onward`;
  if (to) return `Up to ${formatDateLong(to)}`;
  return "All time";
}

function formatRangeLabel(
  from: Date | null,
  to: Date | null,
  today: Date,
): string {
  if (!from && !to) return "All time";
  if (from && to) {
    if (from.getTime() === to.getTime()) return formatDateLong(from);
    return `${formatDateLong(from)} → ${formatDateLong(to)}`;
  }
  if (from && !to) {
    return `${formatDateLong(from)} → ${formatDateLong(today)}`;
  }
  if (!from && to) {
    return `Up to ${formatDateLong(to)}`;
  }
  return "";
}

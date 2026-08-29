import {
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

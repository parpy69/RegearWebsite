/**
 * Timezone-aware date-only helpers.
 *
 * Regear threads are keyed by a calendar day IN THE GUILD'S TIMEZONE. We store
 * each thread's `date` as a UTC midnight `Date`, but interpret it as the
 * label for a full 24h window in the guild's local time.
 *
 * All helpers here are pure functions — safe to unit test without a DB.
 */

/** Regex for the ISO date-only format YYYY-MM-DD. */
export const DATE_ONLY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export interface Ymd {
  year: number;
  month: number; // 1-12
  day: number; // 1-31
}

function parts(now: Date, timeZone: string): Ymd {
  // `en-CA` conveniently formats as YYYY-MM-DD.
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const map = new Map(fmt.formatToParts(now).map((p) => [p.type, p.value]));
  return {
    year: Number(map.get("year")),
    month: Number(map.get("month")),
    day: Number(map.get("day")),
  };
}

/** Zero-pad an integer to n characters. */
function pad(n: number, width = 2): string {
  return String(n).padStart(width, "0");
}

/** Format a Ymd as YYYY-MM-DD. */
export function formatYmd(ymd: Ymd): string {
  return `${pad(ymd.year, 4)}-${pad(ymd.month)}-${pad(ymd.day)}`;
}

/** Format a Date-only value (UTC midnight) as YYYY-MM-DD. */
export function formatDateOnly(date: Date): string {
  return `${pad(date.getUTCFullYear(), 4)}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

/**
 * Parse a YYYY-MM-DD string into a UTC midnight Date. Returns `null` when the
 * input is malformed or represents an invalid calendar date (e.g. 2024-02-30).
 */
export function parseDateOnly(input: string): Date | null {
  const m = DATE_ONLY_RE.exec(input);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  // Round-trip check catches e.g. Feb 30 / month 13 / day 32.
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return date;
}

/**
 * Get today's calendar date in the given IANA timezone, returned as a UTC
 * midnight `Date`. This is what we persist as `RegearThread.date`.
 *
 * `now` is injectable so tests can control the clock.
 */
export function todayInTimezone(
  timeZone: string,
  now: Date = new Date(),
): Date {
  const ymd = parts(now, timeZone);
  return new Date(Date.UTC(ymd.year, ymd.month - 1, ymd.day));
}

/** Today as YYYY-MM-DD in the given timezone. */
export function todayYmd(timeZone: string, now: Date = new Date()): string {
  return formatDateOnly(todayInTimezone(timeZone, now));
}

/** Add `days` (may be negative) to a UTC midnight date, returning a new Date. */
export function addDays(date: Date, days: number): Date {
  return new Date(
    Date.UTC(
      date.getUTCFullYear(),
      date.getUTCMonth(),
      date.getUTCDate() + days,
    ),
  );
}

/** Long human display, e.g. "August 28, 2026". */
export function formatDateLong(date: Date): string {
  return new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  }).format(date);
}

/** Short weekday + date, e.g. "Fri, Aug 28". */
export function formatDateShort(date: Date): string {
  return new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(date);
}

/** True when `date` matches today in the given timezone. */
export function isToday(
  date: Date,
  timeZone: string,
  now: Date = new Date(),
): boolean {
  return formatDateOnly(date) === todayYmd(timeZone, now);
}

/**
 * Hour (UTC) when the previous calendar day's regear threads auto-lock.
 * e.g. the 2026-11-19 thread locks at 2026-11-20 10:00 UTC.
 */
export const THREAD_AUTO_LOCK_HOUR_UTC = 10;

/** Instant the thread for `date` becomes due for auto-lock: next day at 10:00 UTC. */
export function threadAutoLockAt(date: Date): Date {
  return new Date(
    Date.UTC(
      date.getUTCFullYear(),
      date.getUTCMonth(),
      date.getUTCDate() + 1,
      THREAD_AUTO_LOCK_HOUR_UTC,
      0,
      0,
      0,
    ),
  );
}

/** True once `now` is at/after that day's 10:00 UTC auto-lock. */
export function shouldAutoLockThread(
  date: Date,
  now: Date = new Date(),
): boolean {
  return now.getTime() >= threadAutoLockAt(date).getTime();
}

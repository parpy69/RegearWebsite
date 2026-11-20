import { describe, expect, it } from "vitest";
import {
  addDays,
  formatDateLong,
  formatDateOnly,
  isToday,
  parseDateOnly,
  shouldAutoLockThread,
  threadAutoLockAt,
  todayInTimezone,
  todayYmd,
} from "@/lib/date";

describe("parseDateOnly", () => {
  it("parses a valid YYYY-MM-DD", () => {
    const d = parseDateOnly("2026-08-28");
    expect(d).not.toBeNull();
    expect(d?.toISOString()).toBe("2026-08-28T00:00:00.000Z");
  });

  it("rejects invalid formats", () => {
    for (const s of [
      "",
      "2026-8-28",
      "26-08-28",
      "2026/08/28",
      "not-a-date",
      "2026-08-28T00:00:00",
      " 2026-08-28",
    ]) {
      expect(parseDateOnly(s)).toBeNull();
    }
  });

  it("rejects impossible calendar dates", () => {
    expect(parseDateOnly("2026-02-30")).toBeNull(); // no such day
    expect(parseDateOnly("2026-13-01")).toBeNull(); // month 13
    expect(parseDateOnly("2026-00-15")).toBeNull(); // month 0
    expect(parseDateOnly("2026-06-31")).toBeNull(); // June only has 30
    expect(parseDateOnly("2026-04-31")).toBeNull(); // April only has 30
  });

  it("accepts leap day when appropriate", () => {
    expect(parseDateOnly("2024-02-29")).not.toBeNull(); // leap year
    expect(parseDateOnly("2023-02-29")).toBeNull(); // not a leap year
  });
});

describe("formatDateOnly", () => {
  it("formats to YYYY-MM-DD from a UTC-midnight date", () => {
    const d = new Date("2026-08-28T00:00:00.000Z");
    expect(formatDateOnly(d)).toBe("2026-08-28");
  });

  it("zero-pads month and day", () => {
    const d = new Date(Date.UTC(2027, 0, 5));
    expect(formatDateOnly(d)).toBe("2027-01-05");
  });
});

describe("todayInTimezone", () => {
  // Freeze the wall clock at a specific instant then check a few zones.
  const clock = new Date("2026-08-28T01:00:00.000Z"); // 01:00 UTC

  it("returns the local calendar day for UTC", () => {
    expect(formatDateOnly(todayInTimezone("UTC", clock))).toBe("2026-08-28");
  });

  it("rolls into next day for zones east of UTC when past midnight local", () => {
    // Asia/Singapore is UTC+8 → 01:00 UTC = 09:00 SGT → still same day, but
    // let's pick a later UTC time that crosses midnight local.
    const late = new Date("2026-08-27T17:00:00.000Z"); // 01:00 next day SGT
    expect(formatDateOnly(todayInTimezone("Asia/Singapore", late))).toBe(
      "2026-08-28",
    );
    expect(formatDateOnly(todayInTimezone("UTC", late))).toBe("2026-08-27");
  });

  it("stays behind for zones west of UTC", () => {
    // America/Los_Angeles is UTC-7 or UTC-8 depending on DST. 01:00 UTC 8/28 =
    // 18:00 PDT 8/27.
    expect(formatDateOnly(todayInTimezone("America/Los_Angeles", clock))).toBe(
      "2026-08-27",
    );
  });

  it("todayYmd returns the same value as formatDateOnly(todayInTimezone)", () => {
    expect(todayYmd("UTC", clock)).toBe(
      formatDateOnly(todayInTimezone("UTC", clock)),
    );
  });
});

describe("addDays", () => {
  const base = parseDateOnly("2026-08-28")!;

  it("moves forward and backward", () => {
    expect(formatDateOnly(addDays(base, 1))).toBe("2026-08-29");
    expect(formatDateOnly(addDays(base, -1))).toBe("2026-08-27");
    expect(formatDateOnly(addDays(base, 0))).toBe("2026-08-28");
    expect(formatDateOnly(addDays(base, 7))).toBe("2026-09-04");
  });

  it("crosses month/year boundaries", () => {
    expect(formatDateOnly(addDays(parseDateOnly("2026-01-31")!, 1))).toBe(
      "2026-02-01",
    );
    expect(formatDateOnly(addDays(parseDateOnly("2026-12-31")!, 1))).toBe(
      "2027-01-01",
    );
    expect(formatDateOnly(addDays(parseDateOnly("2025-03-01")!, -1))).toBe(
      "2025-02-28",
    );
  });

  it("handles leap year addition", () => {
    expect(formatDateOnly(addDays(parseDateOnly("2024-02-28")!, 1))).toBe(
      "2024-02-29",
    );
    expect(formatDateOnly(addDays(parseDateOnly("2024-02-29")!, 1))).toBe(
      "2024-03-01",
    );
  });
});

describe("isToday", () => {
  const now = new Date("2026-08-28T12:00:00.000Z");

  it("recognizes today in UTC", () => {
    expect(isToday(parseDateOnly("2026-08-28")!, "UTC", now)).toBe(true);
    expect(isToday(parseDateOnly("2026-08-27")!, "UTC", now)).toBe(false);
  });

  it("respects the guild timezone", () => {
    // 12:00 UTC = 04:00 or 05:00 in LA (still same day as UTC).
    const late = new Date("2026-08-28T02:00:00.000Z"); // 19:00 PDT prev day
    expect(
      isToday(parseDateOnly("2026-08-27")!, "America/Los_Angeles", late),
    ).toBe(true);
    expect(
      isToday(parseDateOnly("2026-08-28")!, "America/Los_Angeles", late),
    ).toBe(false);
  });
});

describe("formatDateLong", () => {
  it("uses en-US month names", () => {
    expect(formatDateLong(parseDateOnly("2026-08-28")!)).toBe(
      "August 28, 2026",
    );
    expect(formatDateLong(parseDateOnly("2027-01-05")!)).toBe(
      "January 5, 2027",
    );
  });
});

describe("thread auto-lock (next day 10:00 UTC)", () => {
  const nov19 = parseDateOnly("2026-11-19")!;

  it("locks 11/19 at 10:00 UTC on 11/20", () => {
    expect(threadAutoLockAt(nov19).toISOString()).toBe(
      "2026-11-20T10:00:00.000Z",
    );
    expect(
      shouldAutoLockThread(nov19, new Date("2026-11-20T09:59:59.999Z")),
    ).toBe(false);
    expect(
      shouldAutoLockThread(nov19, new Date("2026-11-20T10:00:00.000Z")),
    ).toBe(true);
    expect(
      shouldAutoLockThread(nov19, new Date("2026-11-20T14:00:00.000Z")),
    ).toBe(true);
  });
});

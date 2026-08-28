import { afterEach, describe, expect, it, vi } from "vitest";
import { _resetRateLimitBuckets, rateLimit } from "@/lib/rate-limit";

/**
 * Sliding-window limiter behaviour pinned as unit tests. Uses fake timers so
 * expiry doesn't rely on real wall-clock passage.
 */

afterEach(() => {
  vi.useRealTimers();
  _resetRateLimitBuckets();
});

describe("rateLimit", () => {
  it("allows up to `limit` hits, then denies", () => {
    _resetRateLimitBuckets();
    const opts = { key: "test:a", limit: 3, windowMs: 60_000 };
    expect(rateLimit(opts).ok).toBe(true);
    expect(rateLimit(opts).ok).toBe(true);
    expect(rateLimit(opts).ok).toBe(true);
    const denied = rateLimit(opts);
    expect(denied.ok).toBe(false);
    expect(denied.retryAfterMs).toBeGreaterThan(0);
    expect(denied.remaining).toBe(0);
  });

  it("independent buckets per key", () => {
    _resetRateLimitBuckets();
    const a = { key: "test:A", limit: 1, windowMs: 60_000 };
    const b = { key: "test:B", limit: 1, windowMs: 60_000 };
    expect(rateLimit(a).ok).toBe(true);
    expect(rateLimit(a).ok).toBe(false);
    expect(rateLimit(b).ok).toBe(true);
  });

  it("recovers after the window slides forward", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    _resetRateLimitBuckets();
    const opts = { key: "test:slide", limit: 2, windowMs: 10_000 };
    expect(rateLimit(opts).ok).toBe(true);
    expect(rateLimit(opts).ok).toBe(true);
    expect(rateLimit(opts).ok).toBe(false);
    vi.advanceTimersByTime(10_001);
    expect(rateLimit(opts).ok).toBe(true);
  });

  it("reports remaining as `limit - used`", () => {
    _resetRateLimitBuckets();
    const opts = { key: "test:rem", limit: 5, windowMs: 60_000 };
    expect(rateLimit(opts).remaining).toBe(4);
    expect(rateLimit(opts).remaining).toBe(3);
    expect(rateLimit(opts).remaining).toBe(2);
  });
});

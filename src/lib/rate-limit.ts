/**
 * In-memory sliding-window rate limiter.
 *
 * Scope: single Node process. Good enough for the current single-instance
 * deploy — if this app ever fans out horizontally the whole module should
 * be swapped for Redis / KV (same interface). Everything relies on
 * monotonic `Date.now()`; no clock-skew concerns.
 *
 * Not persistent — a server restart flushes all counters. Acceptable trade
 * for brute-force + form-spam mitigation. Anything higher-value (e.g.
 * financial) would need durable storage.
 */

interface Bucket {
  timestamps: number[];
}

const buckets = new Map<string, Bucket>();

// Housekeeping — buckets keyed by IP+action leak indefinitely if we don't
// prune. Once every SWEEP_INTERVAL ms we drop buckets whose newest entry is
// older than the largest active window.
const SWEEP_INTERVAL_MS = 5 * 60_000;
const MAX_WINDOW_MS = 60 * 60_000;
let sweepScheduled = false;
function scheduleSweep(): void {
  if (sweepScheduled) return;
  sweepScheduled = true;
  // `unref` so this timer doesn't keep the process alive during tests.
  const t = setInterval(() => {
    const cutoff = Date.now() - MAX_WINDOW_MS;
    for (const [key, bucket] of buckets) {
      // If every timestamp is older than the max window, evict.
      const latest = bucket.timestamps[bucket.timestamps.length - 1] ?? 0;
      if (latest < cutoff) buckets.delete(key);
    }
  }, SWEEP_INTERVAL_MS);
  if (typeof t.unref === "function") t.unref();
}

export interface RateLimitResult {
  ok: boolean;
  /** Milliseconds until at least one slot frees up. Zero when `ok === true`. */
  retryAfterMs: number;
  /** Requests still available inside the current window. */
  remaining: number;
  /** Total window capacity — echoed back for `X-RateLimit-Limit` headers. */
  limit: number;
}

export interface RateLimitOptions {
  /** Max hits allowed within `windowMs`. Must be ≥1. */
  limit: number;
  /** Window size in milliseconds. Must be ≥1. */
  windowMs: number;
  /**
   * Bucket key — combine action name + subject id/IP so different actions
   * don't share counters. Example: `login:203.0.113.1`.
   */
  key: string;
}

/**
 * Check + record a hit. Recording is atomic with the check — callers should
 * NOT call this "just to peek", because it consumes a slot.
 *
 * ```ts
 * const rl = rateLimit({ key: `login:${ip}`, limit: 10, windowMs: 15 * 60_000 });
 * if (!rl.ok) return jsonError(429, "Too many attempts", { retryAfterMs: rl.retryAfterMs });
 * ```
 */
export function rateLimit({
  key,
  limit,
  windowMs,
}: RateLimitOptions): RateLimitResult {
  scheduleSweep();
  const now = Date.now();
  const cutoff = now - windowMs;

  let bucket = buckets.get(key);
  if (!bucket) {
    bucket = { timestamps: [] };
    buckets.set(key, bucket);
  }
  // Drop entries older than the window. Sorted by insertion order, so a
  // simple leading-edge slice is enough.
  while (bucket.timestamps.length > 0 && bucket.timestamps[0] < cutoff) {
    bucket.timestamps.shift();
  }

  if (bucket.timestamps.length >= limit) {
    const oldest = bucket.timestamps[0] ?? now;
    return {
      ok: false,
      retryAfterMs: Math.max(0, oldest + windowMs - now),
      remaining: 0,
      limit,
    };
  }

  bucket.timestamps.push(now);
  return {
    ok: true,
    retryAfterMs: 0,
    remaining: limit - bucket.timestamps.length,
    limit,
  };
}

/** Test-only: wipe all buckets. */
export function _resetRateLimitBuckets(): void {
  buckets.clear();
}

// -----------------------------------------------------------------------------
// Helpers
// -----------------------------------------------------------------------------

/**
 * Best-effort client IP extraction. Trusts `x-forwarded-for` (comma-sep list)
 * with the left-most entry treated as the origin. In dev / behind a naive
 * proxy this falls back to a fixed sentinel — sufficient for local testing
 * but production should sit behind a proxy that sets XFF (Vercel / nginx /
 * Cloudflare all do).
 */
export function clientIp(req: {
  headers: { get(name: string): string | null };
}): string {
  const xff = req.headers.get("x-forwarded-for");
  if (xff) return xff.split(",")[0]!.trim();
  return req.headers.get("x-real-ip") ?? "unknown";
}

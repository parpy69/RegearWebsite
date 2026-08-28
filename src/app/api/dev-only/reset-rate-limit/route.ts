import { NextResponse } from "next/server";
import { _resetRateLimitBuckets } from "@/lib/rate-limit";

export const runtime = "nodejs";

/**
 * Dev/test-only endpoint. Flushes the in-memory rate-limit buckets so smoke
 * tests can start from a known state instead of racing whatever previous
 * runs already consumed.
 *
 * Hard-404s in production so it can't be abused as a rate-limit bypass.
 */
export async function POST() {
  if (process.env.NODE_ENV === "production") {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  _resetRateLimitBuckets();
  return NextResponse.json({ ok: true });
}

export function GET() {
  return NextResponse.json({ error: "Method not allowed" }, { status: 405 });
}

import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { runChestSync } from "@/lib/chest-sync";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

function authorised(req: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const given = Buffer.from(req.headers.get("authorization") ?? "");
  const want = Buffer.from(`Bearer ${secret}`);
  return given.length === want.length && timingSafeEqual(given, want);
}

/** Called every 10 minutes by Vercel Cron (see vercel.json). */
export async function GET(req: Request) {
  if (!process.env.CRON_SECRET) {
    return NextResponse.json({ error: "CRON_SECRET is not configured" }, { status: 503 });
  }
  if (!authorised(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const result = await runChestSync({ apply: true, auto: true });
    return NextResponse.json({
      status: result.status,
      message: result.message,
      changes: result.changes.length,
    });
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error("[chest-sync] failed", err);
    return NextResponse.json({ error: "Sync failed" }, { status: 500 });
  }
}

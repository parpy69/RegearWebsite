import { NextRequest } from "next/server";
import { jsonError, jsonOk } from "@/lib/api";
import { env } from "@/lib/env";
import { applyDueThreadAutoLocks } from "@/lib/threads";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/cron/lock-regear-threads
 *
 * Vercel Cron (10:00 UTC daily). Locks every regear thread whose day has
 * passed the next-day 10:00 UTC deadline — e.g. 2026-11-19 locks at
 * 2026-11-20 10:00 UTC. Auth: Authorization Bearer CRON_SECRET.
 */
function authorized(req: NextRequest): boolean {
  const secret = env.CRON_SECRET;
  if (!secret) return env.NODE_ENV !== "production";
  const header = req.headers.get("authorization");
  return header === `Bearer ${secret}`;
}

async function run(req: NextRequest) {
  if (!authorized(req)) return jsonError(401, "Unauthorized.");
  const result = await applyDueThreadAutoLocks();
  return jsonOk(result);
}

export const GET = run;
export const POST = run;

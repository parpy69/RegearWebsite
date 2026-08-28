import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  const startedAt = Date.now();
  let db: "ok" | "unreachable" = "unreachable";
  let dbError: string | undefined;

  try {
    await prisma.$queryRaw`SELECT 1`;
    db = "ok";
  } catch (err) {
    dbError = err instanceof Error ? err.message : "unknown error";
  }

  return NextResponse.json(
    {
      status: db === "ok" ? "ok" : "degraded",
      db,
      dbError,
      uptimeMs: Math.round(process.uptime() * 1000),
      latencyMs: Date.now() - startedAt,
      timestamp: new Date().toISOString(),
    },
    { status: db === "ok" ? 200 : 503 },
  );
}

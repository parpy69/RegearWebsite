import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { normalizeIgn } from "@/lib/ign";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Read-only endpoint for the guild's Discord bot ("One Class - Assistant").
 *
 *   GET /api/bot/regears?ign=Name&ign=AltName
 *   Authorization: Bearer <BOT_API_TOKEN>
 *
 * Returns each IGN's OPEN regears only (PENDING = awaiting review,
 * APPROVED = approved but not regeared yet), with the thread date and
 * category, plus each IGN's most recent REGEARED date (`lastRegeared`).
 * Nothing else about the user is returned. Disabled (404) when
 * BOT_API_TOKEN isn't set.
 */

function authorized(req: NextRequest, token: string): boolean {
  const header = req.headers.get("authorization") ?? "";
  const given = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  const a = Buffer.from(given);
  const b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function GET(req: NextRequest) {
  const token = process.env.BOT_API_TOKEN?.trim();
  if (!token || token.length < 24) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }
  if (!authorized(req, token)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const igns = [
    ...new Set(
      req.nextUrl.searchParams
        .getAll("ign")
        .map(normalizeIgn)
        .filter((s) => s.length > 0 && s.length <= 64),
    ),
  ].slice(0, 20);
  if (igns.length === 0) {
    return NextResponse.json({ error: "ign required" }, { status: 400 });
  }

  const rows = await prisma.regearSubmission.findMany({
    where: {
      status: { in: ["PENDING", "APPROVED"] },
      submitter: { normalizedIgn: { in: igns } },
    },
    select: {
      status: true,
      submitter: { select: { normalizedIgn: true } },
      regearThread: {
        select: { date: true, category: { select: { name: true, slug: true } } },
      },
    },
    orderBy: { regearThread: { date: "asc" } },
  });

  const result: Record<string, { status: string; date: string; category: string; slug: string }[]> =
    Object.fromEntries(igns.map((i) => [i, []]));
  for (const r of rows) {
    (result[r.submitter.normalizedIgn] ??= []).push({
      status: r.status,
      date: r.regearThread.date.toISOString().slice(0, 10),
      category: r.regearThread.category.name,
      slug: r.regearThread.category.slug,
    });
  }

  // Most recent REGEARED submission per IGN (by thread date).
  const last = await Promise.all(
    igns.map((ign) =>
      prisma.regearSubmission.findFirst({
        where: { status: "REGEARED", submitter: { normalizedIgn: ign } },
        select: {
          regearThread: {
            select: { date: true, category: { select: { name: true, slug: true } } },
          },
        },
        orderBy: { regearThread: { date: "desc" } },
      }),
    ),
  );
  const lastRegeared: Record<string, { date: string; category: string; slug: string } | null> =
    Object.fromEntries(
      igns.map((ign, i) => {
        const t = last[i]?.regearThread;
        return [
          ign,
          t
            ? { date: t.date.toISOString().slice(0, 10), category: t.category.name, slug: t.category.slug }
            : null,
        ];
      }),
    );

  return NextResponse.json(
    { regears: result, lastRegeared },
    { headers: { "Cache-Control": "no-store" } },
  );
}

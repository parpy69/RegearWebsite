import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Read-only endpoint for the guild's Discord bot ("One Class - Assistant").
 *
 *   GET /api/bot/delivered?since=<ISO time>
 *   Authorization: Bearer <BOT_API_TOKEN>
 *
 * Regears marked Delivered (status REGEARED) after `since` (max 2 days back),
 * oldest first, so the bot can DM each member that their regear is ready.
 * Returns the IGN, the regear day + category, the items (name, tier, qty),
 * the member's chest label and when it was delivered — nothing else. Disabled (404) when BOT_API_TOKEN isn't set.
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

  const floor = Date.now() - 2 * 86_400_000;
  const raw = Date.parse(req.nextUrl.searchParams.get("since") ?? "");
  const since = new Date(Number.isFinite(raw) ? Math.max(raw, floor) : Date.now() - 10 * 60_000);

  const rows = await prisma.regearSubmission.findMany({
    where: { status: "REGEARED", reviewedAt: { gt: since } },
    select: {
      id: true,
      reviewedAt: true,
      submitter: { select: { albionName: true, normalizedIgn: true, chestNumber: true } },
      regearThread: {
        select: { date: true, category: { select: { name: true, slug: true } } },
      },
      items: {
        // Lines an admin marked "not returned" were not put in the chest.
        where: { notReturned: false },
        select: { tier: true, quantity: true, item: { select: { name: true } } },
        orderBy: [{ tier: "asc" }],
      },
    },
    orderBy: { reviewedAt: "asc" },
    take: 200,
  });

  return NextResponse.json(
    {
      delivered: rows.map((r) => ({
        id: r.id,
        ign: r.submitter.albionName,
        normalizedIgn: r.submitter.normalizedIgn,
        chest: r.submitter.chestNumber,
        date: r.regearThread.date.toISOString().slice(0, 10),
        category: r.regearThread.category.name,
        slug: r.regearThread.category.slug,
        deliveredAt: r.reviewedAt ? r.reviewedAt.toISOString() : null,
        items: r.items.map((i) => ({ name: i.item.name, tier: i.tier, quantity: i.quantity })),
      })),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

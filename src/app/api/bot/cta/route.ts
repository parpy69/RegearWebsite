import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { CTA_LIVE_MS, CTA_ROLES, normalizeParties, type CtaRole } from "@/lib/cta-comp";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Read-only endpoint for the guild's Discord bot ("One Class - Assistant").
 *
 *   GET /api/bot/cta
 *   Authorization: Bearer <BOT_API_TOKEN>
 *
 * Upcoming / live CTAs (not ended, not more than CTA_LIVE_MS past their start)
 * with filled / total spots per role, so the bot can ping roles that are short.
 * No names or notes are returned. Disabled (404) when BOT_API_TOKEN isn't set.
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

  const now = Date.now();
  const events = await prisma.ctaEvent.findMany({
    where: {
      endedAt: null,
      OR: [{ startTime: null }, { startTime: { gte: new Date(now - CTA_LIVE_MS) } }],
    },
    select: {
      id: true,
      title: true,
      startsAt: true,
      startTime: true,
      signupsOpen: true,
      parties: true,
      signups: { select: { slotId: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 25,
  });

  const out = events.map((ev) => {
    const placed = new Set(ev.signups.map((s) => s.slotId).filter((s): s is string => !!s));
    const roles = Object.fromEntries(CTA_ROLES.map((r) => [r, { filled: 0, total: 0 }])) as Record<
      CtaRole,
      { filled: number; total: number }
    >;
    for (const party of normalizeParties(ev.parties)) {
      for (const slot of party.slots) {
        roles[slot.role].total += 1;
        if (placed.has(slot.id)) roles[slot.role].filled += 1;
      }
    }
    return {
      id: ev.id,
      title: ev.title,
      startsAt: ev.startsAt,
      startTime: ev.startTime ? ev.startTime.toISOString() : null,
      signupsOpen: ev.signupsOpen,
      signedUp: ev.signups.length,
      roles,
      path: `/cta/${ev.id}`,
    };
  });

  return NextResponse.json({ events: out }, { headers: { "Cache-Control": "no-store" } });
}

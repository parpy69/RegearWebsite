import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireActiveSession } from "@/lib/auth";
import { canArrangeCta } from "@/lib/cta-comp";
import { prisma } from "@/lib/prisma";
import { PageHeader } from "@/components/ui/container";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "CTA attendance" };
export const dynamic = "force-dynamic";

const RANGES = [
  { key: "30", label: "Last 30 days", days: 30 },
  { key: "60", label: "Last 60 days", days: 60 },
  { key: "90", label: "Last 90 days", days: 90 },
  { key: "all", label: "All time", days: null },
] as const;

type Row = {
  userId: string;
  name: string;
  status: string;
  signedUp: number;
  assigned: number;
  leftSpot: number;
  lastAssigned: Date | null;
};

function fmtDate(d: Date | null): string {
  return d
    ? d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })
    : "—";
}

export default async function CtaAttendancePage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string }>;
}) {
  const { user } = await requireActiveSession();
  if (!canArrangeCta(user.role)) notFound();

  const { range: rangeParam } = await searchParams;
  const range = RANGES.find((r) => r.key === rangeParam) ?? RANGES[0];
  const now = new Date();
  const since = range.days
    ? new Date(now.getTime() - range.days * 24 * 60 * 60 * 1000)
    : null;

  // CTAs that have already started (or, with no start time, were created) in the window.
  const events = (
    await prisma.ctaEvent.findMany({
      select: {
        id: true,
        startTime: true,
        createdAt: true,
        signups: {
          select: {
            userId: true,
            slotId: true,
            user: { select: { albionName: true, status: true } },
          },
        },
      },
    })
  )
    .map((e) => ({ ...e, when: e.startTime ?? e.createdAt }))
    .filter((e) => e.when <= now && (!since || e.when >= since));

  const eventIds = events.map((e) => e.id);
  const leftLogs = eventIds.length
    ? await prisma.ctaLog.findMany({
        where: {
          eventId: { in: eventIds },
          action: { in: ["LEAVE", "REMOVED"] },
          fromSpot: { not: null },
        },
        select: { eventId: true, userId: true, name: true },
      })
    : [];

  const byUser = new Map<string, Row>();
  const row = (userId: string, name: string, status: string): Row => {
    let r = byUser.get(userId);
    if (!r) {
      r = {
        userId,
        name,
        status,
        signedUp: 0,
        assigned: 0,
        leftSpot: 0,
        lastAssigned: null,
      };
      byUser.set(userId, r);
    }
    return r;
  };

  for (const e of events) {
    for (const s of e.signups) {
      const r = row(s.userId, s.user.albionName, s.user.status);
      r.signedUp += 1;
      if (s.slotId) {
        r.assigned += 1;
        if (!r.lastAssigned || e.when > r.lastAssigned) r.lastAssigned = e.when;
      }
    }
  }
  const leftSeen = new Set<string>();
  for (const l of leftLogs) {
    const k = `${l.eventId}:${l.userId}`;
    if (leftSeen.has(k)) continue;
    leftSeen.add(k);
    const existing = byUser.get(l.userId);
    if (existing) existing.leftSpot += 1;
    else {
      const r = row(l.userId, l.name, "");
      r.leftSpot += 1;
    }
  }

  const total = events.length;
  const rows = [...byUser.values()].sort(
    (a, b) =>
      b.assigned - a.assigned ||
      b.signedUp - a.signedUp ||
      a.name.localeCompare(b.name),
  );

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="CTA masses"
        title="CTA attendance"
        description={
          <>
            Who was placed in a party spot, out of the {total} CTA
            {total === 1 ? "" : "s"} that started in this period. This is based
            on the sign-up sheet (where each person stood when the CTA was
            last edited), not on in-game attendance. People who left their
            spot before the CTA aren&apos;t counted as assigned, and are shown
            in the &ldquo;Left spot&rdquo; column.
          </>
        }
        actions={
          <Link
            href="/cta"
            className="inline-flex h-9 items-center gap-2 rounded-md border border-border bg-surface/60 px-3 text-sm text-muted-foreground transition-colors hover:bg-surface-raised/70 hover:text-foreground"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to CTA
          </Link>
        }
      />

      <div className="flex flex-wrap gap-2">
        {RANGES.map((r) => (
          <Link
            key={r.key}
            href={`/cta/attendance?range=${r.key}`}
            className={cn(
              "rounded-md border px-3 py-1.5 text-xs font-semibold uppercase tracking-wider transition-colors",
              r.key === range.key
                ? "border-primary/50 bg-primary/15 text-primary"
                : "border-border text-muted-foreground hover:text-foreground",
            )}
          >
            {r.label}
          </Link>
        ))}
      </div>

      {rows.length === 0 ? (
        <p className="rounded-md border border-dashed border-border/60 bg-surface/40 px-3 py-6 text-center text-sm text-muted-foreground">
          No sign-ups in this period.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border bg-surface-raised/60">
          <table className="w-full min-w-[560px] text-sm">
            <thead>
              <tr className="text-[0.65rem] uppercase tracking-widest text-muted-foreground">
                <th className="px-3 py-2 text-left font-medium">Member</th>
                <th className="px-3 py-2 text-center font-medium">Assigned</th>
                <th className="px-3 py-2 text-center font-medium">Of CTAs</th>
                <th className="px-3 py-2 text-center font-medium">Signed up</th>
                <th className="px-3 py-2 text-center font-medium">Left spot</th>
                <th className="px-3 py-2 text-right font-medium">Last placed</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const pct = total ? Math.round((r.assigned / total) * 100) : 0;
                return (
                  <tr key={r.userId} className="border-t border-border/40">
                    <td className="px-3 py-1.5 text-foreground">
                      {r.name}
                      {r.status && r.status !== "ACTIVE" ? (
                        <span className="ml-2 text-[0.65rem] uppercase text-muted-foreground">
                          {r.status.toLowerCase()}
                        </span>
                      ) : null}
                    </td>
                    <td className="px-3 py-1.5 text-center font-mono font-semibold text-primary">
                      {r.assigned}
                    </td>
                    <td className="px-3 py-1.5 text-center">
                      <div className="mx-auto flex w-24 items-center gap-2">
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-border/60">
                          <div
                            className="h-full bg-primary/70"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <span className="w-9 text-right font-mono text-xs text-muted-foreground">
                          {pct}%
                        </span>
                      </div>
                    </td>
                    <td className="px-3 py-1.5 text-center font-mono text-muted-foreground">
                      {r.signedUp}
                    </td>
                    <td
                      className={cn(
                        "px-3 py-1.5 text-center font-mono",
                        r.leftSpot > 0 ? "text-destructive" : "text-muted-foreground",
                      )}
                    >
                      {r.leftSpot}
                    </td>
                    <td className="px-3 py-1.5 text-right text-xs text-muted-foreground">
                      {fmtDate(r.lastAssigned)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

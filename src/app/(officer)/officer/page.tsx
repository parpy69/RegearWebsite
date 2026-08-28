import type { Metadata } from "next";
import Link from "next/link";
import { UserRole } from "@prisma/client";
import { ArrowRight, ClipboardList, Clock, PackageCheck } from "lucide-react";
import { requireMinRole } from "@/lib/auth";
import { PageHeader } from "@/components/ui/container";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { TallyTable } from "@/components/regear/tally-table";
import { listCategories } from "@/lib/categories";
import { addDays, formatDateLong, formatDateShort, todayInTimezone } from "@/lib/date";
import { env } from "@/lib/env";
import {
  categoryTotals,
  globalTotals,
  submissionStatusCounts,
  summarize,
} from "@/lib/aggregation";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Officer dashboard" };
export const dynamic = "force-dynamic";

export default async function OfficerHome() {
  const { user } = await requireMinRole(UserRole.OFFICER);

  const today = todayInTimezone(env.GUILD_TIMEZONE);
  const weekAgo = addDays(today, -6); // 7-day window inclusive

  const [categories, todayTotals, weekTotals, todayCounts, pendingCounts] =
    await Promise.all([
      listCategories(),
      globalTotals({ from: today, to: today }),
      globalTotals({ from: weekAgo, to: today }),
      submissionStatusCounts({ regearThread: { date: today } }),
      submissionStatusCounts({ status: "PENDING" }),
    ]);

  const todayIso = today.toISOString().slice(0, 10);

  // Per-category slice for today.
  const perCategory = await Promise.all(
    categories.map(async (c) => ({
      category: c,
      totals: await categoryTotals(c.slug, { from: today, to: today }),
      pending: await submissionStatusCounts({
        regearThread: { date: today, categoryId: c.id },
        status: "PENDING",
      }),
    })),
  );

  const todaySummary = summarize(todayTotals);
  const weekSummary = summarize(weekTotals);

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow={`Officer • ${user.name}`}
        title="Regear dashboard"
        description={`Live tallies for ${formatDateLong(today)}. Numbers update the moment officers approve, reject, or regear submissions.`}
      />

      <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatBox
          label="Pending review"
          value={pendingCounts.pending}
          hint="across all threads"
          tone="warning"
          icon={<ClipboardList className="h-4 w-4" />}
        />
        <StatBox
          label="Approved today"
          value={todayCounts.approved + todayCounts.regeared}
          hint={`${todayCounts.regeared} regeared`}
          tone="success"
          icon={<PackageCheck className="h-4 w-4" />}
        />
        <StatBox
          label="Items outstanding · today"
          value={todaySummary.totalRemaining}
          hint={`${todaySummary.uniqueItems} unique items`}
          tone="primary"
          icon={<Clock className="h-4 w-4" />}
        />
        <StatBox
          label="Items outstanding · 7 days"
          value={weekSummary.totalRemaining}
          hint={`req ${weekSummary.totalRequested} · reg ${weekSummary.totalRegeared}`}
          tone="muted"
          icon={<Clock className="h-4 w-4" />}
        />
      </section>

      <section className="space-y-3">
        <SectionHeading
          title="Per-category · today"
          subtitle={formatDateShort(today)}
        />
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
          {perCategory.map(({ category, totals, pending }) => {
            const s = summarize(totals);
            return (
              <Link
                key={category.id}
                href={`/regear/${category.slug}/${todayIso}`}
                className="group"
              >
                <Card className="h-full transition-colors hover:border-primary/60">
                  <CardContent className="space-y-3 py-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-[0.65rem] uppercase tracking-widest text-muted-foreground">
                          {category.slug}
                        </div>
                        <div className="text-base font-semibold text-foreground">
                          {category.name}
                        </div>
                      </div>
                      <ArrowRight className="h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-xs">
                      <Mini label="Req" value={s.totalRequested} />
                      <Mini label="Rem" value={s.totalRemaining} emphasis />
                      <Mini label="Reg" value={s.totalRegeared} />
                    </div>
                    {pending.pending > 0 ? (
                      <Badge tone="warning">
                        {pending.pending} pending review
                      </Badge>
                    ) : (
                      <Badge tone="muted">All caught up</Badge>
                    )}
                  </CardContent>
                </Card>
              </Link>
            );
          })}
        </div>
      </section>

      <section className="space-y-3">
        <SectionHeading
          title="Guild-wide totals · last 7 days"
          subtitle="Everything not-yet-regeared across every category"
        />
        <TallyTable
          title="Rolling weekly tally"
          eyebrow={`${formatDateShort(weekAgo)} → ${formatDateShort(today)}`}
          aggregates={weekTotals}
          emptyLabel="No approved submissions in the last week."
        />
      </section>
    </div>
  );
}

function SectionHeading({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <div className="flex items-end justify-between border-b border-border/60 pb-2">
      <h2 className="font-display text-lg font-semibold tracking-wide text-foreground">
        {title}
      </h2>
      {subtitle ? (
        <span className="text-xs uppercase tracking-widest text-muted-foreground">
          {subtitle}
        </span>
      ) : null}
    </div>
  );
}

function StatBox({
  label,
  value,
  hint,
  tone,
  icon,
}: {
  label: string;
  value: number;
  hint?: string;
  tone: "primary" | "success" | "warning" | "muted";
  icon?: React.ReactNode;
}) {
  const toneClasses = {
    primary: "border-primary/40 bg-primary/5",
    success: "border-emerald-500/30 bg-emerald-500/5",
    warning: "border-amber-500/30 bg-amber-500/5",
    muted: "border-border bg-surface/40",
  }[tone];
  return (
    <div className={cn("rounded-md border p-3", toneClasses)}>
      <div className="flex items-center gap-1.5 text-[0.65rem] uppercase tracking-widest text-muted-foreground">
        {icon}
        {label}
      </div>
      <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-foreground">
        {value}
      </div>
      {hint ? (
        <div className="text-[0.65rem] uppercase tracking-widest text-muted-foreground/80">
          {hint}
        </div>
      ) : null}
    </div>
  );
}

function Mini({
  label,
  value,
  emphasis,
}: {
  label: string;
  value: number;
  emphasis?: boolean;
}) {
  return (
    <div
      className={cn(
        "rounded-md border border-border/60 bg-surface/40 px-2 py-1 text-center",
        emphasis && "border-primary/40 bg-primary/10",
      )}
    >
      <div className="text-[0.6rem] uppercase tracking-widest text-muted-foreground">
        {label}
      </div>
      <div
        className={cn(
          "font-mono text-sm tabular-nums text-foreground",
          emphasis && "text-primary",
        )}
      >
        {value}
      </div>
    </div>
  );
}

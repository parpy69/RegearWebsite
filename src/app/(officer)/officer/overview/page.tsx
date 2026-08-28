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
  categoryTotalsByCategoryIdForDate,
  globalTotals,
  pendingCountsByCategoryIdForDate,
  submissionStatusCounts,
  summarize,
} from "@/lib/aggregation";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Officer overview" };
export const dynamic = "force-dynamic";

export default async function OfficerOverview() {
  const { user } = await requireMinRole(UserRole.OFFICER);

  const today = todayInTimezone(env.GUILD_TIMEZONE);
  const weekAgo = addDays(today, -6);

  const [
    categories,
    todayTotals,
    weekTotals,
    todayCounts,
    pendingCounts,
    totalsByCategory,
    pendingByCategory,
  ] = await Promise.all([
    listCategories(),
    globalTotals({ from: today, to: today }),
    globalTotals({ from: weekAgo, to: today }),
    submissionStatusCounts({ regearThread: { date: today } }),
    submissionStatusCounts({ status: "PENDING" }),
    categoryTotalsByCategoryIdForDate(today),
    pendingCountsByCategoryIdForDate(today),
  ]);

  const todayIso = today.toISOString().slice(0, 10);

  const perCategory = categories.map((c) => ({
    category: c,
    totals: totalsByCategory.get(c.id) ?? [],
    pending: {
      pending: pendingByCategory.get(c.id) ?? 0,
      approved: 0,
      regeared: 0,
      rejected: 0,
      total: pendingByCategory.get(c.id) ?? 0,
    },
  }));

  const todaySummary = summarize(todayTotals);
  const weekSummary = summarize(weekTotals);
  const roleLabel =
    user.role === UserRole.OWNER
      ? "Owner"
      : user.role === UserRole.ADMIN
        ? "Admin"
        : "Officer";

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow={`${roleLabel} • ${user.albionName}`}
        title="Guild overview"
        description={`Rolling numbers across every category for ${formatDateLong(today)}. For the day-to-day review queue, use the Queue tab.`}
      />

      <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatBox
          label="Regears pending"
          value={pendingCounts.pending}
          unit="submission"
          hint="across all threads"
          tone="warning"
          icon={<ClipboardList className="h-4 w-4" />}
        />
        <StatBox
          label="Regears approved · today"
          value={todayCounts.approved + todayCounts.regeared}
          unit="submission"
          tone="success"
          icon={<PackageCheck className="h-4 w-4" />}
        />
        <StatBox
          label="Items approved · today"
          value={todaySummary.totalApproved}
          unit="item"
          tone="primary"
          icon={<Clock className="h-4 w-4" />}
        />
        <StatBox
          label="Items requested · 7 days"
          value={weekSummary.totalRequested}
          unit="item"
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
                href={`/officer?category=${category.slug}&date=${todayIso}`}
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
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <Mini
                        label="Items requested"
                        value={s.totalRequested}
                        unit="item"
                      />
                      <Mini
                        label="Items approved"
                        value={s.totalApproved}
                        unit="item"
                        emphasis
                      />
                    </div>
                    {pending.pending > 0 ? (
                      <Badge tone="warning">
                        {pending.pending} pending review
                      </Badge>
                    ) : null}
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
          subtitle="Every approved regear across every category"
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
  unit,
  hint,
  tone,
  icon,
}: {
  label: string;
  value: number;
  /**
   * Human-readable unit for the number ("item", "submission"). Rendered inline
   * next to the value so "4" reads unambiguously as "4 items" and not "4
   * regears". Auto-pluralized.
   */
  unit?: string;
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
      <div className="mt-1 flex items-baseline gap-1.5">
        <span className="font-mono text-2xl font-semibold tabular-nums text-foreground">
          {value}
        </span>
        {unit ? (
          <span className="text-xs uppercase tracking-widest text-muted-foreground">
            {value === 1 ? unit : `${unit}s`}
          </span>
        ) : null}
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
  unit,
  emphasis,
}: {
  label: string;
  value: number;
  unit?: string;
  emphasis?: boolean;
}) {
  return (
    <div
      className={cn(
        "rounded-md border border-border/60 bg-surface/40 px-2 py-1.5 text-center",
        emphasis && "border-primary/40 bg-primary/10",
      )}
    >
      <div className="text-[0.6rem] uppercase tracking-widest text-muted-foreground">
        {label}
      </div>
      <div
        className={cn(
          "mt-0.5 flex items-baseline justify-center gap-1",
          emphasis && "text-primary",
        )}
      >
        <span
          className={cn(
            "font-mono text-sm font-semibold tabular-nums text-foreground",
            emphasis && "text-primary",
          )}
        >
          {value}
        </span>
        {unit ? (
          <span className="text-[0.6rem] uppercase tracking-widest text-muted-foreground">
            {value === 1 ? unit : `${unit}s`}
          </span>
        ) : null}
      </div>
    </div>
  );
}

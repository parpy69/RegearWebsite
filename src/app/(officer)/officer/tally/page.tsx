import type { Metadata } from "next";
import { UserRole } from "@prisma/client";
import { requireMinRole } from "@/lib/auth";
import { PageHeader } from "@/components/ui/container";
import { TallyTable } from "@/components/regear/tally-table";
import { TallyRangePicker } from "@/components/regear/tally-range-picker";
import { categoryTotals } from "@/lib/aggregation";
import { listCategories } from "@/lib/categories";
import {
  formatDateLong,
  parseDateOnly,
  todayInTimezone,
  todayYmd,
} from "@/lib/date";
import { env } from "@/lib/env";

export const metadata: Metadata = { title: "Tally" };
export const dynamic = "force-dynamic";

interface SearchParams {
  from?: string;
  to?: string;
}

export default async function TallyPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  await requireMinRole(UserRole.OFFICER);

  const raw = await searchParams;
  // Malformed date strings silently fall back to "no filter" rather than
  // 404ing — the picker is designed to let officers freely edit both fields.
  const fromDate = raw.from ? parseDateOnly(raw.from) : null;
  const toDate = raw.to ? parseDateOnly(raw.to) : null;

  // Auto-swap when from > to so a mis-click doesn't produce an empty set.
  let effectiveFrom = fromDate;
  let effectiveTo = toDate;
  if (effectiveFrom && effectiveTo && effectiveFrom > effectiveTo) {
    [effectiveFrom, effectiveTo] = [effectiveTo, effectiveFrom];
  }

  const today = todayInTimezone(env.GUILD_TIMEZONE);
  const todayIso = todayYmd(env.GUILD_TIMEZONE);

  const categories = await listCategories();
  const perCategory = await Promise.all(
    categories.map((c) =>
      categoryTotals(c.slug, {
        from: effectiveFrom ?? undefined,
        to: effectiveTo ?? undefined,
      }),
    ),
  );

  const rangeLabel = formatRangeLabel(effectiveFrom, effectiveTo, today);
  const dayCount =
    effectiveFrom && effectiveTo
      ? Math.round(
          (effectiveTo.getTime() - effectiveFrom.getTime()) / 86_400_000,
        ) + 1
      : null;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Officer • Tally"
        title={effectiveFrom || effectiveTo ? "Tally" : "All-time tally"}
        description={
          effectiveFrom || effectiveTo
            ? `${rangeLabel}${dayCount ? ` · ${dayCount} day${dayCount === 1 ? "" : "s"}` : ""} · every APPROVED and REGEARED submission.`
            : "Every APPROVED and REGEARED submission across every category."
        }
      />

      <TallyRangePicker
        today={todayIso}
        current={{
          from: effectiveFrom ? isoOf(effectiveFrom) : null,
          to: effectiveTo ? isoOf(effectiveTo) : null,
        }}
      />

      <section className="space-y-3">
        <div className="border-b border-border/60 pb-2">
          <h2 className="font-display text-lg font-semibold tracking-wide text-foreground">
            Per category
          </h2>
        </div>
        <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
          {categories.map((c, idx) => (
            <TallyTable
              key={c.id}
              title={c.name}
              eyebrow={c.slug}
              aggregates={perCategory[idx] ?? []}
              emptyLabel={
                effectiveFrom || effectiveTo
                  ? "No submissions in this category for the selected range."
                  : "No submissions in this category yet."
              }
            />
          ))}
        </div>
      </section>
    </div>
  );
}

function isoOf(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function formatRangeLabel(
  from: Date | null,
  to: Date | null,
  today: Date,
): string {
  if (!from && !to) return "All time";
  if (from && to) {
    if (from.getTime() === to.getTime()) return formatDateLong(from);
    return `${formatDateLong(from)} → ${formatDateLong(to)}`;
  }
  if (from && !to) {
    return `${formatDateLong(from)} → ${formatDateLong(today)}`;
  }
  if (!from && to) {
    return `Up to ${formatDateLong(to)}`;
  }
  return "";
}

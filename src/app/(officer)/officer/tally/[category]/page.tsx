import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { UserRole } from "@prisma/client";
import { requireMinRole } from "@/lib/auth";
import { hasAtLeastRole } from "@/lib/permissions";
import { PageHeader } from "@/components/ui/container";
import { TallyTable } from "@/components/regear/tally-table";
import { TallyRangePicker } from "@/components/regear/tally-range-picker";
import { categoryTotals } from "@/lib/aggregation";
import { getCategoryBySlug, isThreadCategorySlug } from "@/lib/categories";
import { todayYmd } from "@/lib/date";
import { env } from "@/lib/env";
import { loadCategoryDroppedCounts } from "@/lib/tally-dropped-count";
import { loadCategoryRequesters } from "@/lib/tally-requesters";
import {
  resolveTallyRange,
  tallyRangeKey,
  tallyRangeQuery,
} from "@/lib/tally-range";

export const dynamic = "force-dynamic";

interface Params {
  category: string;
}

interface SearchParams {
  from?: string;
  to?: string;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<Params>;
}): Promise<Metadata> {
  const { category } = await params;
  const row = await getCategoryBySlug(category);
  return { title: row ? `${row.name} tally` : "Tally" };
}

export default async function CategoryTallyPage({
  params,
  searchParams,
}: {
  params: Promise<Params>;
  searchParams: Promise<SearchParams>;
}) {
  const { user } = await requireMinRole(UserRole.OFFICER);
  const canToggleDrop = hasAtLeastRole(user.role, UserRole.ADMIN);

  const { category: slug } = await params;
  if (!isThreadCategorySlug(slug)) notFound();

  const category = await getCategoryBySlug(slug);
  if (!category) notFound();

  const raw = await searchParams;
  const range = resolveTallyRange(raw);
  const todayIso = todayYmd(env.GUILD_TIMEZONE);
  const qs = tallyRangeQuery(range.fromIso, range.toIso);
  const rangeKey = tallyRangeKey(range.fromIso, range.toIso);
  const basePath = `/officer/tally/${slug}`;

  const [aggregates, dropState, requesters] = await Promise.all([
    categoryTotals(slug, {
      from: range.from ?? undefined,
      to: range.to ?? undefined,
    }),
    loadCategoryDroppedCounts({
      categoryId: category.id,
      categorySlug: slug,
      view: { from: range.from, to: range.to },
      viewRangeKey: rangeKey,
    }),
    loadCategoryRequesters(slug, {
      from: range.from ?? undefined,
      to: range.to ?? undefined,
    }),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Officer • Tally"
        title={`${category.name} tally`}
        description={
          range.from || range.to
            ? `${range.label}${range.dayCount ? ` · ${range.dayCount} day${range.dayCount === 1 ? "" : "s"}` : ""} · APPROVED + DELIVERED.`
            : "All-time APPROVED and DELIVERED submissions for this category."
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/officer/tally/${slug}/delivery${qs}`}
            className="inline-flex h-9 items-center gap-2 rounded-md border border-emerald-300/80 bg-emerald-100/60 px-3 text-sm font-medium text-emerald-900 transition-colors hover:bg-emerald-100 dark:bg-emerald-400/10 dark:text-emerald-200"
          >
            Delivery list
          </Link>
          <Link
            href={`/officer/tally${qs}`}
            className="inline-flex h-9 items-center gap-2 rounded-md border border-border bg-surface/60 px-3 text-sm text-muted-foreground transition-colors hover:bg-surface-raised/70 hover:text-foreground"
          >
            <ArrowLeft className="h-4 w-4" />
            All categories
          </Link>
          </div>
        }
      />

      <TallyRangePicker
        today={todayIso}
        current={{ from: range.fromIso, to: range.toIso }}
        basePath={basePath}
      />

      <TallyTable
        key={rangeKey}
        title={category.name}
        aggregates={aggregates}
        requesters={requesters}
        emptyLabel={
          range.from || range.to
            ? "No submissions in this category for the selected range."
            : "No submissions in this category yet."
        }
        drop={{
          categorySlug: slug,
          rangeKey,
          fromIso: range.fromIso,
          toIso: range.toIso,
          initialDropped: dropState.currentDropped,
          baseDroppedCount: dropState.baseDroppedCount,
          canToggle: canToggleDrop,
        }}
      />
    </div>
  );
}

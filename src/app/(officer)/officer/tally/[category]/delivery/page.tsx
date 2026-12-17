import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { UserRole } from "@prisma/client";
import { requireMinRole } from "@/lib/auth";
import { PageHeader } from "@/components/ui/container";
import { TallyRangePicker } from "@/components/regear/tally-range-picker";
import { DeliveryList } from "@/components/regear/delivery-list";
import { getCategoryBySlug, isThreadCategorySlug } from "@/lib/categories";
import { loadDeliveryList } from "@/lib/delivery-list";
import { todayYmd } from "@/lib/date";
import { env } from "@/lib/env";
import { resolveTallyRange } from "@/lib/tally-range";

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
  return { title: row ? `${row.name} delivery list` : "Delivery list" };
}

/** Officer+: who to deliver to, what to drop in each chest, tick to deliver. */
export default async function CategoryDeliveryPage({
  params,
  searchParams,
}: {
  params: Promise<Params>;
  searchParams: Promise<SearchParams>;
}) {
  await requireMinRole(UserRole.OFFICER);

  const { category: slug } = await params;
  if (!isThreadCategorySlug(slug)) notFound();
  const category = await getCategoryBySlug(slug);
  if (!category) notFound();

  const range = resolveTallyRange(await searchParams);
  const todayIso = todayYmd(env.GUILD_TIMEZONE);
  const basePath = `/officer/tally/${slug}/delivery`;
  const bounded = Boolean(range.from && range.to);

  const players =
    range.from && range.to
      ? await loadDeliveryList(slug, { from: range.from, to: range.to })
      : [];

  return (
    <div className="space-y-6">
      <Link
        href={`/officer/tally/${slug}${
          range.fromIso && range.toIso ? `?from=${range.fromIso}&to=${range.toIso}` : ""
        }`}
        className="inline-flex items-center gap-1.5 text-xs uppercase tracking-widest text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> {category.name} tally
      </Link>
      <PageHeader
        eyebrow={`Officer • ${category.name}`}
        title="Delivery list"
        description={
          bounded
            ? `${range.label}${range.dayCount ? ` · ${range.dayCount} day${range.dayCount === 1 ? "" : "s"}` : ""} · approved regears only.`
            : "Pick a start and end date to build the list."
        }
      />
      <TallyRangePicker
        today={todayIso}
        current={{ from: range.fromIso, to: range.toIso }}
        basePath={basePath}
      />
      {bounded && range.fromIso && range.toIso ? (
        <DeliveryList
          key={`${range.fromIso}_${range.toIso}`}
          categorySlug={slug}
          fromIso={range.fromIso}
          toIso={range.toIso}
          players={players}
        />
      ) : (
        <p className="rounded-md border border-dashed border-border/60 bg-surface/40 px-3 py-6 text-center text-sm text-muted-foreground">
          Choose a date range above (for example Last 7 days) to see who to deliver to.
        </p>
      )}
    </div>
  );
}

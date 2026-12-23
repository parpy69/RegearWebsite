import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, BarChart3, Boxes } from "lucide-react";
import { UserRole } from "@prisma/client";
import { requireMinRole } from "@/lib/auth";
import { hasAtLeastRole } from "@/lib/permissions";
import { PageHeader } from "@/components/ui/container";
import { TallyRangePicker } from "@/components/regear/tally-range-picker";
import { categoryTotalsByCategoryId, summarize } from "@/lib/aggregation";
import { listThreadCategories } from "@/lib/categories";
import { todayYmd } from "@/lib/date";
import { env } from "@/lib/env";
import { resolveTallyRange, tallyRangeQuery } from "@/lib/tally-range";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Tally" };
export const dynamic = "force-dynamic";

interface SearchParams {
  from?: string;
  to?: string;
}

export default async function TallyIndexPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const session = await requireMinRole(UserRole.OFFICER);
  const isAdmin = hasAtLeastRole(session.user.role, UserRole.ADMIN);

  const raw = await searchParams;
  const range = resolveTallyRange(raw);
  const todayIso = todayYmd(env.GUILD_TIMEZONE);
  const qs = tallyRangeQuery(range.fromIso, range.toIso);

  const [categories, totalsByCategory] = await Promise.all([
    listThreadCategories(),
    categoryTotalsByCategoryId({
      from: range.from ?? undefined,
      to: range.to ?? undefined,
    }),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Officer • Tally"
        title={range.from || range.to ? "Tally" : "All-time tally"}
        description={
          range.from || range.to
            ? `${range.label}${range.dayCount ? ` · ${range.dayCount} day${range.dayCount === 1 ? "" : "s"}` : ""} · pick a category.`
            : "Pick a category to open its item tally. Date range applies to every category."
        }
      />

      <TallyRangePicker
        today={todayIso}
        current={{ from: range.fromIso, to: range.toIso }}
      />

      {isAdmin && (
        <Link
          href={`/officer/tally/usage${qs}`}
          className="group surface-panel flex items-center justify-between gap-3 border border-amber-300/70 bg-amber-100/40 p-4 transition-colors hover:border-amber-400 dark:bg-amber-400/10"
        >
          <div className="flex items-center gap-3">
            <BarChart3 className="h-5 w-5 text-amber-800 dark:text-amber-300" />
            <div>
              <p className="font-display text-base font-semibold tracking-wide text-foreground">
                Gear usage
              </p>
              <p className="text-xs text-muted-foreground">
                Most requested items and which roles use them.
              </p>
            </div>
          </div>
          <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
        </Link>
      )}

      {isAdmin && (
        <Link
          href="/officer/tally/inventory"
          className="group surface-panel flex items-center justify-between gap-3 border border-[#BFDDA0] bg-[#EBF5E1]/70 p-4 transition-colors hover:border-[#8fbf62] dark:border-[#3b6b4a] dark:bg-[#1b3324]"
        >
          <div className="flex items-center gap-3">
            <Boxes className="h-5 w-5 text-[#27500A] dark:text-[#c2ebc9]" />
            <div>
              <p className="font-display text-base font-semibold tracking-wide text-foreground">
                Guild Inventory
              </p>
              <p className="text-xs text-muted-foreground">
                Pieces left for regears, after everything ticked Dropped.
              </p>
            </div>
          </div>
          <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
        </Link>
      )}

      <section className="space-y-3">
        <div className="border-b border-border/60 pb-2">
          <h2 className="font-display text-lg font-semibold tracking-wide text-foreground">
            Categories
          </h2>
          <p className="text-sm text-muted-foreground">
            Open a thread tally — Tank, DPS, Healer, and so on.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {categories.map((c) => {
            const aggregates = totalsByCategory.get(c.id) ?? [];
            const summary = summarize(aggregates);
            const href = `/officer/tally/${c.slug}${qs}`;

            return (
              <Link
                key={c.id}
                href={href}
                className="group surface-panel flex flex-col gap-4 border border-border/70 p-5 transition-colors hover:border-primary/50 hover:bg-surface-raised/40"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-[0.65rem] font-semibold uppercase tracking-[0.25em] text-muted-foreground">
                      Thread
                    </p>
                    <h3 className="mt-1 font-display text-2xl font-semibold tracking-wide text-foreground">
                      {c.name}
                    </h3>
                  </div>
                  <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
                </div>

                {summary.uniqueItems === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    No submissions in this range.
                  </p>
                ) : (
                  <div className="grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
                    <MiniStat label="Items" value={summary.uniqueItems} />
                    <MiniStat label="Requested" value={summary.totalRequested} />
                    <MiniStat
                      label="Approved"
                      value={summary.totalApproved}
                      emphasis
                    />
                    <MiniStat
                      label="Delivered"
                      value={summary.totalRegeared}
                      delivered
                    />
                  </div>
                )}
              </Link>
            );
          })}
        </div>
      </section>
    </div>
  );
}

function MiniStat({
  label,
  value,
  emphasis,
  delivered,
}: {
  label: string;
  value: number;
  emphasis?: boolean;
  delivered?: boolean;
}) {
  return (
    <div className="rounded-md border border-border/60 bg-surface/50 px-2 py-2">
      <div className="text-[0.6rem] uppercase tracking-widest text-muted-foreground">
        {label}
      </div>
      <div
        className={cn(
          "mt-0.5 font-mono text-lg tabular-nums text-foreground",
          emphasis && value > 0 && "text-primary",
          delivered && value > 0 && "text-emerald-800 dark:text-emerald-400",
        )}
      >
        {value}
      </div>
    </div>
  );
}

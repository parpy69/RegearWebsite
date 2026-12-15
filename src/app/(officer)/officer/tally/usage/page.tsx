import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { UserRole } from "@prisma/client";
import { requireMinRole } from "@/lib/auth";
import { PageHeader } from "@/components/ui/container";
import { TallyRangePicker } from "@/components/regear/tally-range-picker";
import { GearUsagePanel } from "@/components/regear/gear-usage-panel";
import { DeathUsagePanel } from "@/components/regear/death-usage-panel";
import { gearUsage } from "@/lib/gear-usage";
import { deathUsage } from "@/lib/death-usage";
import { cn } from "@/lib/utils";
import { todayYmd } from "@/lib/date";
import { env } from "@/lib/env";
import { resolveTallyRange, tallyRangeQuery } from "@/lib/tally-range";

export const metadata: Metadata = { title: "Gear usage" };
export const dynamic = "force-dynamic";

interface SearchParams {
  from?: string;
  to?: string;
  view?: string;
}

/** Admin-only: which gear is requested most, and which roles use it. */
export default async function GearUsagePage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  await requireMinRole(UserRole.ADMIN);

  const raw = await searchParams;
  const range = resolveTallyRange(raw);
  const view = raw.view === "deaths" ? "deaths" : "gear";
  const todayIso = todayYmd(env.GUILD_TIMEZONE);
  const rangeOpts = { from: range.from ?? undefined, to: range.to ?? undefined };
  const qs = tallyRangeQuery(range.fromIso, range.toIso);
  const deathHref = `/officer/tally/usage${qs ? `${qs}&` : "?"}view=deaths`;
  const gearHref = `/officer/tally/usage${qs}`;

  return (
    <div className="space-y-6">
      <Link
        href="/officer/tally"
        className="inline-flex items-center gap-1.5 text-xs uppercase tracking-widest text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> Tally
      </Link>
      <PageHeader
        eyebrow="Admin • Tally"
        title={view === "deaths" ? "Death analysis" : "Gear usage"}
        description={
          view === "deaths"
            ? `${range.from || range.to ? range.label : "All-time"} · requests per role and OC Break.`
            : range.from || range.to
              ? `${range.label} · approved and delivered items only.`
              : "All-time · approved and delivered items only. Pick an item to see which roles use it."
        }
      />
      <div className="flex gap-2 text-sm">
        {(
          [
            ["gear", "Gear", gearHref],
            ["deaths", "Deaths", deathHref],
          ] as const
        ).map(([key, label, href]) => (
          <Link
            key={key}
            href={href}
            className={cn(
              "rounded-md border px-4 py-1.5 transition-colors",
              view === key
                ? "border-amber-300/80 bg-amber-100/60 text-amber-900 dark:bg-amber-400/15 dark:text-amber-200"
                : "border-border/70 text-muted-foreground hover:text-foreground",
            )}
          >
            {label}
          </Link>
        ))}
      </div>
      <TallyRangePicker
        today={todayIso}
        current={{ from: range.fromIso, to: range.toIso }}
        basePath="/officer/tally/usage"
      />
      {view === "deaths" ? (
        <DeathUsagePanel data={await deathUsage(rangeOpts)} />
      ) : (
        <GearUsagePanel items={await gearUsage(rangeOpts)} />
      )}
    </div>
  );
}

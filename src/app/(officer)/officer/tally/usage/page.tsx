import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { UserRole } from "@prisma/client";
import { requireMinRole } from "@/lib/auth";
import { PageHeader } from "@/components/ui/container";
import { TallyRangePicker } from "@/components/regear/tally-range-picker";
import { GearUsagePanel } from "@/components/regear/gear-usage-panel";
import { gearUsage } from "@/lib/gear-usage";
import { todayYmd } from "@/lib/date";
import { env } from "@/lib/env";
import { resolveTallyRange } from "@/lib/tally-range";

export const metadata: Metadata = { title: "Gear usage" };
export const dynamic = "force-dynamic";

interface SearchParams {
  from?: string;
  to?: string;
}

/** Admin-only: which gear is requested most, and which roles use it. */
export default async function GearUsagePage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  await requireMinRole(UserRole.ADMIN);

  const range = resolveTallyRange(await searchParams);
  const todayIso = todayYmd(env.GUILD_TIMEZONE);
  const items = await gearUsage({
    from: range.from ?? undefined,
    to: range.to ?? undefined,
  });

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
        title="Gear usage"
        description={
          range.from || range.to
            ? `${range.label} · approved and delivered items only.`
            : "All-time · approved and delivered items only. Pick an item to see which roles use it."
        }
      />
      <TallyRangePicker
        today={todayIso}
        current={{ from: range.fromIso, to: range.toIso }}
        basePath="/officer/tally/usage"
      />
      <GearUsagePanel items={items} />
    </div>
  );
}

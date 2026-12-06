import type { Metadata } from "next";
import Link from "next/link";
import { UserRole } from "@prisma/client";
import { ArrowLeft, ExternalLink, Skull } from "lucide-react";
import { requireMinRole } from "@/lib/auth";
import { PageHeader } from "@/components/ui/container";
import { Badge } from "@/components/ui/badge";
import { OfficerQueueControls } from "@/components/regear/officer-queue-controls";
import { ItemRequirements } from "@/components/regear/item-requirements";
import { ThreadLockControl } from "@/components/regear/thread-lock-control";
import { ThreadLockedBanner } from "@/components/regear/thread-locked-banner";
import { isThreadCategorySlug } from "@/lib/category-seeds";
import { getCategoryBySlug, listThreadCategories } from "@/lib/categories";
import { findThread } from "@/lib/threads";
import { threadTotals, submissionStatusCounts } from "@/lib/aggregation";
import {
  formatDateLong,
  formatDateOnly,
  parseDateOnly,
  todayInTimezone,
} from "@/lib/date";
import { env } from "@/lib/env";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Officer queue" };
export const dynamic = "force-dynamic";

/**
 * Officer queue — the workhorse view.
 *
 * Officers pick a `category` and `date` via query params; the page renders:
 *   - a stats strip (Deaths / Approved / Regeared)
 *   - the item requirements table
 *   - every submission for that thread with inline officer actions
 *
 * URL is the source of truth so refresh / share-a-link both restore state.
 */
export default async function OfficerQueuePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { user } = await requireMinRole(UserRole.OFFICER);

  const params = await searchParams;
  const today = todayInTimezone(env.GUILD_TIMEZONE);
  const todayIso = formatDateOnly(today);

  // Resolve category (fallback: DPS — the busiest bucket).
  const requestedCategory =
    typeof params.category === "string" ? params.category : undefined;
  const categorySlug =
    requestedCategory && isThreadCategorySlug(requestedCategory)
      ? requestedCategory
      : "dps";

  // Resolve date (fallback: today).
  const requestedDate = typeof params.date === "string" ? params.date : undefined;
  const parsedDate = requestedDate ? parseDateOnly(requestedDate) : null;
  const date = parsedDate ?? today;
  const dateIso = formatDateOnly(date);
  const isFuture = date.getTime() > today.getTime();

  const [category, threadCategories] = await Promise.all([
    getCategoryBySlug(categorySlug),
    listThreadCategories(),
  ]);
  if (!category) {
    // Shouldn't happen — isThreadCategorySlug already gated this — but if the
    // role was removed from the database we fail gracefully.
    return (
      <EmptyState
        title="Category not found"
        description="This category isn't set up yet. Contact an admin."
      />
    );
  }

  // Find the thread (do NOT create — officers viewing historical threads
  // shouldn't materialize empty rows in the past).
  const threadResult = await findThread(categorySlug, date);
  const thread = threadResult?.thread ?? null;
  const isLocked = thread?.isLocked ?? false;

  const [tally, counts] = thread
    ? await Promise.all([
        threadTotals(thread.id),
        submissionStatusCounts({ regearThreadId: thread.id }),
      ])
    : [
        [],
        {
          pending: 0,
          approved: 0,
          regeared: 0,
          rejected: 0,
          total: 0,
        } as Awaited<ReturnType<typeof submissionStatusCounts>>,
      ];

  const deathCount = counts.pending + counts.approved + counts.regeared; // exclude rejects
  const approvedCount = counts.approved + counts.regeared;
  const regearedCount = counts.regeared;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
        <Link
          href="/overview"
          className="inline-flex items-center gap-1.5 text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" />
          Overview
        </Link>
        <Link
          href={`/regear/${categorySlug}/${dateIso}`}
          className="inline-flex items-center gap-1.5 text-xs uppercase tracking-widest text-muted-foreground transition-colors hover:text-foreground"
        >
          Public thread
          <ExternalLink className="h-3.5 w-3.5" />
        </Link>
      </div>

      <OfficerQueueControls
        categories={threadCategories}
        categorySlug={categorySlug}
        dateIso={dateIso}
        todayIso={todayIso}
      />

      <PageHeader
        eyebrow={`Officer • ${user.albionName}`}
        title={`${category.name.toUpperCase()} REGEAR`}
        description={formatDateLong(date)}
        actions={
          <div className="flex items-center gap-2">
            <Badge tone={dateIso === todayIso ? "primary" : "muted"}>
              {dateIso === todayIso ? "Today" : "Archive"}
            </Badge>
            <Badge tone="muted" className="font-mono">
              {dateIso}
            </Badge>
            {!isFuture ? (
              <ThreadLockControl
                categorySlug={categorySlug}
                dateIso={dateIso}
                isLocked={isLocked}
              />
            ) : null}
          </div>
        }
      />

      {isLocked ? (
        <ThreadLockedBanner
          categorySlug={categorySlug}
          dateIso={dateIso}
          showUnlock
        />
      ) : null}

      {isFuture ? (
        <EmptyState
          title="This date is in the future"
          description="Pick today or an earlier day to review submissions."
        />
      ) : (
        <>
          <section className="grid grid-cols-3 gap-2 md:gap-3">
            <BigStat
              label="Deaths"
              value={deathCount}
              hint={counts.rejected > 0 ? `+${counts.rejected} denied` : "logged"}
              icon={<Skull className="h-4 w-4" />}
              tone="muted"
            />
            <BigStat
              label="Approved"
              value={approvedCount}
              hint="counted in tally"
              tone="success"
            />
            <BigStat
              label="Delivered"
              value={regearedCount}
              hint="already delivered"
              tone="primary"
            />
          </section>

          <section>
            <ItemRequirements aggregates={tally} />
          </section>
        </>
      )}
    </div>
  );
}

function BigStat({
  label,
  value,
  hint,
  tone,
  icon,
}: {
  label: string;
  value: number;
  hint?: string;
  tone: "primary" | "success" | "muted";
  icon?: React.ReactNode;
}) {
  const toneClasses = {
    primary: "border-sky-500/40 bg-sky-500/5",
    success: "border-emerald-500/30 bg-emerald-500/5",
    muted: "border-border bg-surface/40",
  }[tone];
  const valueTone = {
    primary: "text-sky-800 dark:text-sky-300",
    success: "text-emerald-800 dark:text-emerald-300",
    muted: "text-foreground",
  }[tone];
  return (
    <div className={cn("rounded-md border p-3", toneClasses)}>
      <div className="flex items-center gap-1.5 text-[0.65rem] uppercase tracking-widest text-muted-foreground">
        {icon}
        {label}
      </div>
      <div className={cn("mt-1 font-mono text-3xl font-bold tabular-nums", valueTone)}>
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

function EmptyState({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <div className="rounded-md border border-dashed border-border/60 bg-surface/40 p-10 text-center">
      <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-surface">
        <Skull className="h-5 w-5 text-muted-foreground" />
      </div>
      <div className="text-sm font-semibold text-foreground">{title}</div>
      <div className="mt-1 text-xs text-muted-foreground">{description}</div>
    </div>
  );
}

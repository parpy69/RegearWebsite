import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowRight, ClipboardList, Plus } from "lucide-react";
import { GUCCI_REGEARS_SLUG } from "@/lib/category-seeds";
import { requireActiveSession } from "@/lib/auth";
import {
  addDays,
  formatDateLong,
  formatDateOnly,
  isToday,
  parseDateOnly,
} from "@/lib/date";
import { env } from "@/lib/env";
import { getCategoryBySlug, isThreadCategorySlug } from "@/lib/categories";
import { userCanAccessCategorySlug } from "@/lib/category-access";
import {
  findThread,
  getOrCreateThread,
  guildToday,
} from "@/lib/threads";
import { listSubmissionsForThread } from "@/lib/submissions";
import { threadTotals } from "@/lib/aggregation";
import { canModifySubmission, hasAtLeastRole } from "@/lib/permissions";
import { PageHeader } from "@/components/ui/container";
import { EmptyState } from "@/components/ui/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SubmissionCard } from "@/components/regear/submission-card";
import { ThreadSubmissionFocus } from "@/components/regear/thread-submission-focus";
import { TicketMovedToast } from "@/components/regear/ticket-moved-toast";
import { TallyTable } from "@/components/regear/tally-table";
import { ThreadLockControl } from "@/components/regear/thread-lock-control";
import { ThreadLockedBanner } from "@/components/regear/thread-locked-banner";
import { ThreadDateJump } from "@/components/regear/thread-date-jump";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

interface Params {
  category: string;
  date: string;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<Params>;
}): Promise<Metadata> {
  const { category, date } = await params;
  const parsed = parseDateOnly(date);
  const label = parsed ? formatDateLong(parsed) : date;
  return { title: `${category.toUpperCase()} · ${label}` };
}

export default async function ThreadPage({
  params,
}: {
  params: Promise<Params>;
}) {
  const session = await requireActiveSession();

  const { category: categorySlug, date: dateParam } = await params;
  if (!isThreadCategorySlug(categorySlug)) notFound();

  const allowed = await userCanAccessCategorySlug({
    userId: session.user.id,
    role: session.user.role,
    categorySlug,
  });
  if (!allowed) notFound();

  const date = parseDateOnly(dateParam);
  if (!date) notFound();

  const today = guildToday();
  const viewingToday = isToday(date, env.GUILD_TIMEZONE);
  const inFuture = date.getTime() > today.getTime();

  const result = viewingToday
    ? await getOrCreateThread(categorySlug, date)
    : await findThread(categorySlug, date);

  const category = result?.category ?? (await getCategoryBySlug(categorySlug));
  if (!category) notFound();
  const thread = result?.thread ?? null;

  const isOfficer = hasAtLeastRole(session.user.role, "OFFICER");
  const isAdmin = hasAtLeastRole(session.user.role, "ADMIN");
  // Members only see their own submissions in a thread — keeps the page
  // focused on tracking *my* regears. Officers/admins still see everything.
  const [submissions, tally] = thread
    ? await Promise.all([
        listSubmissionsForThread(
          thread.id,
          isOfficer ? {} : { submitterId: session.user.id },
        ),
        isOfficer ? threadTotals(thread.id) : Promise.resolve([]),
      ])
    : [[], []];

  const prevDate = addDays(date, -1);
  const nextDate = addDays(date, 1);
  const nextDisabled = nextDate.getTime() > today.getTime();

  const dateIso = formatDateOnly(date);
  const dateLong = formatDateLong(date);

  const isLocked = thread?.isLocked ?? false;
  const canSubmitHere = !inFuture && !isLocked;
  const submitHref = `/regear/${categorySlug}/${dateIso}/submit`;
  const threadHref = `/regear/${categorySlug}/${dateIso}`;

  return (
    <div className="space-y-8">
      {isOfficer ? <ThreadSubmissionFocus /> : null}
      {isOfficer ? <TicketMovedToast /> : null}
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
        <Link
          href="/regear"
          className="inline-flex items-center gap-1.5 text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" />
          All categories
        </Link>
        <div className="flex flex-col items-end gap-2">
          <div className="flex items-center gap-2">
            <DateNavLink
              href={`/regear/${categorySlug}/${formatDateOnly(prevDate)}`}
              direction="prev"
            />
            <DateNavLink
              href={
                nextDisabled
                  ? undefined
                  : `/regear/${categorySlug}/${formatDateOnly(nextDate)}`
              }
              direction="next"
            />
          </div>
          {isOfficer ? (
            <ThreadDateJump
              categorySlug={categorySlug}
              dateIso={dateIso}
              maxDateIso={formatDateOnly(today)}
            />
          ) : null}
        </div>
      </div>

      <PageHeader
        eyebrow={`Regear · ${category.slug}`}
        title={category.name.toUpperCase()}
        description={
          isOfficer ? (
            <div className="space-y-2">
              <div>{dateLong}</div>
              <Link
                href={`/officer/tally/${categorySlug}/delivery?from=${dateIso}&to=${dateIso}`}
                className="inline-flex h-8 items-center rounded-md border border-emerald-300/80 bg-emerald-100/60 px-3 text-sm font-medium text-emerald-900 transition-colors hover:bg-emerald-100 dark:bg-emerald-400/10 dark:text-emerald-200"
              >
                Delivery list
              </Link>
            </div>
          ) : (
            dateLong
          )
        }
        actions={
          <div className="flex items-center gap-3">
            <Badge tone={viewingToday ? "primary" : "muted"}>
              {viewingToday ? "Today" : "Archive"}
            </Badge>
            <Badge tone="muted" className="font-mono">
              {dateIso}
            </Badge>
            {isOfficer && !inFuture ? (
              <ThreadLockControl
                categorySlug={categorySlug}
                dateIso={dateIso}
                isLocked={isLocked}
              />
            ) : null}
            {canSubmitHere ? (
              <Link href={submitHref}>
                <Button size="md">
                  <Plus className="h-4 w-4" />
                  Submit Regear
                </Button>
              </Link>
            ) : null}
          </div>
        }
      />

      {isLocked ? (
        <ThreadLockedBanner
          categorySlug={categorySlug}
          dateIso={dateIso}
          showUnlock={isOfficer}
        />
      ) : null}

      {submissions.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title={
            isOfficer
              ? "No regear submissions yet"
              : "You haven't submitted a regear yet"
          }
          description={
            isLocked
              ? "This day is locked — no new submissions can be posted."
              : isOfficer
              ? viewingToday
                ? "Be the first — click Submit Regear to log a death for this category."
                : "This day had no submissions recorded."
              : viewingToday
                ? "Click Submit Regear to log a death for this category. Officers see everyone's submissions; you only see your own."
                : "You didn't log any regears in this category on this day."
          }
        />
      ) : (
        <div className="space-y-3">
          {submissions.map((s) => {
            const editable = canModifySubmission(
              { id: session.user.id, role: session.user.role },
              { submitterId: s.submitterId, status: s.status },
            )
              // Members can't edit on a locked day; officers still can (e.g. move day).
              && (!isLocked || isOfficer);
            const editHref = editable
              ? `/regear/${categorySlug}/${dateIso}/edit/${s.id}`
              : null;
            return (
              <SubmissionCard
                key={s.id}
                submission={s}
                editHref={editHref}
                currentUserId={session.user.id}
                showReviewControls={isOfficer}
                canReopen={isAdmin}
                canDelete={isAdmin}
                canMarkReturns={isAdmin && categorySlug === GUCCI_REGEARS_SLUG}
              />
            );
          })}
        </div>
      )}

      {isOfficer ? (
        <TallyTable
          eyebrow="Officer view"
          title="Item tally for this thread"
          aggregates={tally}
          emptyLabel="No countable items yet — submissions will appear here once players start logging deaths."
        />
      ) : null}

      {thread ? (
        <div className="text-center font-mono text-[0.65rem] uppercase tracking-widest text-muted-foreground/60">
          thread · {thread.id}
        </div>
      ) : null}
    </div>
  );
}

function DateNavLink({
  href,
  direction,
}: {
  href: string | undefined;
  direction: "prev" | "next";
}) {
  const label = direction === "prev" ? "Previous day" : "Next day";
  const Icon = direction === "prev" ? ArrowLeft : ArrowRight;
  const classes = cn(
    "inline-flex items-center gap-1.5 rounded-md border border-border bg-surface/60 px-3 py-1.5 text-xs uppercase tracking-widest transition-colors",
    href
      ? "text-muted-foreground hover:bg-surface-raised/70 hover:text-foreground"
      : "cursor-not-allowed opacity-40",
  );

  if (!href) {
    return (
      <span className={classes} aria-disabled>
        {direction === "prev" ? <Icon className="h-3.5 w-3.5" /> : null}
        {label}
        {direction === "next" ? <Icon className="h-3.5 w-3.5" /> : null}
      </span>
    );
  }

  return (
    <Link href={href} className={classes}>
      {direction === "prev" ? <Icon className="h-3.5 w-3.5" /> : null}
      {label}
      {direction === "next" ? <Icon className="h-3.5 w-3.5" /> : null}
    </Link>
  );
}

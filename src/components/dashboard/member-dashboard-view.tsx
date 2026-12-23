import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  PackageCheck,
  XCircle,
} from "lucide-react";
import {
  formatReviewActionBy,
  formatSubmissionStatusLabel,
  type SubmissionWithRelations,
} from "@/lib/submissions";
import { isUnseenDashboardReview } from "@/lib/dashboard-notifications";
import { formatDateLong, formatDateOnly } from "@/lib/date";
import { PageHeader } from "@/components/ui/container";
import { Badge } from "@/components/ui/badge";
import { RequestBox } from "@/components/dashboard/request-box";
import { UserCategoryRoles } from "@/components/admin/user-category-roles";
import { NEUTRAL_PALETTE, PALETTES, paletteVars } from "@/lib/category-palette";
import { cn } from "@/lib/utils";
import { officerNotesForDisplay } from "@/lib/officer-notes";
import { DashboardSection } from "@/components/dashboard/dashboard-section";

const STATUS_TONE: Record<
  string,
  "primary" | "success" | "warning" | "muted" | "destructive"
> = {
  PENDING: "warning",
  APPROVED: "success",
  REGEARED: "primary",
  REJECTED: "destructive",
};

function updateAccent(status: string): {
  bar: string;
  bg: string;
  hoverBg: string;
  pill: string;
  dot: string;
  hoverBorder: string;
} {
  if (status === "REGEARED") {
    return {
      bar: "bg-emerald-500",
      bg: "bg-emerald-500/8",
      hoverBg: "hover:bg-emerald-500/12",
      pill: "bg-emerald-500 text-emerald-950",
      dot: "bg-emerald-400",
      hoverBorder: "hover:border-emerald-500/40",
    };
  }
  if (status === "APPROVED") {
    return {
      bar: "bg-amber-400",
      bg: "bg-amber-500/8",
      hoverBg: "hover:bg-amber-500/12",
      pill: "bg-amber-400 text-amber-950",
      dot: "bg-amber-400",
      hoverBorder: "hover:border-amber-500/40",
    };
  }
  return {
    bar: "bg-red-500",
    bg: "bg-red-500/8",
    hoverBg: "hover:bg-red-500/12",
    pill: "bg-red-500 text-red-50",
    dot: "bg-red-400",
    hoverBorder: "hover:border-red-500/40",
  };
}

function sortUnseenFirst(
  rows: SubmissionWithRelations[],
  seenAt: Date | null,
  trackUnseen: boolean,
): SubmissionWithRelations[] {
  if (!trackUnseen) {
    return [...rows].sort(
      (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
    );
  }
  return [...rows].sort((a, b) => {
    const aNew = isUnseenDashboardReview(a, seenAt) ? 1 : 0;
    const bNew = isUnseenDashboardReview(b, seenAt) ? 1 : 0;
    if (aNew !== bNew) return bNew - aNew;
    return b.createdAt.getTime() - a.createdAt.getTime();
  });
}

export interface MemberDashboardViewProps {
  member: {
    albionName: string;
    chestNumber: string | null;
    combatRoles: Array<{ slug: string; name: string }>;
  };
  /** Officer view: lets officers add/remove this member's combat roles. */
  roleEditor?: {
    userId: string;
    allCategories: Array<{ id: string; slug: string; name: string }>;
    selectedIds: string[];
    disabled?: boolean;
    disabledReason?: string;
  };
  submissions: SubmissionWithRelations[];
  /** Own-dashboard watermark; officer peek passes null + trackUnseen false. */
  previousSeenAt: Date | null;
  trackUnseen: boolean;
  /** Officer viewing another member. */
  viewingAsOfficer?: boolean;
}

export function MemberDashboardView({
  member,
  roleEditor,
  submissions,
  previousSeenAt,
  trackUnseen,
  viewingAsOfficer = false,
}: MemberDashboardViewProps) {
  const chestNumber = member.chestNumber;
  const counts = {
    pending: 0,
    approved: 0,
    delivered: 0,
    denied: 0,
  };
  for (const s of submissions) {
    if (s.status === "PENDING") counts.pending += 1;
    else if (s.status === "APPROVED") counts.approved += 1;
    else if (s.status === "REGEARED") counts.delivered += 1;
    else if (s.status === "REJECTED") counts.denied += 1;
  }

  const unseen = trackUnseen
    ? submissions.filter((s) => isUnseenDashboardReview(s, previousSeenAt))
    : [];

  const inFlight = sortUnseenFirst(
    submissions.filter(
      (s) => s.status === "PENDING" || s.status === "APPROVED",
    ),
    previousSeenAt,
    trackUnseen,
  );
  const delivered = sortUnseenFirst(
    submissions.filter((s) => s.status === "REGEARED"),
    previousSeenAt,
    trackUnseen,
  );
  const denied = sortUnseenFirst(
    submissions.filter((s) => s.status === "REJECTED"),
    previousSeenAt,
    trackUnseen,
  );

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow={viewingAsOfficer ? "Member regears" : "Your regears"}
        title={
          <>
            <span>
              {viewingAsOfficer
                ? `${member.albionName}'s dashboard`
                : `Hey, ${member.albionName}`}
            </span>
            {chestNumber ? (
              <span className="inline-flex items-center rounded-md border border-[#ED93B1] bg-[#F4C0D1] px-2.5 py-0.5 font-mono text-sm font-bold tracking-wide text-[#4B1528] dark:border-rose-400 dark:bg-[#3d1b27] dark:text-rose-300">
                Chest {chestNumber}
              </span>
            ) : (
              <span className="rounded-full border border-border px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
                No chest assigned
              </span>
            )}
          </>
        }
        meta={
          viewingAsOfficer && roleEditor ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="hidden text-[0.65rem] font-semibold uppercase tracking-[0.2em] text-muted-foreground md:inline">
                Combat roles
              </span>
              <UserCategoryRoles
                userId={roleEditor.userId}
                albionName={member.albionName}
                allCategories={roleEditor.allCategories}
                selectedIds={roleEditor.selectedIds}
                disabled={roleEditor.disabled}
                disabledReason={roleEditor.disabledReason}
              />
            </div>
          ) : (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-0.5 text-[0.65rem] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
              Combat roles
            </span>
            {member.combatRoles.length > 0 ? (
              member.combatRoles.map((role) => (
                <span
                  key={role.slug}
                  style={paletteVars(PALETTES[role.slug] ?? NEUTRAL_PALETTE)}
                  className="inline-flex h-7 items-center rounded-md bg-[var(--pl)] px-2.5 text-[0.7rem] font-semibold uppercase tracking-wider text-[var(--tx)] dark:bg-[var(--dpl)] dark:text-[var(--dtx)]"
                >
                  {role.name}
                </span>
              ))
            ) : (
              <span className="text-xs text-muted-foreground">None assigned</span>
            )}
          </div>
          )
        }
        description={
          viewingAsOfficer
            ? "Officer view — pending, approved, delivered, and denied submissions for this member."
            : "Track every submission you’ve filed — what’s waiting, what’s approved, and what’s been delivered."
        }
        actions={
          viewingAsOfficer ? (
            <Link
              href="/admin/users"
              className="inline-flex h-9 items-center gap-2 rounded-md border border-border bg-surface/70 px-3 text-sm font-medium text-foreground transition-colors hover:bg-surface-raised"
            >
              Back to Users
            </Link>
          ) : (
            <Link
              href="/regear"
              className="inline-flex h-9 items-center gap-2 rounded-md border border-primary/50 bg-primary/10 px-3 text-sm font-medium text-primary transition-colors hover:bg-primary/20"
            >
              Open threads
              <ArrowRight className="h-4 w-4" />
            </Link>
          )
        }
      />

      {unseen.length > 0 ? (
        <div className="surface-panel space-y-3 border border-border px-5 py-4">
          <div>
            <p className="text-[0.65rem] font-semibold uppercase tracking-[0.25em] text-primary">
              New updates
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              {unseen.length} regear
              {unseen.length === 1 ? "" : "s"} changed since you last checked —
              highlighted below.
            </p>
          </div>
          <ul className="space-y-2">
            {unseen.map((s) => {
              const cat = s.regearThread.category.name;
              const date = formatDateLong(s.regearThread.date);
              const href = `/regear/${s.regearThread.category.slug}/${formatDateOnly(s.regearThread.date)}`;
              const accent = updateAccent(s.status);
              return (
                <li key={s.id}>
                  <Link
                    href={href}
                    className={cn(
                      "flex flex-wrap items-center gap-2 rounded-md border border-border/70 bg-surface/60 px-3 py-2 text-sm transition-colors hover:bg-surface-raised/50",
                      accent.hoverBorder,
                    )}
                  >
                    <span
                      className={cn("h-2 w-2 shrink-0 rounded-full", accent.dot)}
                    />
                    <span className="font-medium text-foreground">
                      {cat} · {date}
                    </span>
                    <Badge tone={STATUS_TONE[s.status] ?? "muted"}>
                      {formatSubmissionStatusLabel(s.status)}
                    </Badge>
                    {s.status === "REGEARED" && chestNumber != null ? (
                      <span className="rounded-md border border-emerald-600/40 bg-emerald-500/10 px-2 py-0.5 font-mono text-[0.7rem] font-medium text-emerald-800 dark:border-emerald-500/35 dark:text-emerald-300">
                        Chest {chestNumber}
                      </span>
                    ) : null}
                    <span className="text-xs text-muted-foreground">
                      {s.items
                        .slice(0, 2)
                        .map((it) => `T${it.tier} ${it.item.name}`)
                        .join(", ")}
                      {s.items.length > 2 ? ` +${s.items.length - 2}` : ""}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat
          label="Pending review"
          value={counts.pending}
          icon={<Clock className="h-4 w-4" />}
          tone="warning"
        />
        <Stat
          label="Approved"
          value={counts.approved}
          icon={<CheckCircle2 className="h-4 w-4" />}
          tone="success"
          hint="Waiting on delivery"
        />
        <Stat
          label="Delivered"
          value={counts.delivered}
          icon={<PackageCheck className="h-4 w-4" />}
          tone="primary"
        />
        <Stat
          label="Denied"
          value={counts.denied}
          icon={<XCircle className="h-4 w-4" />}
          tone="destructive"
        />
      </div>

      <DashboardSection
        title="In progress"
        subtitle={
          viewingAsOfficer
            ? "Pending officer review or approved and waiting to be delivered."
            : "Pending officer review or approved and waiting to be delivered."
        }
        empty={
          viewingAsOfficer
            ? "Nothing in flight for this member."
            : "Nothing in flight — submit from a regear thread when you die."
        }
        items={inFlight.map((s) => ({
          id: s.id,
          dateIso: formatDateOnly(s.regearThread.date),
          node: (
          <SubmissionRow
            submission={s}
            isNew={
              trackUnseen && isUnseenDashboardReview(s, previousSeenAt)
            }
            chestNumber={chestNumber}
            viewingAsOfficer={viewingAsOfficer}
            memberName={member.albionName}
          />
          ),
        }))}
      />

      <DashboardSection
        title="Delivered"
        subtitle="Officers marked these as handed out."
        empty={
          viewingAsOfficer
            ? "No delivered regears for this member yet."
            : "No delivered regears yet."
        }
        items={delivered.map((s) => ({
          id: s.id,
          dateIso: formatDateOnly(s.regearThread.date),
          node: (
          <SubmissionRow
            submission={s}
            isNew={
              trackUnseen && isUnseenDashboardReview(s, previousSeenAt)
            }
            chestNumber={chestNumber}
            viewingAsOfficer={viewingAsOfficer}
            memberName={member.albionName}
          />
          ),
        }))}
      />

      {denied.length > 0 ? (
        <DashboardSection
          title="Denied"
          subtitle="Rejected submissions — check the officer note if one was left."
          items={denied.map((s) => ({
            id: s.id,
            dateIso: formatDateOnly(s.regearThread.date),
            node: (
            <SubmissionRow
              submission={s}
              isNew={
                trackUnseen && isUnseenDashboardReview(s, previousSeenAt)
              }
              viewingAsOfficer={viewingAsOfficer}
              memberName={member.albionName}
            />
            ),
          }))}
        />
      ) : null}
    </div>
  );
}

const STAT_PALETTE = {
  warning: "support",
  success: "runho-bs",
  primary: "healer",
  destructive: "dps",
} as const;

function Stat({
  label,
  value,
  icon,
  tone,
  hint,
}: {
  label: string;
  value: number;
  icon: React.ReactNode;
  tone: "warning" | "success" | "primary" | "destructive";
  hint?: string;
}) {
  return (
    <div
      style={paletteVars(PALETTES[STAT_PALETTE[tone]])}
      className="space-y-1 rounded-xl border border-[var(--bd)] bg-[var(--bg)] px-4 py-3 dark:border-[var(--dbd)] dark:bg-[var(--dbg)]"
    >
      <div className="flex items-center justify-between gap-2 text-[var(--nm)] dark:text-[var(--dnm)]">
        <span className="text-[0.65rem] font-semibold uppercase tracking-[0.2em]">
          {label}
        </span>
        {icon}
      </div>
      <div className="font-display text-3xl font-semibold text-[var(--tx)] dark:text-[var(--dtx)]">
        {value}
      </div>
      <p className="min-h-4 text-[0.7rem] text-[var(--nm)] dark:text-[var(--dnm)]">
        {hint ?? ""}
      </p>
    </div>
  );
}

function formatDayLabel(d: Date): string {
  const sameYear = d.getUTCFullYear() === new Date().getUTCFullYear();
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
    ...(sameYear ? {} : { year: "numeric" }),
  }).format(d);
}

function SubmissionRow({
  submission,
  isNew = false,
  chestNumber = null,
  viewingAsOfficer = false,
  memberName,
}: {
  submission: SubmissionWithRelations;
  isNew?: boolean;
  chestNumber?: string | null;
  viewingAsOfficer?: boolean;
  memberName?: string;
}) {
  const category = submission.regearThread.category;
  const dateIso = formatDateOnly(submission.regearThread.date);
  const totalUnits = submission.items.reduce((n, i) => n + i.quantity, 0);
  const delivered = submission.status === "REGEARED";
  const showChest = delivered && chestNumber != null;
  const deliveredBy = delivered
    ? (submission.deliveredBy?.albionName ??
      submission.reviewedBy?.albionName ??
      null)
    : null;
  const deliveredAt = submission.deliveredAt ?? submission.reviewedAt;

  return (
    <RequestBox
      href={`/regear/${category.slug}/${dateIso}`}
      categorySlug={category.slug}
      categoryName={category.name}
      dateLabel={formatDayLabel(submission.regearThread.date)}
      status={submission.status}
      statusLabel={formatSubmissionStatusLabel(submission.status)}
      chestNumber={showChest ? chestNumber : null}
      readyText={
        showChest
          ? viewingAsOfficer
            ? `Ready for pickup from chest ${chestNumber}${memberName ? ` (${memberName})` : ""}.`
            : `Your regear is ready — pick it up from chest ${chestNumber}.`
          : null
      }
      summary={`${submission.items.length} item${submission.items.length === 1 ? "" : "s"} · ${totalUnits} unit${totalUnits === 1 ? "" : "s"}`}
      items={submission.items.map((it) => ({
        key: `${it.itemId}-${it.tier}`,
        tier: it.tier,
        name: it.item.name,
        quantity: it.quantity,
      }))}
      submittedAt={new Date(submission.createdAt).toISOString()}
      deliveredBy={deliveredBy}
      deliveredAt={
        deliveredBy && deliveredAt ? new Date(deliveredAt).toISOString() : null
      }
      reviewLine={
        delivered
          ? null
          : formatReviewActionBy(
              submission.status,
              submission.reviewedBy?.albionName,
              submission.reviewedAt,
            )
      }
      notes={officerNotesForDisplay(submission).map((n) => ({
        id: n.id,
        author: n.authorNameSnap,
        body: n.body,
      }))}
      isNew={isNew}
    />
  );
}

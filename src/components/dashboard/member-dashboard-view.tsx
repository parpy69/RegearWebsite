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
import { ChestBadge } from "@/components/regear/chest-badge";
import { cn } from "@/lib/utils";
import { officerNotesForDisplay } from "@/lib/officer-notes";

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
  submissions: SubmissionWithRelations[];
  /** Own-dashboard watermark; officer peek passes null + trackUnseen false. */
  previousSeenAt: Date | null;
  trackUnseen: boolean;
  /** Officer viewing another member. */
  viewingAsOfficer?: boolean;
}

export function MemberDashboardView({
  member,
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
              <ChestBadge chestNumber={chestNumber} className="text-xs" />
            ) : (
              <span className="rounded-full border border-border px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
                No chest assigned
              </span>
            )}
          </>
        }
        meta={
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-0.5 text-[0.65rem] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
              Combat roles
            </span>
            {member.combatRoles.length > 0 ? (
              member.combatRoles.map((role) => (
                <span
                  key={role.slug}
                  className="inline-flex h-7 items-center rounded-md border border-primary/60 bg-primary/15 px-2 text-[0.7rem] font-semibold uppercase tracking-wider text-primary"
                >
                  {role.name}
                </span>
              ))
            ) : (
              <span className="text-xs text-muted-foreground">None assigned</span>
            )}
          </div>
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

      <Section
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
        rows={inFlight.map((s) => (
          <SubmissionRow
            key={s.id}
            submission={s}
            isNew={
              trackUnseen && isUnseenDashboardReview(s, previousSeenAt)
            }
            chestNumber={chestNumber}
            viewingAsOfficer={viewingAsOfficer}
            memberName={member.albionName}
          />
        ))}
      />

      <Section
        title="Delivered"
        subtitle="Officers marked these as handed out."
        empty={
          viewingAsOfficer
            ? "No delivered regears for this member yet."
            : "No delivered regears yet."
        }
        rows={delivered.map((s) => (
          <SubmissionRow
            key={s.id}
            submission={s}
            isNew={
              trackUnseen && isUnseenDashboardReview(s, previousSeenAt)
            }
            chestNumber={chestNumber}
            viewingAsOfficer={viewingAsOfficer}
            memberName={member.albionName}
          />
        ))}
      />

      {denied.length > 0 ? (
        <Section
          title="Denied"
          subtitle="Rejected submissions — check the officer note if one was left."
          rows={denied.map((s) => (
            <SubmissionRow
              key={s.id}
              submission={s}
              isNew={
                trackUnseen && isUnseenDashboardReview(s, previousSeenAt)
              }
              viewingAsOfficer={viewingAsOfficer}
              memberName={member.albionName}
            />
          ))}
        />
      ) : null}
    </div>
  );
}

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
  const toneClass =
    tone === "warning"
      ? "border-amber-600/40 text-amber-800 dark:border-amber-500/35 dark:text-amber-300"
      : tone === "success"
        ? "border-emerald-600/40 text-emerald-800 dark:border-emerald-500/35 dark:text-emerald-300"
        : tone === "destructive"
          ? "border-red-600/40 text-red-700 dark:border-red-500/35 dark:text-red-300"
          : "border-sky-600/40 text-sky-800 dark:border-sky-500/35 dark:text-sky-300";

  return (
    <div className={cn("surface-panel space-y-2 border px-4 py-4", toneClass)}>
      <div className="flex items-center justify-between gap-2 text-muted-foreground">
        <span className="text-[0.65rem] font-semibold uppercase tracking-[0.2em]">
          {label}
        </span>
        <span className={toneClass}>{icon}</span>
      </div>
      <div className="font-display text-3xl font-semibold text-foreground">
        {value}
      </div>
      {hint ? (
        <p className="text-[0.7rem] text-muted-foreground">{hint}</p>
      ) : null}
    </div>
  );
}

function Section({
  title,
  subtitle,
  empty,
  rows,
}: {
  title: string;
  subtitle: string;
  empty?: string;
  rows: React.ReactNode[];
}) {
  return (
    <section className="space-y-3">
      <div>
        <h2 className="font-display text-xl font-semibold tracking-wide text-foreground">
          {title}
        </h2>
        <p className="text-sm text-muted-foreground">{subtitle}</p>
      </div>
      <div className="surface-panel divide-y divide-border overflow-hidden">
        {rows.length > 0 ? (
          rows
        ) : (
          <p className="px-5 py-8 text-center text-sm text-muted-foreground">
            {empty ?? "Nothing here."}
          </p>
        )}
      </div>
    </section>
  );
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
  const href = `/regear/${category.slug}/${dateIso}`;
  const totalUnits = submission.items.reduce((n, i) => n + i.quantity, 0);
  const reviewAction = formatReviewActionBy(
    submission.status,
    submission.reviewedBy?.albionName,
    submission.reviewedAt,
  );
  const officerNotes = officerNotesForDisplay(submission);
  const submittedAt = new Date(submission.createdAt).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
  const accent = updateAccent(submission.status);
  const showChest = submission.status === "REGEARED" && chestNumber != null;

  return (
    <Link
      href={href}
      className={cn(
        "relative flex flex-col gap-3 px-5 py-4 transition-colors hover:bg-surface-raised/40 sm:flex-row sm:items-center sm:justify-between",
        isNew && accent.bg,
        isNew && accent.hoverBg,
      )}
    >
      {isNew ? (
        <span
          aria-hidden
          className={cn("absolute inset-y-0 left-0 w-1", accent.bar)}
        />
      ) : null}
      <div className="min-w-0 space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          {isNew ? (
            <span
              className={cn(
                "rounded-sm px-1.5 py-0.5 text-[0.6rem] font-bold uppercase tracking-widest",
                accent.pill,
              )}
            >
              New
            </span>
          ) : null}
          <span className="font-semibold text-foreground">{category.name}</span>
          <span className="text-xs text-muted-foreground">
            {formatDateLong(submission.regearThread.date)}
          </span>
          <Badge tone={STATUS_TONE[submission.status] ?? "muted"}>
            {formatSubmissionStatusLabel(submission.status)}
          </Badge>
          {showChest ? (
            <span className="rounded-md border border-emerald-600/45 bg-emerald-500/10 px-2 py-0.5 font-mono text-[0.7rem] font-semibold text-emerald-800 dark:border-emerald-500/40 dark:text-emerald-300">
              Chest {chestNumber}
            </span>
          ) : null}
        </div>
        {showChest ? (
          <p className="text-sm text-emerald-900/90 dark:text-emerald-200/90">
            {viewingAsOfficer ? (
              <>
                Ready for pickup from{" "}
                <span className="font-semibold text-emerald-800 dark:text-emerald-300">
                  chest {chestNumber}
                </span>
                {memberName ? ` (${memberName})` : ""}.
              </>
            ) : (
              <>
                Your regear is ready — pick it up from{" "}
                <span className="font-semibold text-emerald-800 dark:text-emerald-300">
                  chest {chestNumber}
                </span>
                .
              </>
            )}
          </p>
        ) : null}
        <div className="flex flex-wrap gap-1.5">
          {submission.items.slice(0, 4).map((it) => (
            <span
              key={`${it.itemId}-${it.tier}`}
              className="rounded-md border border-border bg-surface/70 px-2 py-0.5 font-mono text-[0.7rem] text-muted-foreground"
            >
              T{it.tier} {it.item.name}
              {it.quantity > 1 ? ` ×${it.quantity}` : ""}
            </span>
          ))}
          {submission.items.length > 4 ? (
            <span className="text-[0.7rem] text-muted-foreground">
              +{submission.items.length - 4} more
            </span>
          ) : null}
        </div>
        <p className="text-xs text-muted-foreground">
          Submitted {submittedAt}
          {" · "}
          {submission.items.length} item
          {submission.items.length === 1 ? "" : "s"} · {totalUnits} unit
          {totalUnits === 1 ? "" : "s"}
          {reviewAction ? ` · ${reviewAction}` : ""}
        </p>
        {officerNotes.length > 0 ? (
          <div className="space-y-0.5">
            {officerNotes.map((note) => (
              <p key={note.id} className="line-clamp-2 text-xs text-primary/80">
                Note by {note.authorNameSnap}: {note.body}
              </p>
            ))}
          </div>
        ) : null}
      </div>
      <ArrowRight className="hidden h-4 w-4 shrink-0 text-muted-foreground sm:block" />
    </Link>
  );
}

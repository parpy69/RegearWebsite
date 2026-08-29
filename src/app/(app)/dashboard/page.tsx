import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  PackageCheck,
  XCircle,
} from "lucide-react";
import { requireActiveSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { markDashboardSeen } from "@/lib/dashboard-notifications";
import {
  formatReviewActionBy,
  formatSubmissionStatusLabel,
  submissionInclude,
  type SubmissionWithRelations,
} from "@/lib/submissions";
import { formatDateLong, formatDateOnly } from "@/lib/date";
import { PageHeader } from "@/components/ui/container";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Dashboard" };
export const dynamic = "force-dynamic";

const STATUS_TONE: Record<
  string,
  "primary" | "success" | "warning" | "muted" | "destructive"
> = {
  PENDING: "warning",
  APPROVED: "success",
  REGEARED: "primary",
  REJECTED: "destructive",
};

export default async function DashboardPage() {
  const { user } = await requireActiveSession();

  const submissions = await prisma.regearSubmission.findMany({
    where: { submitterId: user.id },
    include: submissionInclude,
    orderBy: { createdAt: "desc" },
    take: 80,
  });

  // Clear the nav badge after we've loaded the latest state for this visit.
  await markDashboardSeen(user.id);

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

  const inFlight = submissions.filter(
    (s) => s.status === "PENDING" || s.status === "APPROVED",
  );
  const delivered = submissions.filter((s) => s.status === "REGEARED");
  const denied = submissions.filter((s) => s.status === "REJECTED");

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow="Your regears"
        title={`Hey, ${user.albionName}`}
        description="Track every submission you’ve filed — what’s waiting, what’s approved, and what’s been delivered."
        actions={
          <Link
            href="/regear"
            className="inline-flex h-9 items-center gap-2 rounded-md border border-primary/50 bg-primary/10 px-3 text-sm font-medium text-primary transition-colors hover:bg-primary/20"
          >
            Open threads
            <ArrowRight className="h-4 w-4" />
          </Link>
        }
      />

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
        subtitle="Pending officer review or approved and waiting to be delivered."
        empty="Nothing in flight — submit from a regear thread when you die."
        rows={inFlight.map((s) => (
          <SubmissionRow key={s.id} submission={s} />
        ))}
      />

      <Section
        title="Delivered"
        subtitle="Officers marked these as handed out."
        empty="No delivered regears yet."
        rows={delivered.map((s) => (
          <SubmissionRow key={s.id} submission={s} />
        ))}
      />

      {denied.length > 0 ? (
        <Section
          title="Denied"
          subtitle="Rejected submissions — check the officer note if one was left."
          rows={denied.map((s) => (
            <SubmissionRow key={s.id} submission={s} />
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
      ? "border-amber-500/35 text-amber-300"
      : tone === "success"
        ? "border-emerald-500/35 text-emerald-300"
        : tone === "destructive"
          ? "border-red-500/35 text-red-300"
          : "border-sky-500/35 text-sky-300";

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

function SubmissionRow({ submission }: { submission: SubmissionWithRelations }) {
  const category = submission.regearThread.category;
  const dateIso = formatDateOnly(submission.regearThread.date);
  const href = `/regear/${category.slug}/${dateIso}`;
  const totalUnits = submission.items.reduce((n, i) => n + i.quantity, 0);
  const reviewAction = formatReviewActionBy(
    submission.status,
    submission.reviewedBy?.albionName,
  );
  const submittedAt = new Date(submission.createdAt).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  return (
    <Link
      href={href}
      className="flex flex-col gap-3 px-5 py-4 transition-colors hover:bg-surface-raised/40 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="min-w-0 space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-foreground">{category.name}</span>
          <span className="text-xs text-muted-foreground">
            {formatDateLong(submission.regearThread.date)}
          </span>
          <Badge tone={STATUS_TONE[submission.status] ?? "muted"}>
            {formatSubmissionStatusLabel(submission.status)}
          </Badge>
        </div>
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
        {submission.reviewNote ? (
          <p className="line-clamp-2 text-xs text-primary/80">
            {submission.reviewNoteBy?.albionName
              ? `Note by ${submission.reviewNoteBy.albionName}: `
              : "Note: "}
            {submission.reviewNote}
          </p>
        ) : null}
      </div>
      <ArrowRight className="hidden h-4 w-4 shrink-0 text-muted-foreground sm:block" />
    </Link>
  );
}

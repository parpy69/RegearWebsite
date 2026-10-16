"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  XCircle,
  Undo2,
  Pencil,
  Trash2,
  User,
  Clock,
  MapPin,
  Loader2,
  Image as ImageIcon,
  Video as VideoIcon,
  MessageSquarePlus,
} from "lucide-react";
import { MediaLightbox, useMediaLightbox } from "@/components/regear/media-lightbox";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { cn } from "@/lib/utils";
import { tierBadgeClassName } from "@/lib/item-chip-styles";
import { sortItemsByGearSlot } from "@/lib/item-slot-order";
import {
  formatReviewActionBy,
  ocBreakClipsForDisplay,
  submitterHasT10Regear,
  type SubmissionWithRelations,
} from "@/lib/submissions";
import { T10RegearBadge } from "@/components/regear/t10-regear-badge";
import { ChestBadge } from "@/components/regear/chest-badge";
import { SubmissionEditTrail } from "@/components/regear/submission-edit-trail";

type Status = "PENDING" | "APPROVED" | "REJECTED" | "REGEARED";

const STATUS_META: Record<
  Status,
  {
    label: string;
    ribbon: string; // left edge accent
    badge: string; // pill background
    dot: string;
  }
> = {
  PENDING: {
    label: "Pending",
    ribbon: "bg-amber-500",
    badge:
      "bg-amber-500/15 text-amber-800 border-amber-600/40 dark:text-amber-300 dark:border-amber-500/40",
    dot: "bg-amber-500 dark:bg-amber-400",
  },
  APPROVED: {
    label: "Approved",
    ribbon: "bg-emerald-500",
    badge:
      "bg-emerald-500/15 text-emerald-800 border-emerald-600/40 dark:text-emerald-300 dark:border-emerald-500/40",
    dot: "bg-emerald-500 dark:bg-emerald-400",
  },
  REJECTED: {
    label: "Denied",
    ribbon: "bg-red-500",
    badge:
      "bg-red-500/15 text-red-700 border-red-600/40 dark:text-red-300 dark:border-red-500/40",
    dot: "bg-red-500 dark:bg-red-400",
  },
  REGEARED: {
    label: "Delivered",
    ribbon: "bg-sky-500",
    badge:
      "bg-sky-500/15 text-sky-800 border-sky-600/40 dark:text-sky-300 dark:border-sky-500/40",
    dot: "bg-sky-500 dark:bg-sky-400",
  },
};

interface Props {
  submission: SubmissionWithRelations;
  editHref: string;
  /** Admin-only reopen. Officers keep Approve/Deny/Edit/Delete. */
  canReopen?: boolean;
}

/**
 * The officer-facing workhorse card. Consolidates every officer action
 * (approve / reject / regeared / reopen / edit / delete) with an inline
 * status ribbon, screenshot thumbnail, and OC break video button.
 *
 * All mutations hit `/api/regear/submissions/[id]{/review}` and then
 * `router.refresh()` — the parent page re-runs and every tally updates
 * automatically from the DB.
 */
export function OfficerSubmissionCard({
  submission,
  editHref,
  canReopen = false,
}: Props) {
  const router = useRouter();
  const lightbox = useMediaLightbox();
  const confirm = useConfirm();
  const [noteOpen, setNoteOpen] = useState(false);
  const [note, setNote] = useState(submission.reviewNote ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<Status | "delete" | "note" | null>(null);
  const [, startTransition] = useTransition();

  const status = submission.status as Status;
  const meta = STATUS_META[status];
  const reviewAction = formatReviewActionBy(
    status,
    submission.reviewedBy?.albionName,
    submission.reviewedAt,
  );

  useEffect(() => {
    setNote(submission.reviewNote ?? "");
  }, [submission.reviewNote]);

  const totalUnits = submission.items.reduce((n, i) => n + i.quantity, 0);
  const submittedAt = new Date(submission.createdAt).toLocaleString(undefined, {
    hour: "2-digit",
    minute: "2-digit",
    month: "short",
    day: "numeric",
  });

  async function transition(next: Status) {
    setError(null);
    setPendingAction(next);
    const res = await fetch(`/api/regear/submissions/${submission.id}/review`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        status: next,
        reviewNote: note.trim() ? note.trim() : null,
      }),
    });
    setPendingAction(null);
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      setError(body?.error?.message ?? `Request failed (${res.status}).`);
      return;
    }
    setNoteOpen(false);
    startTransition(() => router.refresh());
  }

  async function saveNote() {
    setError(null);
    setPendingAction("note");
    const res = await fetch(`/api/regear/submissions/${submission.id}/review`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        status,
        reviewNote: note.trim() ? note.trim() : null,
      }),
    });
    setPendingAction(null);
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      setError(body?.error?.message ?? `Request failed (${res.status}).`);
      return;
    }
    setNoteOpen(false);
    startTransition(() => router.refresh());
  }

  async function doDelete() {
    setError(null);
    setPendingAction("delete");
    const res = await fetch(`/api/regear/submissions/${submission.id}`, {
      method: "DELETE",
    });
    setPendingAction(null);
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      setError(body?.error?.message ?? `Request failed (${res.status}).`);
      throw new Error("delete failed"); // keep dialog open
    }
    startTransition(() => router.refresh());
  }

  const actionBtn = (
    label: string,
    icon: React.ReactNode,
    target: Status,
    tone: "success" | "danger" | "primary" | "muted",
  ) => {
    const busy = pendingAction === target;
    const active = status === target;
    const lockedByDelivery =
      status === "REGEARED" && (target === "APPROVED" || target === "REJECTED");
    return (
      <button
        type="button"
        onClick={() => transition(target)}
        disabled={busy || active || lockedByDelivery}
        title={
          lockedByDelivery
            ? "Uncheck Delivered first (or Reopen)"
            : undefined
        }
        className={cn(
          "inline-flex h-8 items-center gap-1 rounded-md border px-2.5 text-xs font-medium transition-colors disabled:cursor-not-allowed",
          (active || lockedByDelivery) && "opacity-40",
          tone === "success" &&
            "border-emerald-600/45 bg-emerald-500/10 text-emerald-800 hover:bg-emerald-500/20 dark:border-emerald-500/40 dark:text-emerald-300 dark:hover:bg-emerald-500/20",
            tone === "danger" &&
            "border-red-600/45 bg-red-500/10 text-red-700 hover:bg-red-500/20 dark:border-red-500/40 dark:text-red-300",
            tone === "primary" &&
            "border-sky-600/45 bg-sky-500/10 text-sky-800 hover:bg-sky-500/20 dark:border-sky-500/40 dark:text-sky-300 dark:hover:bg-sky-500/20",
          tone === "muted" &&
            "border-border bg-surface/60 text-muted-foreground hover:bg-surface-raised/70 hover:text-foreground",
        )}
      >
        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : icon}
        {label}
      </button>
    );
  };

  return (
    <>
      <article
        className={cn(
          "relative flex overflow-hidden rounded-md border border-border/70 bg-surface/40 shadow-sm",
          "animate-fade-in transition-colors hover:border-border",
        )}
      >
        <div className={cn("w-1 shrink-0", meta.ribbon)} aria-hidden />

        <div className="min-w-0 flex-1 space-y-3 p-4">
          <header className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center gap-1.5 text-sm font-semibold text-foreground">
                  <User className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
                  <span className="truncate">{submission.submitter.albionName}</span>
                </div>
                <ChestBadge chestNumber={submission.submitter.chestNumber} />
                {submitterHasT10Regear(submission.submitter) ? <T10RegearBadge /> : null}
                <span
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[0.65rem] font-semibold uppercase tracking-widest",
                    meta.badge,
                  )}
                >
                  <span className={cn("h-1.5 w-1.5 rounded-full", meta.dot)} />
                  {meta.label}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3 w-3" />
                  {submittedAt}
                </span>
                {submission.deathTime ? (
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3 w-3" />
                    {submission.deathTime}
                  </span>
                ) : null}
                {submission.location ? (
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3 w-3" />
                    {submission.location}
                  </span>
                ) : null}
                <span className="font-mono uppercase tracking-widest">
                  {submission.items.length} item{submission.items.length === 1 ? "" : "s"} ·{" "}
                  {totalUnits} unit{totalUnits === 1 ? "" : "s"}
                </span>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {submission.screenshots.length > 0
                ? submission.screenshots.slice(0, 3).map((shot, idx) => {
                    const extra = submission.screenshots.length - 3;
                    const isLastVisible = idx === 2 && extra > 0;
                    return (
                      <button
                        key={shot.id}
                        type="button"
                        onClick={() =>
                          lightbox.openGallery(
                            submission.screenshots.map((s, i) => ({
                              url: s.url,
                              kind: "image",
                              alt: `${submission.submitter.albionName} death ${i + 1}`,
                            })),
                            idx,
                          )
                        }
                        aria-label={`View death screenshot ${idx + 1}`}
                        className="group relative h-16 w-16 shrink-0 overflow-hidden rounded-md border border-border bg-surface"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={shot.url}
                          alt=""
                          className="h-full w-full object-cover transition-transform group-hover:scale-105"
                          loading="lazy"
                        />
                        <span className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 transition-opacity group-hover:opacity-100">
                          <ImageIcon className="h-4 w-4 text-white" />
                        </span>
                        {isLastVisible ? (
                          <span className="absolute inset-0 flex items-center justify-center bg-black/70 font-mono text-xs font-bold text-white">
                            +{extra}
                          </span>
                        ) : null}
                      </button>
                    );
                  })
                : null}
              {ocBreakClipsForDisplay(submission).map((clip, i, all) => (
                <button
                  key={clip.id}
                  type="button"
                  onClick={() =>
                    lightbox.open({
                      url: clip.url,
                      kind: /\.gif(\?|#|$)/i.test(clip.url) ? "image" : "video",
                    })
                  }
                  className="inline-flex h-8 items-center gap-1 rounded-md border border-primary/40 bg-primary/10 px-2.5 text-xs font-medium text-primary transition-colors hover:bg-primary/20"
                >
                  <VideoIcon className="h-3.5 w-3.5" />
                  {all.length > 1 ? `OC break ${i + 1}` : "OC break"}
                </button>
              ))}
            </div>
          </header>

          <ul className="flex flex-col items-start gap-1.5">
            {sortItemsByGearSlot(submission.items).map((si) => (
              <li
                key={si.id}
                className="inline-flex items-center gap-1.5 rounded-md border border-border/70 bg-surface/60 px-2 py-1 text-xs"
              >
                <span
                  className={cn(
                    "rounded-sm px-1.5 py-0.5 font-mono text-[0.7rem] font-semibold tabular-nums",
                    tierBadgeClassName(si.tier),
                  )}
                >
                  T{si.tier}
                </span>
                <span className="font-medium text-foreground">{si.item.name}</span>
                <span className="font-mono text-sm font-semibold tabular-nums text-foreground">
                  ×{si.quantity}
                </span>
              </li>
            ))}
          </ul>

          <SubmissionEditTrail
            logs={submission.editLogs}
            submitterId={submission.submitterId}
          />

          {submission.notes ? (
            <p className="whitespace-pre-wrap rounded-md border border-border/50 bg-surface/40 px-3 py-2 text-xs text-muted-foreground">
              <span className="mr-1 font-semibold uppercase tracking-widest text-muted-foreground/80">
                Note
              </span>
              {submission.notes}
            </p>
          ) : null}

          {submission.reviewNote && !noteOpen ? (
            <div className="space-y-1 rounded-md border border-primary/30 bg-primary/5 px-3 py-2">
              {reviewAction ? (
                <p className="text-xs text-muted-foreground">{reviewAction}</p>
              ) : null}
              <p className="whitespace-pre-wrap text-xs text-primary/90">
                {submission.reviewNoteBy?.albionName
                  ? `Note by ${submission.reviewNoteBy.albionName}: `
                  : "Note: "}
                {submission.reviewNote}
              </p>
            </div>
          ) : null}

          {!submission.reviewNote && !noteOpen && reviewAction ? (
            <p className="text-xs text-muted-foreground">{reviewAction}</p>
          ) : null}

          <div className="flex flex-wrap items-center gap-1.5 border-t border-border/40 pt-3">
            <label
              className={cn(
                "inline-flex h-8 cursor-pointer items-center gap-2 rounded-md border px-2.5 text-xs font-semibold transition-colors",
                status === "REGEARED"
                  ? "border-sky-500/50 bg-sky-500/15 text-sky-300"
                  : "border-border bg-surface/60 text-muted-foreground hover:border-sky-500/40 hover:text-foreground",
                (pendingAction !== null || status === "REJECTED") &&
                  "cursor-not-allowed opacity-40",
              )}
              title={
                status === "REJECTED"
                  ? "Reopen or approve before marking delivered"
                  : status === "REGEARED"
                    ? "Uncheck to undo delivery"
                    : "Mark regear as delivered to the member"
              }
            >
              {pendingAction === "REGEARED" || pendingAction === "APPROVED" ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <input
                  type="checkbox"
                  className="h-3.5 w-3.5 accent-sky-400"
                  checked={status === "REGEARED"}
                  disabled={pendingAction !== null || status === "REJECTED"}
                  onChange={(e) =>
                    transition(e.target.checked ? "REGEARED" : "APPROVED")
                  }
                />
              )}
              Delivered
            </label>
            {actionBtn(
              "Approve",
              <CheckCircle2 className="h-3.5 w-3.5" />,
              "APPROVED",
              "success",
            )}
            {actionBtn(
              "Deny",
              <XCircle className="h-3.5 w-3.5" />,
              "REJECTED",
              "danger",
            )}
            {canReopen && status !== "PENDING"
              ? actionBtn(
                  "Reopen",
                  <Undo2 className="h-3.5 w-3.5" />,
                  "PENDING",
                  "muted",
                )
              : null}

            <div className="ml-auto flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setNoteOpen((v) => !v)}
                className="inline-flex h-8 items-center gap-1 rounded-md border border-border bg-surface/60 px-2.5 text-xs text-muted-foreground transition-colors hover:bg-surface-raised/70 hover:text-foreground"
              >
                <MessageSquarePlus className="h-3.5 w-3.5" />
                {noteOpen ? "Hide" : submission.reviewNote ? "Note" : "+ Note"}
              </button>
              <Link
                href={editHref}
                className="inline-flex h-8 items-center gap-1 rounded-md border border-border bg-surface/60 px-2.5 text-xs text-muted-foreground transition-colors hover:bg-surface-raised/70 hover:text-foreground"
              >
                <Pencil className="h-3.5 w-3.5" />
                Edit
              </Link>
              <button
                type="button"
                onClick={() =>
                  confirm.ask({
                    title: `Delete ${submission.submitter.albionName}'s submission?`,
                    message: (
                      <>
                        This will permanently remove {submission.items.length} item
                        {submission.items.length === 1 ? "" : "s"} and{" "}
                        {submission.screenshots.length} screenshot
                        {submission.screenshots.length === 1 ? "" : "s"}
                        {(() => {
                          const n = ocBreakClipsForDisplay(submission).length;
                          return n > 0
                            ? ` + ${n} OC break clip${n === 1 ? "" : "s"}`
                            : "";
                        })()}
                        . The tally will
                        recompute immediately. This cannot be undone.
                      </>
                    ),
                    confirmLabel: "Delete",
                    tone: "danger",
                    onConfirm: doDelete,
                  })
                }
                disabled={pendingAction === "delete"}
                className="inline-flex h-8 items-center gap-1 rounded-md border border-red-500/40 bg-red-500/5 px-2.5 text-xs text-red-300 transition-colors hover:bg-red-500/15 disabled:opacity-40"
              >
                {pendingAction === "delete" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Trash2 className="h-3.5 w-3.5" />
                )}
                Delete
              </button>
            </div>
          </div>

          {noteOpen ? (
            <div className="space-y-2">
              <textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
                rows={2}
                placeholder="Optional officer note (visible to submitter)"
                className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-xs text-foreground placeholder:text-muted-foreground/60 focus:border-primary focus:outline-none"
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={saveNote}
                  disabled={pendingAction === "note"}
                  className="inline-flex h-8 items-center gap-1 rounded-md border border-primary/50 bg-primary/10 px-2.5 text-xs font-medium text-primary transition-colors hover:bg-primary/20 disabled:opacity-40"
                >
                  {pendingAction === "note" ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : null}
                  Save note
                </button>
              </div>
            </div>
          ) : null}

          {error ? (
            <p className="text-xs text-red-400" role="alert">
              {error}
            </p>
          ) : null}
        </div>
      </article>
      <MediaLightbox
        media={lightbox.media}
        onClose={lightbox.close}
        onPrev={lightbox.total > 1 ? lightbox.prev : undefined}
        onNext={lightbox.total > 1 ? lightbox.next : undefined}
        index={lightbox.index}
        total={lightbox.total}
      />
      {confirm.dialog}
    </>
  );
}

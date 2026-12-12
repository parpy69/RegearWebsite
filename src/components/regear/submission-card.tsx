"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Pencil, ImageIcon, Video as VideoIcon, User } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { MediaLightbox, useMediaLightbox } from "@/components/regear/media-lightbox";
import { OfficerReviewBar } from "@/components/regear/officer-review-bar";
import { submissionDomId } from "@/lib/submission-focus";
import {
  formatReviewActionBy,
  formatSubmissionStatusLabel,
  ocBreakClipsForDisplay,
  submitterHasT10Regear,
  type SubmissionWithRelations,
} from "@/lib/submissions";
import { T10RegearBadge } from "@/components/regear/t10-regear-badge";
import { ChestBadge } from "@/components/regear/chest-badge";
import { tierBadgeClassName } from "@/lib/item-chip-styles";
import { cn } from "@/lib/utils";
import { SubmissionEditTrail } from "@/components/regear/submission-edit-trail";
import {
  officerNotesForDisplay,
  toClientOfficerNotes,
} from "@/lib/officer-notes";
import { sortItemsByGearSlot } from "@/lib/item-slot-order";

const STATUS_TONE: Record<
  string,
  "primary" | "success" | "warning" | "muted" | "destructive"
> = {
  PENDING: "warning",
  APPROVED: "success",
  REGEARED: "primary",
  REJECTED: "destructive",
};

interface SubmissionCardProps {
  submission: SubmissionWithRelations;
  editHref?: string | null;
  currentUserId: string;
  /** If true, render the inline approve/reject/regear controls. */
  showReviewControls?: boolean;
  /** Admin-only reopen control inside the review bar. */
  canReopen?: boolean;
  /** Admin-only delete on the thread page. */
  canDelete?: boolean;
  /** Admin-only, Gucci Return: mark single items as not returned. */
  canMarkReturns?: boolean;
}

export function SubmissionCard({
  submission,
  editHref,
  currentUserId,
  showReviewControls,
  canReopen,
  canDelete,
  canMarkReturns,
}: SubmissionCardProps) {
  const router = useRouter();
  const [returnBusy, setReturnBusy] = useState<string | null>(null);
  const [returnError, setReturnError] = useState<string | null>(null);

  async function setNotReturned(
    si: { id: string; itemId: string; tier: number },
    notReturned: boolean,
  ) {
    setReturnBusy(si.id);
    setReturnError(null);
    const res = await fetch(`/api/regear/submissions/${submission.id}/returned`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ itemId: si.itemId, tier: si.tier, notReturned }),
    });
    setReturnBusy(null);
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      setReturnError(body?.error?.message ?? "Couldn't update this item.");
      return;
    }
    router.refresh();
  }

  const lightbox = useMediaLightbox();
  const isMine = submission.submitterId === currentUserId;
  const canEdit = Boolean(editHref);
  const tone = STATUS_TONE[submission.status] ?? "muted";
  const items = sortItemsByGearSlot(submission.items);
  const returnedItems = items.filter((i) => !i.notReturned);
  const hasNotReturned = returnedItems.length !== items.length;
  const totalUnits = returnedItems.reduce((n, i) => n + i.quantity, 0);
  const reviewAction = formatReviewActionBy(
    submission.status,
    submission.reviewedBy?.albionName,
    submission.reviewedAt,
  );
  const officerNotes = toClientOfficerNotes(officerNotesForDisplay(submission));
  const submittedAt = new Date(submission.createdAt).toLocaleString(undefined, {
    hour: "2-digit",
    minute: "2-digit",
    month: "short",
    day: "numeric",
  });

  return (
    <>
      <Card
        id={submissionDomId(submission.id)}
        className={cn(
          "scroll-mt-28 overflow-hidden transition-[box-shadow,background-color] duration-300",
          "data-[submission-focus]:bg-primary/12 data-[submission-focus]:shadow-[inset_0_0_0_2px_hsl(var(--primary)/0.7)]",
        )}
      >        <CardContent className="py-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center gap-1.5 text-sm font-semibold text-foreground">
                  <User className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
                  {submission.submitter.albionName}
                </div>
                <ChestBadge chestNumber={submission.submitter.chestNumber} />
                {submitterHasT10Regear(submission.submitter) ? <T10RegearBadge /> : null}
                <Badge tone={tone}>
                  {formatSubmissionStatusLabel(submission.status)}
                </Badge>
                {isMine ? <Badge tone="muted">you</Badge> : null}
              </div>
              <div className="text-xs text-muted-foreground">
                Submitted {submittedAt}
                {submission.location ? ` · ${submission.location}` : ""}
                {submission.deathTime ? ` · ${submission.deathTime}` : ""}
              </div>
            </div>
            <div className="flex items-center gap-2">
              {submission.screenshots.length > 0 ? (
                <button
                  type="button"
                  onClick={() =>
                    lightbox.openGallery(
                      submission.screenshots.map((s, i) => ({
                        url: s.url,
                        kind: "image",
                        alt: `${submission.submitter.albionName} death ${i + 1}`,
                      })),
                      0,
                    )
                  }
                  className="inline-flex items-center gap-1 rounded-md border border-border bg-surface/60 px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:bg-surface-raised/70 hover:text-foreground"
                  aria-label="View screenshots"
                >
                  <ImageIcon className="h-3.5 w-3.5" />
                  {submission.screenshots.length === 1
                    ? "Screenshot"
                    : `Screenshots (${submission.screenshots.length})`}
                </button>
              ) : null}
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
                  className="inline-flex items-center gap-1 rounded-md border border-primary/40 bg-primary/10 px-2.5 py-1 text-xs text-primary transition-colors hover:bg-primary/20"
                  aria-label={
                    all.length > 1
                      ? `Play OC break clip ${i + 1}`
                      : "Play OC break video"
                  }
                >
                  <VideoIcon className="h-3.5 w-3.5" />
                  {all.length > 1 ? `OC break ${i + 1}` : "OC break"}
                </button>
              ))}
              {canEdit && editHref ? (
                <Link
                  href={editHref}
                  className="inline-flex items-center gap-1 rounded-md border border-primary/50 bg-primary/10 px-2.5 py-1 text-xs text-primary transition-colors hover:bg-primary/20"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Edit
                </Link>
              ) : null}
            </div>
          </div>

          <ul className="mt-3 flex flex-col items-start gap-1.5">
            {items.map((si) => (
              <li
                key={si.id}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-md border border-border/70 bg-surface/60 px-2 py-1 text-xs",
                  si.notReturned && "border-dashed bg-surface/30",
                )}
              >
                <span
                  className={cn(
                    "rounded-sm px-1.5 py-0.5 font-mono text-[0.7rem] font-semibold tabular-nums",
                    tierBadgeClassName(si.tier),
                  )}
                >
                  T{si.tier}
                </span>
                <span
                  className={cn(
                    "font-medium text-foreground",
                    si.notReturned && "text-muted-foreground line-through",
                  )}
                >
                  {si.item.name}
                </span>
                <span
                  className={cn(
                    "font-mono text-sm font-semibold tabular-nums text-foreground",
                    si.notReturned && "text-muted-foreground line-through",
                  )}
                >
                  ×{si.quantity}
                </span>
                {si.notReturned ? (
                  <span className="rounded-sm bg-destructive/10 px-1.5 py-0.5 text-[0.65rem] font-medium uppercase tracking-wider text-destructive">
                    Not returned
                  </span>
                ) : null}
                {canMarkReturns ? (
                  <button
                    type="button"
                    disabled={returnBusy === si.id}
                    onClick={() => void setNotReturned(si, !si.notReturned)}
                    title={
                      si.notReturned
                        ? "Mark this item as returned again"
                        : "Mark this item as not returned"
                    }
                    className="ml-1 rounded border border-border px-1.5 py-0.5 text-[0.65rem] text-muted-foreground transition-colors hover:border-destructive/50 hover:text-destructive disabled:opacity-50"
                  >
                    {returnBusy === si.id
                      ? "…"
                      : si.notReturned
                        ? "Undo"
                        : "Not returned"}
                  </button>
                ) : null}
              </li>
            ))}
          </ul>

          {showReviewControls ? (
            <SubmissionEditTrail
              logs={submission.editLogs}
              submitterId={submission.submitterId}
            />
          ) : null}

          {submission.notes ? (
            <p className="mt-3 whitespace-pre-wrap rounded-md border border-border/50 bg-surface/40 px-3 py-2 text-xs text-muted-foreground">
              {submission.notes}
            </p>
          ) : null}

          {officerNotes.length > 0 && !showReviewControls ? (
            <div className="mt-3 space-y-1.5 rounded-md border border-primary/30 bg-primary/5 px-3 py-2">
              {reviewAction ? (
                <p className="text-xs text-muted-foreground">{reviewAction}</p>
              ) : null}
              {officerNotes.map((note) => (
                <p key={note.id} className="whitespace-pre-wrap text-xs text-primary/90">
                  <span className="text-muted-foreground">
                    Note by {note.authorNameSnap}:{" "}
                  </span>
                  {note.body}
                </p>
              ))}
            </div>
          ) : null}

          {officerNotes.length === 0 && !showReviewControls && reviewAction ? (
            <p className="mt-3 text-xs text-muted-foreground">{reviewAction}</p>
          ) : null}

          {returnError ? (
            <p className="mt-2 text-xs text-destructive">{returnError}</p>
          ) : null}

          <div className="mt-3 text-[0.65rem] uppercase tracking-widest text-muted-foreground/60">
            {hasNotReturned
              ? `${returnedItems.length} of ${items.length} item${items.length === 1 ? "" : "s"} returned`
              : `${items.length} item${items.length === 1 ? "" : "s"}`}{" "}
            · {totalUnits} unit{totalUnits === 1 ? "" : "s"}
          </div>

          {showReviewControls ? (
            <OfficerReviewBar
              submissionId={submission.id}
              status={submission.status}
              notes={officerNotes}
              currentUserId={currentUserId}
              reviewerName={submission.reviewedBy?.albionName}
              reviewedAt={submission.reviewedAt}
              submitterName={submission.submitter.albionName}
              canReopen={canReopen}
              canDelete={canDelete}
            />
          ) : null}
        </CardContent>
      </Card>
      <MediaLightbox
        media={lightbox.media}
        onClose={lightbox.close}
        onPrev={lightbox.total > 1 ? lightbox.prev : undefined}
        onNext={lightbox.total > 1 ? lightbox.next : undefined}
        index={lightbox.index}
        total={lightbox.total}
      />
    </>
  );
}

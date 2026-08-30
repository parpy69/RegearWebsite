"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, XCircle, Undo2, Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { formatReviewActionBy } from "@/lib/submissions";

type Status = "PENDING" | "APPROVED" | "REJECTED" | "REGEARED";

interface Props {
  submissionId: string;
  status: Status;
  reviewNote?: string | null;
  reviewerName?: string | null;
  noteAuthorName?: string | null;
  submitterName?: string;
  /** Reopen (status → PENDING) is admin-only. Officers keep Approve/Deny/Edit. */
  canReopen?: boolean;
  /** Admin-only permanent delete. */
  canDelete?: boolean;
}

/**
 * Officer-only inline review controls. Fires the tally to update on the
 * server, then triggers a router refresh so the page's Server Components
 * re-run and every dashboard/thread/summary shows the new numbers.
 *
 * "Delivered" maps to DB status REGEARED (kept for tallies / history).
 */
export function OfficerReviewBar({
  submissionId,
  status,
  reviewNote,
  reviewerName,
  noteAuthorName,
  submitterName,
  canReopen = false,
  canDelete = false,
}: Props) {
  const router = useRouter();
  const [note, setNote] = useState(reviewNote ?? "");
  const [showNote, setShowNote] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [savingNote, setSavingNote] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteArmed, setDeleteArmed] = useState(false);

  useEffect(() => {
    setNote(reviewNote ?? "");
  }, [reviewNote]);

  async function submit(next: Status) {
    setError(null);
    const res = await fetch(`/api/regear/submissions/${submissionId}/review`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        status: next,
        reviewNote: note.trim() ? note.trim() : null,
      }),
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      setError(body?.error?.message ?? `Request failed (${res.status}).`);
      return;
    }
    startTransition(() => router.refresh());
  }

  async function saveNote() {
    setError(null);
    setSavingNote(true);
    const res = await fetch(`/api/regear/submissions/${submissionId}/review`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        status,
        reviewNote: note.trim() ? note.trim() : null,
      }),
    });
    setSavingNote(false);
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      setError(body?.error?.message ?? `Request failed (${res.status}).`);
      return;
    }
    setShowNote(false);
    startTransition(() => router.refresh());
  }

  async function doDelete() {
    setError(null);
    setDeleting(true);
    const res = await fetch(`/api/regear/submissions/${submissionId}`, {
      method: "DELETE",
    });
    setDeleting(false);
    if (!res.ok) {
      setDeleteArmed(false);
      const body = await res.json().catch(() => ({}));
      setError(body?.error?.message ?? `Request failed (${res.status}).`);
      return;
    }
    startTransition(() => router.refresh());
  }

  function onDeliveredToggle(checked: boolean) {
    if (checked) void submit("REGEARED");
    else void submit("APPROVED");
  }

  const reviewAction = formatReviewActionBy(status, reviewerName);
  const delivered = status === "REGEARED";
  const deliveredDisabled = pending || status === "REJECTED";

  const btn = (
    label: string,
    icon: React.ReactNode,
    target: Status,
    tone: "success" | "danger" | "primary" | "muted",
  ) => {
    const lockedByDelivery =
      status === "REGEARED" && (target === "APPROVED" || target === "REJECTED");
    const disabled = pending || status === target || lockedByDelivery;
    return (
      <button
        type="button"
        onClick={() => submit(target)}
        disabled={disabled}
        title={
          lockedByDelivery
            ? "Uncheck Delivered first (or Reopen)"
            : undefined
        }
        className={cn(
          "inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40",
          tone === "success" &&
            "border-emerald-600/45 bg-emerald-500/10 text-emerald-800 hover:bg-emerald-500/20 dark:border-emerald-500/40 dark:text-emerald-300",
          tone === "danger" &&
            "border-red-600/45 bg-red-500/10 text-red-700 hover:bg-red-500/20 dark:border-red-500/40 dark:text-red-300",
          tone === "primary" &&
            "border-primary/40 bg-primary/10 text-primary hover:bg-primary/20",
          tone === "muted" &&
            "border-border bg-surface/60 text-muted-foreground hover:bg-surface-raised/60",
        )}
      >
        {pending && status !== target ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
        ) : (
          icon
        )}
        {label}
      </button>
    );
  };

  return (
    <>
      <div className="mt-3 rounded-md border border-border/60 bg-surface/30 px-3 py-2">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 space-y-0.5">
            <div className="text-sm font-bold uppercase tracking-widest text-foreground">
              Officer review
            </div>
            {reviewAction ? (
              <div className="text-xs text-muted-foreground">{reviewAction}</div>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <label
              className={cn(
                "inline-flex h-8 cursor-pointer items-center gap-2 rounded-md border px-2.5 text-xs font-semibold transition-colors",
                delivered
                  ? "border-sky-500/50 bg-sky-500/15 text-sky-300"
                  : "border-border bg-surface/60 text-muted-foreground hover:border-sky-500/40 hover:text-foreground",
                deliveredDisabled && "cursor-not-allowed opacity-40",
              )}
              title={
                status === "REJECTED"
                  ? "Reopen or approve before marking delivered"
                  : delivered
                    ? "Uncheck to undo delivery"
                    : "Mark regear as delivered to the member"
              }
            >
              {pending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <input
                  type="checkbox"
                  className="h-3.5 w-3.5 accent-sky-400"
                  checked={delivered}
                  disabled={deliveredDisabled}
                  onChange={(e) => onDeliveredToggle(e.target.checked)}
                />
              )}
              Delivered
            </label>
            {btn("Approve", <CheckCircle2 className="h-3.5 w-3.5" />, "APPROVED", "success")}
            {btn("Deny", <XCircle className="h-3.5 w-3.5" />, "REJECTED", "danger")}
            {canReopen && status !== "PENDING"
              ? btn("Reopen", <Undo2 className="h-3.5 w-3.5" />, "PENDING", "muted")
              : null}
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => setShowNote((v) => !v)}
            >
              {showNote ? "Hide note" : reviewNote ? "Edit note" : "+ Note"}
            </Button>
            {canDelete ? (
              deleteArmed ? (
                <span className="inline-flex items-center gap-1">
                  <button
                    type="button"
                    disabled={pending || deleting}
                    onClick={() => void doDelete()}
                    className="inline-flex h-8 items-center gap-1 rounded-md border border-red-500/60 bg-red-500/90 px-2.5 text-xs font-semibold text-white transition-colors hover:bg-red-500 disabled:opacity-40"
                  >
                    {deleting ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="h-3.5 w-3.5" />
                    )}
                    Confirm delete
                  </button>
                  <button
                    type="button"
                    disabled={deleting}
                    onClick={() => setDeleteArmed(false)}
                    className="inline-flex h-8 items-center rounded-md border border-border bg-surface/60 px-2.5 text-xs text-muted-foreground transition-colors hover:bg-surface-raised/70 hover:text-foreground disabled:opacity-40"
                  >
                    Cancel
                  </button>
                </span>
              ) : (
                <button
                  type="button"
                  disabled={pending || deleting}
                  onClick={() => {
                    setError(null);
                    setDeleteArmed(true);
                  }}
                  className="inline-flex h-8 items-center gap-1 rounded-md border border-red-600/45 bg-red-500/5 px-2.5 text-xs text-red-700 transition-colors hover:bg-red-500/15 disabled:opacity-40 dark:border-red-500/40 dark:text-red-300"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete
                </button>
              )
            ) : null}
          </div>
        </div>
        {showNote ? (
          <div className="mt-2 space-y-2">
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={2}
              placeholder="Optional reason / context (visible to submitter)"
              className="w-full rounded-md border border-border bg-background px-2 py-1 text-xs text-foreground placeholder:text-muted-foreground/60 focus:border-primary focus:outline-none"
            />
            <div className="flex justify-end">
              <Button
                type="button"
                size="sm"
                onClick={saveNote}
                disabled={pending || savingNote}
              >
                {savingNote ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : null}
                Save note
              </Button>
            </div>
          </div>
        ) : reviewNote ? (
          <p className="mt-2 whitespace-pre-wrap text-xs text-muted-foreground">
            {noteAuthorName ? `Note by ${noteAuthorName}: ` : "Note: "}
            {reviewNote}
          </p>
        ) : null}
        {deleteArmed && !deleting ? (
          <p className="mt-2 text-xs text-red-700/90 dark:text-red-300/90">
            Permanently removes {submitterName ?? "this"} submission, media, and
            tally rows. Cannot be undone.
          </p>
        ) : null}
        {error ? (
          <p className="mt-2 text-xs text-red-700 dark:text-red-400">{error}</p>
        ) : null}
      </div>
    </>
  );
}

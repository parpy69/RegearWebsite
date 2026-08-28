"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, XCircle, Undo2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { formatReviewActionBy } from "@/lib/submissions";

type Status = "PENDING" | "APPROVED" | "REJECTED" | "REGEARED";

interface Props {
  submissionId: string;
  status: Status;
  reviewNote?: string | null;
  reviewerName?: string | null;
  /** Reopen (status → PENDING) is admin-only. Officers keep Approve/Deny/Edit. */
  canReopen?: boolean;
}

/**
 * Officer-only inline review controls. Fires the tally to update on the
 * server, then triggers a router refresh so the page's Server Components
 * re-run and every dashboard/thread/summary shows the new numbers.
 */
export function OfficerReviewBar({
  submissionId,
  status,
  reviewNote,
  reviewerName,
  canReopen = false,
}: Props) {
  const router = useRouter();
  const [note, setNote] = useState(reviewNote ?? "");
  const [showNote, setShowNote] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [savingNote, setSavingNote] = useState(false);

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

  const reviewAction = formatReviewActionBy(status, reviewerName);
  const noteAuthor =
    reviewNote && reviewerName ? `Note by ${reviewerName}` : null;

  const btn = (
    label: string,
    icon: React.ReactNode,
    target: Status,
    tone: "success" | "danger" | "primary" | "muted",
  ) => {
    const disabled = pending || status === target;
    return (
      <button
        type="button"
        onClick={() => submit(target)}
        disabled={disabled}
        className={cn(
          "inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40",
          tone === "success" &&
            "border-emerald-500/40 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20",
          tone === "danger" &&
            "border-red-500/40 bg-red-500/10 text-red-300 hover:bg-red-500/20",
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
    <div className="mt-3 rounded-md border border-border/60 bg-surface/30 px-3 py-2">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 space-y-0.5">
          <div className="text-sm font-bold uppercase tracking-widest text-foreground">
            Officer review
          </div>
          {reviewAction ? (
            <div className="text-xs text-muted-foreground">{reviewAction}</div>
          ) : null}
          {noteAuthor ? (
            <div className="text-xs text-muted-foreground">{noteAuthor}</div>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-1.5">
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
          <span className="mr-1 uppercase tracking-widest text-muted-foreground/70">
            Officer note
          </span>
          {reviewNote}
        </p>
      ) : null}
      {error ? (
        <p className="mt-2 text-xs text-red-400">{error}</p>
      ) : null}
    </div>
  );
}

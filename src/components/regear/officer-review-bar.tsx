"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, XCircle, Undo2, Loader2, Trash2, Pencil, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { formatReviewActionBy } from "@/lib/submissions";
import type { OfficerNoteClient } from "@/lib/officer-notes";

type Status = "PENDING" | "APPROVED" | "REJECTED" | "REGEARED";

interface Props {
  submissionId: string;
  status: Status;
  notes: OfficerNoteClient[];
  currentUserId: string;
  reviewerName?: string | null;
  reviewedAt?: Date | string | null;
  submitterName?: string;
  /** Reopen (status → PENDING) is admin-only. Officers keep Approve/Deny/Edit. */
  canReopen?: boolean;
  /** Admin-only permanent delete. */
  canDelete?: boolean;
}

function formatNoteWhen(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    hour: "2-digit",
    minute: "2-digit",
    month: "short",
    day: "numeric",
  });
}

/**
 * Officer-only inline review controls. Fires the tally to update on the
 * server, then triggers a router refresh so the page's Server Components
 * re-run and every dashboard/thread/summary shows the new numbers.
 *
 * Notes are per-officer: anyone can add their own, nobody can edit another's.
 *
 * "Delivered" maps to DB status REGEARED (kept for tallies / history).
 */
export function OfficerReviewBar({
  submissionId,
  status,
  notes,
  currentUserId,
  reviewerName,
  reviewedAt,
  submitterName,
  canReopen = false,
  canDelete = false,
}: Props) {
  const router = useRouter();
  const [composer, setComposer] = useState<"new" | string | null>(null);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [savingNote, setSavingNote] = useState(false);
  const [deletingNoteId, setDeletingNoteId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteArmed, setDeleteArmed] = useState(false);

  function refresh() {
    startTransition(() => router.refresh());
  }

  async function submit(next: Status) {
    setError(null);
    if (composer === "new" && draft.trim()) {
      const saved = await postNote(draft.trim());
      if (!saved) return;
      setComposer(null);
      setDraft("");
    }
    const res = await fetch(`/api/regear/submissions/${submissionId}/review`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: next }),
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      setError(body?.error?.message ?? `Request failed (${res.status}).`);
      return;
    }
    refresh();
  }

  async function postNote(body: string): Promise<boolean> {
    const res = await fetch(`/api/regear/submissions/${submissionId}/notes`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ body }),
    });
    if (!res.ok) {
      const json = await res.json().catch(() => ({}));
      setError(json?.error?.message ?? `Request failed (${res.status}).`);
      return false;
    }
    return true;
  }

  async function saveNote() {
    const body = draft.trim();
    if (!body || !composer) return;
    setError(null);
    setSavingNote(true);
    const res =
      composer === "new"
        ? await fetch(`/api/regear/submissions/${submissionId}/notes`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ body }),
          })
        : await fetch(`/api/regear/submissions/${submissionId}/notes/${composer}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ body }),
          });
    setSavingNote(false);
    if (!res.ok) {
      const json = await res.json().catch(() => ({}));
      setError(json?.error?.message ?? `Request failed (${res.status}).`);
      return;
    }
    setComposer(null);
    setDraft("");
    refresh();
  }

  async function removeNote(noteId: string) {
    setError(null);
    setDeletingNoteId(noteId);
    const res = await fetch(`/api/regear/submissions/${submissionId}/notes/${noteId}`, {
      method: "DELETE",
    });
    setDeletingNoteId(null);
    if (!res.ok) {
      const json = await res.json().catch(() => ({}));
      setError(json?.error?.message ?? `Request failed (${res.status}).`);
      return;
    }
    if (composer === noteId) {
      setComposer(null);
      setDraft("");
    }
    refresh();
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
    refresh();
  }

  function onDeliveredToggle(checked: boolean) {
    if (checked) void submit("REGEARED");
    else void submit("APPROVED");
  }

  function openNewNote() {
    setError(null);
    setComposer("new");
    setDraft("");
  }

  function openEdit(note: OfficerNoteClient) {
    setError(null);
    setComposer(note.id);
    setDraft(note.body);
  }

  const reviewAction = formatReviewActionBy(status, reviewerName, reviewedAt);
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
              className="gap-1"
              onClick={() =>
                composer === "new" ? (setComposer(null), setDraft("")) : openNewNote()
              }
            >
              {composer === "new" ? (
                "Hide note"
              ) : (
                <>
                  <Plus className="h-3.5 w-3.5" />
                  Note
                </>
              )}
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

        {notes.length > 0 ? (
          <ul className="mt-2 space-y-2">
            {notes.map((note) => {
              const own = note.authorId === currentUserId;
              const editing = composer === note.id;
              return (
                <li
                  key={note.id}
                  className="rounded-md border border-border/50 bg-background/40 px-2.5 py-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs text-muted-foreground">
                      <span className="font-medium text-foreground/90">
                        {note.authorNameSnap}
                      </span>
                      {" · "}
                      {formatNoteWhen(note.createdAt)}
                    </p>
                    {own ? (
                      <span className="inline-flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            editing
                              ? (setComposer(null), setDraft(""))
                              : openEdit(note)
                          }
                          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[0.7rem] text-muted-foreground hover:bg-surface-raised/70 hover:text-foreground"
                        >
                          <Pencil className="h-3 w-3" />
                          {editing ? "Cancel" : "Edit"}
                        </button>
                        <button
                          type="button"
                          disabled={deletingNoteId === note.id}
                          onClick={() => void removeNote(note.id)}
                          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[0.7rem] text-red-700 hover:bg-red-500/10 dark:text-red-300"
                        >
                          {deletingNoteId === note.id ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <Trash2 className="h-3 w-3" />
                          )}
                          Delete
                        </button>
                      </span>
                    ) : null}
                  </div>
                  {editing ? (
                    <NoteDraft
                      draft={draft}
                      onChange={setDraft}
                      onSave={() => void saveNote()}
                      saving={savingNote}
                      pending={pending}
                      submitLabel="Save note"
                      placeholder="Edit your note"
                    />
                  ) : (
                    <p className="mt-1 whitespace-pre-wrap text-xs text-foreground/90">
                      {note.body}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        ) : null}

        {composer === "new" ? (
          <NoteDraft
            draft={draft}
            onChange={setDraft}
            onSave={() => void saveNote()}
            saving={savingNote}
            pending={pending}
            submitLabel="Add note"
            placeholder="Your note (visible to the submitter). Does not replace other officers' notes."
          />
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

function NoteDraft({
  draft,
  onChange,
  onSave,
  saving,
  pending,
  submitLabel,
  placeholder,
}: {
  draft: string;
  onChange: (value: string) => void;
  onSave: () => void;
  saving: boolean;
  pending: boolean;
  submitLabel: string;
  placeholder: string;
}) {
  return (
    <div className="mt-2 space-y-2">
      <textarea
        value={draft}
        onChange={(e) => onChange(e.target.value)}
        rows={2}
        placeholder={placeholder}
        className="w-full rounded-md border border-border bg-background px-2 py-1 text-xs text-foreground placeholder:text-muted-foreground/60 focus:border-primary focus:outline-none"
      />
      <div className="flex justify-end">
        <Button
          type="button"
          size="sm"
          onClick={onSave}
          disabled={pending || saving || !draft.trim()}
        >
          {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
          {submitLabel}
        </Button>
      </div>
    </div>
  );
}

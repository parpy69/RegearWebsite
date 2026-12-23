"use client";

import { useEffect, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { AlertTriangle, Check, Loader2, Pencil } from "lucide-react";
import { cn } from "@/lib/utils";

interface Props {
  userId: string;
  currentChest: string | null;
}

/**
 * Officer/Admin chest code editor (typed values like HA12). Unique per roster —
 * 409 pops a modal naming who already holds that chest.
 */
export function UserChestEdit({ userId, currentChest }: Props) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(currentChest ?? "");
  const [error, setError] = useState<string | null>(null);
  const [popup, setPopup] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [mounted, setMounted] = useState(false);

  useEffect(() => setMounted(true), []);
  useEffect(() => {
    setValue(currentChest ?? "");
  }, [currentChest]);

  function cancel() {
    setEditing(false);
    setValue(currentChest ?? "");
    setError(null);
  }

  async function save() {
    const trimmed = value.trim();
    const next = trimmed ? trimmed.toUpperCase() : null;

    if (next === (currentChest ?? null)) {
      cancel();
      return;
    }

    if (next && !/^[A-Za-z0-9][A-Za-z0-9\- ]*$/.test(next)) {
      setError("Letters, numbers, spaces, or hyphens only (e.g. HA12).");
      return;
    }
    if (next && next.length > 16) {
      setError("Chest code is too long (max 16).");
      return;
    }

    setError(null);
    const res = await fetch(`/api/admin/users/${userId}/chest`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chestNumber: next }),
    });
    const body = (await res.json().catch(() => null)) as {
      error?: { message?: string; code?: string };
    } | null;

    if (!res.ok) {
      const msg = body?.error?.message ?? "Failed to update chest";
      if (res.status === 409 || body?.error?.code === "CHEST_TAKEN") {
        setPopup(msg);
        setError(null);
        return;
      }
      setError(msg);
      return;
    }

    setEditing(false);
    startTransition(() => router.refresh());
  }

  return (
    <>
      {!editing ? (
        <div className="flex items-center gap-1.5">
          <span
            className={cn(
              "font-mono text-sm",
              currentChest
                ? "rounded-md border border-[#ED93B1] bg-[#F4C0D1] px-2 py-0.5 font-bold text-[#4B1528] dark:border-rose-400 dark:bg-[#3d1b27] dark:text-rose-300"
                : "text-muted-foreground",
            )}
          >
            {currentChest ?? "—"}
          </span>
          <button
            type="button"
            onClick={() => setEditing(true)}
            title={currentChest ? "Change chest" : "Assign chest"}
            className="rounded p-1 text-muted-foreground transition hover:bg-surface-raised hover:text-foreground"
          >
            <Pencil className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : (
        <div className="flex min-w-0 flex-col gap-1">
          <input
            value={value}
            onChange={(e) => setValue(e.target.value.slice(0, 16))}
            onKeyDown={(e) => {
              if (e.key === "Enter") void save();
              if (e.key === "Escape") cancel();
            }}
            disabled={pending}
            autoFocus
            placeholder="HA12"
            className={cn(
              "w-full min-w-0 rounded-md border border-border bg-surface px-2 py-1 font-mono text-sm uppercase outline-none focus:border-primary",
              error ? "border-destructive/60" : "",
            )}
          />
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => void save()}
              disabled={pending}
              title="Save"
              className="inline-flex h-7 items-center gap-1 rounded-md border border-primary/40 bg-primary/10 px-2 text-xs font-medium text-primary transition hover:bg-primary/20 disabled:opacity-50"
            >
              {pending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Check className="h-3.5 w-3.5" />
              )}
              Save
            </button>
            <button
              type="button"
              onClick={cancel}
              disabled={pending}
              title="Cancel"
              className="inline-flex h-7 items-center rounded-md border border-border bg-surface/60 px-2 text-xs text-muted-foreground transition hover:bg-surface-raised/70 hover:text-foreground disabled:opacity-50"
            >
              Cancel
            </button>
          </div>
          {error ? (
            <span className="text-xs text-destructive">{error}</span>
          ) : (
            <span className="text-[0.65rem] text-muted-foreground">
              Clear + save to unassign
            </span>
          )}
        </div>
      )}

      {mounted && popup
        ? createPortal(
            <div
              role="alertdialog"
              aria-modal="true"
              className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
              onClick={() => setPopup(null)}
            >
              <div
                className="w-full max-w-sm rounded-lg border border-border bg-surface-raised p-5 shadow-2xl"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-start gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-amber-500/15 text-amber-400">
                    <AlertTriangle className="h-5 w-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 className="font-display text-base font-semibold text-foreground">
                      Chest already taken
                    </h3>
                    <p className="mt-1 text-sm text-muted-foreground">{popup}</p>
                  </div>
                </div>
                <div className="mt-5 flex justify-end">
                  <button
                    type="button"
                    onClick={() => setPopup(null)}
                    className="inline-flex h-9 items-center rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
                  >
                    Got it
                  </button>
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}

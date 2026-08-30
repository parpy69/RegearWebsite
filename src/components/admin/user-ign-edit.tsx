"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2, Pencil, X } from "lucide-react";
import { cn } from "@/lib/utils";

interface Props {
  userId: string;
  currentIgn: string;
  disabled?: boolean;
  disabledReason?: string;
}

/**
 * Inline IGN editor for the admin users table.
 *
 * Pencil icon flips the row into edit mode. Save → PATCH /api/admin/users/[id]/ign.
 * The server enforces uniqueness (case-insensitive) and returns 409 on collision.
 * Router.refresh() re-runs the server component so the new name shows up in the
 * URL of every consumer without a hard reload.
 */
export function UserIgnEdit({ userId, currentIgn, disabled, disabledReason }: Props) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(currentIgn);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function cancel() {
    setEditing(false);
    setValue(currentIgn);
    setError(null);
  }

  async function save() {
    const next = value.trim();
    if (!next || next === currentIgn) {
      cancel();
      return;
    }
    setError(null);
    const res = await fetch(`/api/admin/users/${userId}/ign`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ albionName: next }),
    });
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as
        | { error?: { message?: string } }
        | null;
      setError(body?.error?.message ?? "Failed to update IGN");
      return;
    }
    setEditing(false);
    startTransition(() => router.refresh());
  }

  if (!editing) {
    return (
      <div className="flex items-center gap-2">
        <span
          data-user-ign
          className="truncate font-mono text-sm font-medium text-foreground"
        >
          {currentIgn}
        </span>
        {!disabled ? (
          <button
            type="button"
            onClick={() => setEditing(true)}
            title="Rename IGN"
            className="rounded p-1 text-muted-foreground transition hover:bg-surface-raised hover:text-foreground"
          >
            <Pencil className="h-3.5 w-3.5" />
          </button>
        ) : (
          <span title={disabledReason} className="text-xs text-muted-foreground">
            —
          </span>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-1">
        <input
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") save();
            if (e.key === "Escape") cancel();
          }}
          disabled={pending}
          autoFocus
          maxLength={40}
          className={cn(
            "min-w-0 flex-1 rounded-md border border-border bg-surface px-2 py-1 font-mono text-sm outline-none focus:border-primary",
            error ? "border-destructive/60" : "",
          )}
        />
        <button
          type="button"
          onClick={save}
          disabled={pending}
          title="Save"
          className="rounded p-1 text-primary transition hover:bg-primary/10 disabled:opacity-50"
        >
          {pending ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Check className="h-4 w-4" />
          )}
        </button>
        <button
          type="button"
          onClick={cancel}
          disabled={pending}
          title="Cancel"
          className="rounded p-1 text-muted-foreground transition hover:bg-surface-raised hover:text-foreground disabled:opacity-50"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      {error ? (
        <span className="text-xs text-destructive">{error}</span>
      ) : null}
    </div>
  );
}

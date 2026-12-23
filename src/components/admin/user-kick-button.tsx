"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, UserX } from "lucide-react";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { cn } from "@/lib/utils";

interface Props {
  userId: string;
  albionName: string;
  disabled?: boolean;
  disabledReason?: string;
}

/**
 * Destructive "Kick" control — hard-deletes the account so the IGN can
 * register again. Always goes through the confirm modal first.
 */
export function UserKickButton({
  userId,
  albionName,
  disabled,
  disabledReason,
}: Props) {
  const router = useRouter();
  const confirm = useConfirm();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function onKick() {
    if (disabled || pending) return;
    setError(null);
    confirm.ask({
      title: `Kick ${albionName}?`,
      message: (
        <>
          This <strong>permanently deletes</strong> their account and their
          regear submissions. They will be able to register again with the same
          IGN. This cannot be undone.
        </>
      ),
      confirmLabel: "Kick account",
      cancelLabel: "Cancel",
      tone: "danger",
      onConfirm: async () => {
        const res = await fetch(`/api/admin/users/${userId}`, {
          method: "DELETE",
        });
        if (!res.ok) {
          const body = (await res.json().catch(() => null)) as
            | { error?: { message?: string } }
            | null;
          const msg = body?.error?.message ?? "Failed to kick user";
          setError(msg);
          throw new Error(msg);
        }
        startTransition(() => router.refresh());
      },
    });
  }

  return (
    <div className="flex flex-col items-start gap-1">
      <button
        type="button"
        onClick={onKick}
        disabled={disabled || pending}
        title={disabled ? disabledReason : `Kick ${albionName}`}
        className={cn(
          "inline-flex h-8 w-8 items-center justify-center rounded-md border border-border bg-transparent text-muted-foreground transition hover:border-red-500/50 hover:bg-red-500/10 hover:text-red-500",
          "disabled:cursor-not-allowed disabled:opacity-40",
        )}
        aria-label={`Kick ${albionName}`}
      >
        {pending ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
        ) : (
          <UserX className="h-4 w-4" />
        )}
      </button>
      {error ? <span className="text-[0.65rem] text-destructive">{error}</span> : null}
      {confirm.dialog}
    </div>
  );
}

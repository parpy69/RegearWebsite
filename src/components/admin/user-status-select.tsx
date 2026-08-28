"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { UserStatus } from "@prisma/client";
import { cn } from "@/lib/utils";

const STATUSES: UserStatus[] = [
  UserStatus.PENDING,
  UserStatus.ACTIVE,
  UserStatus.SUSPENDED,
  UserStatus.REMOVED,
  UserStatus.REJECTED,
];

/**
 * Inline dropdown for admins to change a user's `UserStatus`. Optimistically
 * updates the local state and rolls back on server error. Actual
 * self-suspension / last-admin guardrails live in the API route — we just
 * disable the control when the parent tells us to.
 */
export function UserStatusSelect({
  userId,
  currentStatus,
  disabled,
  disabledReason,
}: {
  userId: string;
  currentStatus: UserStatus;
  disabled?: boolean;
  disabledReason?: string;
}) {
  const router = useRouter();
  const [value, setValue] = useState<UserStatus>(currentStatus);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  async function onChange(next: UserStatus) {
    if (next === value) return;
    setError(null);
    const prev = value;
    setValue(next);
    const res = await fetch(`/api/admin/users/${userId}/status`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ status: next }),
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      setError(body?.error?.message ?? "Failed to update status");
      setValue(prev);
      return;
    }
    start(() => router.refresh());
  }

  return (
    <div className="flex flex-col gap-1">
      <select
        value={value}
        disabled={disabled || pending}
        onChange={(e) => onChange(e.target.value as UserStatus)}
        title={disabled ? disabledReason : undefined}
        className={cn(
          "h-9 rounded-md border border-input bg-surface/70 px-2 text-sm text-foreground",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50",
          "disabled:cursor-not-allowed disabled:opacity-60",
        )}
      >
        {STATUSES.map((s) => (
          <option key={s} value={s}>
            {s}
          </option>
        ))}
      </select>
      {error ? <span className="text-xs text-destructive">{error}</span> : null}
    </div>
  );
}

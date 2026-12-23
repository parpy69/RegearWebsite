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

const STATUS_TONE: Record<UserStatus, string> = {
  ACTIVE:
    "border-[#BFDDA0] bg-[#D3EBB8] text-[#27500A] dark:border-[#3b6b4a] dark:bg-[#29523a] dark:text-[#c2ebc9]",
  PENDING:
    "border-[#F5CE98] bg-[#FAE0BB] text-[#633806] dark:border-[#7d5a2a] dark:bg-[#5e4220] dark:text-[#fad9a8]",
  SUSPENDED:
    "border-[#F0BFA3] bg-[#F9D9C6] text-[#6B2A0E] dark:border-[#8a4a2a] dark:bg-[#5a2f1a] dark:text-[#fbd2bd]",
  REMOVED:
    "border-[#D3D1C7] bg-[#ECEBE6] text-[#555] dark:border-[#454b54] dark:bg-[#2b3038] dark:text-[#b0b5bd]",
  REJECTED:
    "border-[#F2B8B8] bg-[#F7CFCF] text-[#791F1F] dark:border-[#7d3a42] dark:bg-[#5e2a31] dark:text-[#fbc4c4]",
};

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
          "h-9 rounded-md border px-2 text-sm font-semibold",
          STATUS_TONE[value],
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

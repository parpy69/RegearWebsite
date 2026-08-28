"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { UserRole } from "@prisma/client";
import { ROLES } from "@/lib/permissions";
import { cn } from "@/lib/utils";

export function UserRoleSelect({
  userId,
  currentRole,
  disabled,
  disabledReason,
}: {
  userId: string;
  currentRole: UserRole;
  disabled?: boolean;
  disabledReason?: string;
}) {
  const router = useRouter();
  const [value, setValue] = useState<UserRole>(currentRole);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  async function onChange(next: UserRole) {
    if (next === value) return;
    setError(null);
    const prev = value;
    setValue(next);
    const res = await fetch(`/api/admin/users/${userId}/role`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ role: next }),
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      setError(body?.error?.message ?? "Failed to update role");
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
        onChange={(e) => onChange(e.target.value as UserRole)}
        title={disabled ? disabledReason : undefined}
        className={cn(
          "h-9 rounded-md border border-input bg-surface/70 px-2 text-sm text-foreground",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50",
          "disabled:cursor-not-allowed disabled:opacity-60",
        )}
      >
        {ROLES.map((r) => (
          <option key={r} value={r}>
            {r}
          </option>
        ))}
      </select>
      {error ? <span className="text-xs text-destructive">{error}</span> : null}
    </div>
  );
}

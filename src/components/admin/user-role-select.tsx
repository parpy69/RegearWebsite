"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { UserRole } from "@prisma/client";
import { cn } from "@/lib/utils";

export function UserRoleSelect({
  userId,
  currentRole,
  allowedRoles,
  disabled,
  disabledReason,
}: {
  userId: string;
  currentRole: UserRole;
  /** Roles the actor may assign. Empty + disabled = locked. */
  allowedRoles: readonly UserRole[];
  disabled?: boolean;
  disabledReason?: string;
}) {
  const router = useRouter();
  const [value, setValue] = useState<UserRole>(currentRole);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const options =
    allowedRoles.length > 0
      ? Array.from(new Set([currentRole, ...allowedRoles]))
      : [currentRole];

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
        disabled={disabled || pending || allowedRoles.length === 0}
        onChange={(e) => onChange(e.target.value as UserRole)}
        title={disabled || allowedRoles.length === 0 ? disabledReason : undefined}
        className={cn(
          "h-9 rounded-md border border-input bg-surface/70 px-2 text-sm text-foreground",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50",
          "disabled:cursor-not-allowed disabled:opacity-60",
        )}
      >
        {options.map((r) => (
          <option key={r} value={r}>
            {r}
          </option>
        ))}
      </select>
      {error ? <span className="text-xs text-destructive">{error}</span> : null}
    </div>
  );
}

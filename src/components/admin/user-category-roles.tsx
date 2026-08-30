"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/utils";

type CategoryOption = { id: string; slug: string; name: string };

/**
 * Multi-select chips for combat roles (thread access + roster flags like T10).
 * Saves immediately on each toggle (full-set replace).
 */
export function UserCategoryRoles({
  userId,
  allCategories,
  selectedIds,
  disabled,
  disabledReason,
}: {
  userId: string;
  allCategories: CategoryOption[];
  selectedIds: string[];
  disabled?: boolean;
  disabledReason?: string;
}) {
  const router = useRouter();
  const [selected, setSelected] = useState(() => new Set(selectedIds));
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  async function toggle(categoryId: string) {
    if (disabled || pending) return;
    setError(null);

    const next = new Set(selected);
    if (next.has(categoryId)) next.delete(categoryId);
    else next.add(categoryId);

    const prev = selected;
    setSelected(next);

    const res = await fetch(`/api/admin/users/${userId}/categories`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ categoryIds: Array.from(next) }),
    });

    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      setError(body?.error?.message ?? "Failed to update combat roles");
      setSelected(prev);
      return;
    }

    start(() => router.refresh());
  }

  return (
    <div title={disabled ? disabledReason : undefined}>
      <p className="mb-1.5 text-[0.65rem] font-semibold uppercase tracking-[0.2em] text-muted-foreground md:hidden">
        Combat roles
      </p>
      <div className="flex flex-wrap gap-1.5">
        {allCategories.map((c) => {
          const on = selected.has(c.id);
          return (
            <button
              key={c.id}
              type="button"
              disabled={disabled || pending}
              onClick={() => toggle(c.id)}
              aria-pressed={on}
              className={cn(
                "h-9 rounded-md border px-2 text-[0.7rem] font-semibold uppercase tracking-wider transition",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50",
                "disabled:cursor-not-allowed disabled:opacity-50",
                on
                  ? "border-primary/60 bg-primary/15 text-primary"
                  : "border-border bg-surface/50 text-muted-foreground hover:border-primary/40 hover:text-foreground",
              )}
            >
              {c.name}
            </button>
          );
        })}
      </div>
      {error ? <span className="mt-1 block text-xs text-destructive">{error}</span> : null}
    </div>
  );
}

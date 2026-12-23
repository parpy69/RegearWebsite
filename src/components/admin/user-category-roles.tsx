"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { SideToast } from "@/components/ui/side-toast";
import { cn } from "@/lib/utils";
import { NEUTRAL_PALETTE, PALETTES, paletteVars } from "@/lib/category-palette";

type CategoryOption = { id: string; slug: string; name: string };

type RoleToast = {
  albionName: string;
  roleName: string;
  granted: boolean;
};

/**
 * Combat roles (thread access + roster flags like T10). Shows only the roles
 * the member has, as coloured chips; "+ Roles" opens a checklist to add or
 * remove any role. Saves immediately on each toggle (full-set replace).
 */
export function UserCategoryRoles({
  userId,
  albionName,
  allCategories,
  selectedIds,
  disabled,
  disabledReason,
}: {
  userId: string;
  albionName: string;
  allCategories: CategoryOption[];
  selectedIds: string[];
  disabled?: boolean;
  disabledReason?: string;
}) {
  const router = useRouter();
  const [selected, setSelected] = useState(() => new Set(selectedIds));
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<RoleToast | null>(null);
  const [pending, start] = useTransition();
  const dismissToast = useCallback(() => setToast(null), []);
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onDown(e: MouseEvent) {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  async function toggle(categoryId: string) {
    if (disabled || pending) return;
    setError(null);

    const role = allCategories.find((c) => c.id === categoryId);
    if (!role) return;

    const next = new Set(selected);
    const granted = !next.has(categoryId);
    if (granted) next.add(categoryId);
    else next.delete(categoryId);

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

    setToast({
      albionName,
      roleName: role.name,
      granted,
    });
    start(() => router.refresh());
  }

  return (
    <div title={disabled ? disabledReason : undefined}>
      <p className="mb-1.5 text-[0.65rem] font-semibold uppercase tracking-[0.2em] text-muted-foreground md:hidden">
        Combat roles
      </p>
      <div ref={boxRef} className="relative flex flex-wrap items-center gap-1.5">
        {allCategories
          .filter((c) => selected.has(c.id))
          .map((c) => (
            <span
              key={c.id}
              style={paletteVars(PALETTES[c.slug] ?? NEUTRAL_PALETTE)}
              className="inline-flex h-7 items-center rounded-md bg-[var(--pl)] px-2 text-[0.7rem] font-semibold uppercase tracking-wider text-[var(--tx)] dark:bg-[var(--dpl)] dark:text-[var(--dtx)]"
            >
              {c.name}
            </span>
          ))}
        {selected.size === 0 ? (
          <span className="text-xs text-muted-foreground">No roles</span>
        ) : null}
        {!disabled ? (
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            className={cn(
              "inline-flex h-7 items-center rounded-md border border-dashed border-border px-2 text-[0.7rem] font-semibold text-muted-foreground transition",
              "hover:border-primary/50 hover:text-foreground",
              open && "border-solid bg-surface-raised text-foreground",
            )}
          >
            + Roles
          </button>
        ) : null}

        {open ? (
          <div className="absolute left-0 top-full z-30 mt-1 w-72 rounded-xl border border-border bg-background p-3 shadow-lg">
            <p className="mb-2 text-[0.65rem] font-semibold uppercase tracking-[0.15em] text-muted-foreground">
              Combat roles · {albionName}
            </p>
            <div className="grid grid-cols-2 gap-x-3 gap-y-1">
              {allCategories.map((c) => {
                const on = selected.has(c.id);
                const pal = PALETTES[c.slug] ?? NEUTRAL_PALETTE;
                return (
                  <button
                    key={c.id}
                    type="button"
                    role="checkbox"
                    aria-checked={on}
                    disabled={pending}
                    onClick={() => toggle(c.id)}
                    style={paletteVars(pal)}
                    className="flex items-center gap-2 rounded-md px-1.5 py-1 text-left text-sm transition hover:bg-surface-raised disabled:opacity-60"
                  >
                    <span
                      className={cn(
                        "flex h-4 w-4 shrink-0 items-center justify-center rounded border text-[0.6rem] font-bold",
                        on
                          ? "border-[var(--nm)] bg-[var(--nm)] text-white dark:border-[var(--dnm)] dark:bg-[var(--dnm)] dark:text-black"
                          : "border-border",
                      )}
                    >
                      {on ? "✓" : ""}
                    </span>
                    <span className="h-2 w-2 shrink-0 rounded-full bg-[var(--nm)] dark:bg-[var(--dnm)]" />
                    <span className="truncate">{c.name}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}
      </div>
      {error ? <span className="mt-1 block text-xs text-destructive">{error}</span> : null}

      {toast ? (
        <SideToast
          eyebrow={toast.granted ? "Role assigned" : "Role removed"}
          onDismiss={dismissToast}
        >
          <p className="text-sm text-foreground">
            {toast.granted ? (
              <>
                You gave{" "}
                <span className="font-semibold">{toast.albionName}</span> the{" "}
                <span className="font-semibold text-primary">{toast.roleName}</span>{" "}
                role.
              </>
            ) : (
              <>
                You removed the{" "}
                <span className="font-semibold text-primary">{toast.roleName}</span>{" "}
                role from{" "}
                <span className="font-semibold">{toast.albionName}</span>.
              </>
            )}
          </p>
        </SideToast>
      ) : null}
    </div>
  );
}

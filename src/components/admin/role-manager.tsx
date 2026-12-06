"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, Loader2, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { EligibilityEditor } from "@/components/admin/eligibility-editor";
import { cn } from "@/lib/utils";

export interface CustomRoleRow {
  id: string;
  name: string;
  hasThread: boolean;
  memberCount: number;
}

/**
 * Admin-only panel on the Users page: create roles to hand out manually,
 * set what each role is eligible to regear, and retire roles.
 * New roles show up in the Users role chips and on the Requests page.
 */
export function RoleManager({ roles }: { roles: CustomRoleRow[] }) {
  const router = useRouter();
  const confirm = useConfirm();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [withThread, setWithThread] = useState(true);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  async function create() {
    if (creating || name.trim().length < 2) return;
    setCreating(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/roles", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name, withThread }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setError(body?.error?.message ?? "Couldn't create the role.");
        return;
      }
      setName("");
      startTransition(() => router.refresh());
    } catch {
      setError("Network error");
    } finally {
      setCreating(false);
    }
  }

  function remove(role: CustomRoleRow) {
    confirm.ask({
      title: `Delete the ${role.name} role?`,
      message: (
        <>
          It will be removed from {role.memberCount}{" "}
          {role.memberCount === 1 ? "member" : "members"} and disappear from the
          role lists. Tickets already filed under it are kept.
        </>
      ),
      confirmLabel: "Delete role",
      tone: "danger",
      onConfirm: async () => {
        const res = await fetch(`/api/admin/roles/${role.id}`, {
          method: "DELETE",
        });
        if (!res.ok) {
          const body = await res.json().catch(() => null);
          const msg = body?.error?.message ?? "Couldn't delete the role.";
          setError(msg);
          throw new Error(msg);
        }
        if (expanded === role.id) setExpanded(null);
        startTransition(() => router.refresh());
      },
    });
  }

  return (
    <div className="surface-panel">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-3 px-6 py-3 text-left"
      >
        <div>
          <div className="text-sm font-medium text-foreground">
            Custom roles
            <span className="ml-2 text-xs text-muted-foreground">
              {roles.length} created
            </span>
          </div>
          <div className="text-xs text-muted-foreground">
            Create your own roles, hand them out on this page or on Requests,
            and choose what they can regear.
          </div>
        </div>
        <ChevronDown
          className={cn(
            "h-4 w-4 text-muted-foreground transition-transform",
            open && "rotate-180",
          )}
        />
      </button>

      {open ? (
        <div className="space-y-4 border-t border-border px-6 py-4">
          <div className="flex flex-wrap items-end gap-3">
            <label className="min-w-[12rem] flex-1">
              <span className="mb-1 block text-[0.65rem] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
                New role name
              </span>
              <input
                value={name}
                maxLength={32}
                onChange={(e) => setName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void create();
                  }
                }}
                placeholder="e.g. Sankai BS"
                disabled={creating}
                className="h-10 w-full rounded-md border border-border bg-surface px-3 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
              />
            </label>
            <label className="flex h-10 items-center gap-2 text-sm text-foreground">
              <input
                type="checkbox"
                checked={withThread}
                onChange={(e) => setWithThread(e.target.checked)}
                disabled={creating}
                className="h-4 w-4 accent-[hsl(var(--primary))]"
              />
              Has its own regear thread
            </label>
            <Button
              onClick={create}
              disabled={creating || name.trim().length < 2}
            >
              {creating ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Plus className="mr-2 h-4 w-4" />
              )}
              Create role
            </Button>
          </div>
          {error ? <p className="text-xs text-destructive">{error}</p> : null}

          {roles.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No custom roles yet.
            </p>
          ) : (
            <ul className="space-y-2">
              {roles.map((r) => {
                const isOpen = expanded === r.id;
                return (
                  <li
                    key={r.id}
                    className="rounded-md border border-border bg-surface/40"
                  >
                    <div className="flex flex-wrap items-center gap-2 px-3 py-2">
                      <span className="font-medium text-foreground">
                        {r.name}
                      </span>
                      <Badge tone={r.hasThread ? "primary" : "muted"}>
                        {r.hasThread ? "Regear thread" : "No thread"}
                      </Badge>
                      <span className="text-xs text-muted-foreground">
                        {r.memberCount}{" "}
                        {r.memberCount === 1 ? "member" : "members"}
                      </span>
                      <div className="ml-auto flex items-center gap-2">
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => setExpanded(isOpen ? null : r.id)}
                          aria-expanded={isOpen}
                        >
                          Regear eligibility
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => remove(r)}
                          aria-label={`Delete ${r.name}`}
                          title={`Delete ${r.name}`}
                        >
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                      </div>
                    </div>
                    {isOpen ? (
                      <div className="border-t border-border p-3">
                        <EligibilityEditor
                          scope={{ categoryId: r.id }}
                          subject={`members with ${r.name}`}
                        />
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      ) : null}

      {confirm.dialog}
    </div>
  );
}

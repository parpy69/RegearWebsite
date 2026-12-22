"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, ChevronRight, PackageCheck, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import type { DeliveryPlayer } from "@/lib/delivery-list";

/** Faint row tint per tier. Light: pastel. Dark: deep tint of the same hue. */
function tierRowTint(tier: number): string {
  switch (tier) {
    case 7:
      return "bg-sky-100/60 dark:bg-[#162230]";
    case 8:
      return "bg-emerald-100/60 dark:bg-[#17261f]";
    case 9:
      return "bg-amber-100/70 dark:bg-[#2a2415]";
    case 10:
      return "bg-orange-100/70 dark:bg-[#2c1e17]";
    case 11:
      return "bg-violet-100/70 dark:bg-[#221a33]";
    default:
      return "bg-surface/60";
  }
}

/** Tier tag. Light matches the request cards; dark uses solid bright tags. */
function tierTag(tier: number): string {
  switch (tier) {
    case 7:
      return "bg-sky-500/20 text-sky-800 ring-1 ring-inset ring-sky-600/45 dark:bg-[#6bb3e8] dark:text-[#04192b] dark:ring-0";
    case 8:
      return "bg-emerald-500/20 text-emerald-800 ring-1 ring-inset ring-emerald-600/45 dark:bg-[#5fbf8f] dark:text-[#062014] dark:ring-0";
    case 9:
      return "bg-amber-500/25 text-amber-900 ring-1 ring-inset ring-amber-600/50 dark:bg-[#e5a93a] dark:text-[#2b1c02] dark:ring-0";
    case 10:
      return "bg-orange-500/25 text-orange-900 ring-1 ring-inset ring-orange-600/50 dark:bg-[#e8833a] dark:text-[#2a1204] dark:ring-0";
    case 11:
      return "bg-violet-500/25 text-violet-900 ring-1 ring-inset ring-violet-600/50 dark:bg-[#a78bfa] dark:text-[#1a0b3d] dark:ring-0";
    default:
      return "bg-primary/20 text-primary ring-1 ring-inset ring-primary/45";
  }
}

interface Props {
  categorySlug: string;
  fromIso: string;
  toIso: string;
  players: DeliveryPlayer[];
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div className="min-w-[5.5rem] rounded-md border border-border/60 bg-surface/50 px-3 py-2 text-center">
      <div className="text-[0.6rem] uppercase tracking-widest text-muted-foreground">
        {label}
      </div>
      <div className={cn("mt-0.5 font-mono text-lg tabular-nums text-foreground", tone)}>
        {value}
      </div>
    </div>
  );
}

/** Per-player delivery worksheet: what to drop in each chest, tick to deliver. */
export function DeliveryList({ categorySlug, fromIso, toIso, players }: Props) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmAll, setConfirmAll] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const todo = players.filter((p) => !p.done);
  const todoRequests = todo.reduce((n, p) => n + p.toDeliver, 0);
  const totalPieces = todo.reduce((n, p) => n + p.pieces, 0);
  const totalRequests = players.reduce((n, p) => n + p.toDeliver + p.deliveredCount, 0);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? players.filter((p) => p.name.toLowerCase().includes(q)) : players;
  }, [players, query]);

  async function send(userId: string | null, delivered: boolean) {
    setError(null);
    setBusy(userId ?? "all");
    try {
      const res = await fetch("/api/officer/delivery", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          categorySlug,
          from: fromIso,
          to: toIso,
          ...(userId ? { userId } : {}),
          delivered,
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        setError(body?.error?.message ?? "Couldn't update. Try again.");
        return;
      }
      setConfirmAll(false);
      startTransition(() => router.refresh());
    } finally {
      setBusy(null);
    }
  }

  if (players.length === 0) {
    return (
      <p className="rounded-md border border-dashed border-border/60 bg-surface/40 px-3 py-6 text-center text-sm text-muted-foreground">
        No approved regears in this range.
      </p>
    );
  }

  return (
    <div className="surface-panel space-y-4 border border-border/70 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <Stat label="Players to deliver" value={`${todo.length}`} />
        <Stat label="Requests" value={`${totalRequests}`} />
        <Stat label="Pieces to drop" value={`${totalPieces}`} tone="text-primary" />
        <Stat
          label="Delivered"
          value={`${players.length - todo.length} / ${players.length}`}
          tone="text-emerald-800 dark:text-emerald-400"
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Find player…"
            className="h-9 w-56 rounded-md border border-border/70 bg-surface/50 pl-8 pr-3 text-sm outline-none focus:border-primary/60"
          />
        </div>
        {todo.length > 0 ? (
          <button
            type="button"
            onClick={() => setConfirmAll(true)}
            disabled={busy !== null}
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-emerald-300/80 bg-emerald-100/70 px-3 text-xs font-semibold uppercase tracking-wider text-emerald-900 transition-colors hover:bg-emerald-100 disabled:opacity-40 dark:bg-emerald-400/15 dark:text-emerald-200"
          >
            <PackageCheck className="h-4 w-4" />
            Mark all delivered ({todo.length})
          </button>
        ) : null}
      </div>

      {confirmAll ? (
        <div className="rounded-md border border-amber-300/80 bg-amber-100/60 p-3 text-sm text-amber-950 dark:bg-amber-400/10 dark:text-amber-100">
          <p className="font-medium">
            Mark {todoRequests} regear{todoRequests === 1 ? "" : "s"} for {todo.length}{" "}
            player{todo.length === 1 ? "" : "s"} as Delivered?
          </p>
          <p className="mt-1 text-xs">
            Their request boxes show Delivered, and the Discord bot messages each
            player once per request. Pending requests aren’t included.
          </p>
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              onClick={() => void send(null, true)}
              disabled={busy !== null}
              className="h-8 rounded-md border border-emerald-300/80 bg-emerald-100 px-3 text-xs font-semibold uppercase tracking-wider text-emerald-900 disabled:opacity-40"
            >
              {busy === "all" ? "Updating…" : "Yes, mark delivered"}
            </button>
            <button
              type="button"
              onClick={() => setConfirmAll(false)}
              className="h-8 rounded-md border border-border bg-surface px-3 text-xs"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : null}

      {error ? <p className="text-xs text-destructive">{error}</p> : null}

      <ul className="divide-y divide-border/50">
        {shown.map((p) => {
          const isOpen = open.has(p.userId);
          return (
            <li key={p.userId} className={cn("py-1", p.done && "opacity-60")}>
              <div className="grid grid-cols-[2rem_minmax(0,1fr)_auto_3.5rem_3.5rem] items-center gap-2 py-1.5 text-sm">
                <label className="flex cursor-pointer items-center justify-center">
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-primary"
                    checked={p.done}
                    disabled={busy !== null}
                    onChange={(e) => void send(p.userId, e.target.checked)}
                    aria-label={`Delivered to ${p.name}`}
                  />
                </label>
                <button
                  type="button"
                  onClick={() =>
                    setOpen((cur) => {
                      const next = new Set(cur);
                      if (next.has(p.userId)) next.delete(p.userId);
                      else next.add(p.userId);
                      return next;
                    })
                  }
                  aria-expanded={isOpen}
                  className="flex min-w-0 items-center gap-1 text-left hover:text-primary"
                >
                  <ChevronRight
                    className={cn(
                      "h-3 w-3 shrink-0 text-muted-foreground transition-transform",
                      isOpen && "rotate-90",
                    )}
                  />
                  <span className="truncate text-foreground">{p.name}</span>
                  {p.done ? <Check className="h-3.5 w-3.5 text-emerald-700" /> : null}
                  {!p.done && p.deliveredCount > 0 ? (
                    <span className="shrink-0 text-[0.65rem] text-muted-foreground">
                      {p.deliveredCount} already delivered
                    </span>
                  ) : null}
                </button>
                <span className="rounded bg-amber-100 px-1.5 py-0.5 font-mono text-xs text-amber-900 dark:bg-amber-400/20 dark:text-amber-200">
                  {p.chest ?? "no chest"}
                </span>
                <span className="text-center font-mono text-xs text-muted-foreground">
                  {p.toDeliver + p.deliveredCount} req
                </span>
                <span className="text-center font-mono text-sm tabular-nums text-foreground">
                  {p.pieces}
                </span>
              </div>
              {isOpen ? (
                <div className="mb-2 ml-8 w-fit min-w-[15rem] max-w-full rounded-md border border-amber-300/60 bg-amber-100/30 px-3 py-1.5 dark:bg-amber-400/5">
                  <p className="mb-1 flex items-center gap-2 font-medium text-foreground">
                    <span className="text-sm font-bold">Chest -</span>
                    <span className="rounded-md bg-rose-200 px-2 py-0.5 font-mono text-sm font-bold tracking-wide text-rose-950 ring-1 ring-inset ring-rose-400/70 dark:bg-[#3d1b27] dark:text-rose-300 dark:ring-rose-400">
                      {p.chest ?? "none set"}
                    </span>
                    {p.done ? (
                      <span className="text-[0.65rem] font-normal text-muted-foreground">
                        delivered
                      </span>
                    ) : null}
                  </p>
                  <ul className="space-y-0.5 text-[0.8rem] leading-5">
                    {p.items.map((i) => (
                      <li
                        key={`${i.name}#${i.tier}`}
                        className={cn(
                          "flex items-center gap-2.5 rounded px-1.5 py-0.5",
                          tierRowTint(i.tier),
                        )}
                      >
                        <span
                          className={cn(
                            "w-8 rounded px-1 text-center text-[0.65rem] font-semibold leading-4",
                            tierTag(i.tier),
                          )}
                        >
                          T{i.tier}
                        </span>
                        <span className="flex-1 whitespace-nowrap pr-3 text-foreground">{i.name}</span>
                        <span className="font-mono text-xs tabular-nums text-muted-foreground">
                          ×{i.quantity}
                        </span>
                      </li>
                    ))}
                  </ul>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1 border-t border-amber-300/50 pt-1.5 text-[0.65rem] text-muted-foreground">
                    <span>From requests:</span>
                    {p.requests.map((r) => (
                      <a
                        key={r.submissionId}
                        href={r.href}
                        className="rounded border border-border bg-surface/70 px-1.5 py-px underline-offset-2 hover:border-primary hover:text-primary"
                      >
                        {r.dateIso.slice(5)}
                        {r.delivered ? " ✓" : ""}
                      </a>
                    ))}
                  </div>
                </div>
              ) : null}
            </li>
          );
        })}
        {shown.length === 0 ? (
          <li className="py-4 text-center text-sm text-muted-foreground">
            No player matches “{query}”.
          </li>
        ) : null}
      </ul>
    </div>
  );
}

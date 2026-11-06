"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Check, ChevronLeft, Package } from "lucide-react";
import { useVisibilityInterval } from "@/lib/use-visibility-interval";
import { cn } from "@/lib/utils";
import {
  TALLY_DROP_BOARD_REFRESH,
  type TallyDropNoticeCard,
} from "@/lib/tally-drop";

const POLL_MS = 20_000;
const STORAGE_KEY = "tally-drop-board-open";

function timeAgo(iso: string): string {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 45) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

/**
 * Fixed left rail for OFFICER+. Shows tally ranges admins marked ready
 * to move into member chests.
 */
export function TallyDropBoard() {
  const [open, setOpen] = useState(false);
  const [notices, setNotices] = useState<TallyDropNoticeCard[]>([]);
  const [clearingId, setClearingId] = useState<string | null>(null);

  useEffect(() => {
    try {
      if (localStorage.getItem(STORAGE_KEY) === "1" && window.innerWidth >= 768) {
        setOpen(true);
      }
    } catch {
      /* ignore */
    }
  }, []);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/officer/tally/notice", {
        cache: "no-store",
        credentials: "same-origin",
      });
      if (!res.ok) return;
      const body = (await res.json()) as { notices?: TallyDropNoticeCard[] };
      setNotices(body.notices ?? []);
    } catch {
      /* ignore blips */
    }
  }, []);

  useEffect(() => {
    void load();
    const onRefresh = () => void load();
    window.addEventListener(TALLY_DROP_BOARD_REFRESH, onRefresh);
    return () => window.removeEventListener(TALLY_DROP_BOARD_REFRESH, onRefresh);
  }, [load]);

  useVisibilityInterval(() => void load(), POLL_MS);

  function toggle(next: boolean) {
    setOpen(next);
    try {
      localStorage.setItem(STORAGE_KEY, next ? "1" : "0");
    } catch {
      /* ignore */
    }
  }

  async function clearNotice(id: string) {
    setClearingId(id);
    const res = await fetch("/api/officer/tally/notice", {
      method: "DELETE",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id }),
    });
    setClearingId(null);
    if (res.ok) setNotices((prev) => prev.filter((n) => n.id !== id));
  }

  return (
    <>
      {open ? (
        <button
          type="button"
          aria-label="Close drop board"
          className="fixed inset-0 z-20 bg-black/40 md:hidden"
          onClick={() => toggle(false)}
        />
      ) : null}

      <aside
        className={cn(
          "fixed bottom-0 left-0 top-[4.25rem] z-20 flex",
          "pointer-events-none",
        )}
      >
        <div
          className={cn(
            "pointer-events-auto flex h-full flex-col border-r border-border/70 bg-background/95 shadow-lg backdrop-blur transition-[width] duration-200",
            open ? "w-[17.5rem]" : "w-0 overflow-hidden border-r-0",
          )}
        >
          <header className="flex items-center justify-between gap-2 border-b border-border/60 px-3 py-2.5">
            <div className="min-w-0">
              <p className="text-[0.6rem] font-semibold uppercase tracking-[0.2em] text-primary">
                Drop board
              </p>
              <p className="truncate text-[0.7rem] text-muted-foreground">
                Ready for officer pickup
              </p>
            </div>
            <button
              type="button"
              onClick={() => toggle(false)}
              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-surface-raised/70 hover:text-foreground"
              aria-label="Collapse drop board"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
          </header>

          <div className="min-h-0 flex-1 overflow-y-auto p-2.5">
            {notices.length === 0 ? (
              <p className="px-1.5 py-6 text-center text-xs text-muted-foreground">
                Nothing posted yet. Admins send a range from Tally after ticking Dropped.
              </p>
            ) : (
              <ul className="space-y-2">
                {notices.map((n) => (
                  <li
                    key={n.id}
                    className="rounded-md border border-border/70 bg-surface/50 p-2.5"
                  >
                    <Link
                      href={n.href}
                      className="block rounded-sm transition-colors hover:bg-surface-raised/40"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-display text-sm font-semibold text-foreground">
                          {n.categoryName}
                        </p>
                        <span className="shrink-0 font-mono text-[0.65rem] tabular-nums text-muted-foreground">
                          {n.itemCount} item{n.itemCount === 1 ? "" : "s"}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs leading-snug text-primary">
                        {n.rangeLabel} has been dropped
                      </p>
                      <p className="mt-1 text-[0.65rem] text-muted-foreground">
                        {n.postedByName} · {timeAgo(n.postedAt)}
                      </p>
                    </Link>
                    <button
                      type="button"
                      onClick={() => void clearNotice(n.id)}
                      disabled={clearingId === n.id}
                      className="mt-2 inline-flex h-7 items-center gap-1 rounded-md border border-border px-2 text-[0.65rem] font-medium text-muted-foreground hover:border-primary/40 hover:text-foreground disabled:opacity-50"
                    >
                      <Check className="h-3 w-3" />
                      Done
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {!open ? (
          <button
            type="button"
            onClick={() => toggle(true)}
            className="pointer-events-auto m-2 inline-flex h-11 items-center gap-2 self-start rounded-md border border-primary/50 bg-background/95 px-2.5 text-xs font-semibold text-primary shadow-md backdrop-blur hover:bg-primary/10"
            aria-label="Open drop board"
          >
            <Package className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Drops</span>
            {notices.length > 0 ? (
              <span className="inline-flex min-w-[1.15rem] items-center justify-center rounded-full bg-primary px-1.5 py-0.5 text-[0.65rem] font-bold leading-none text-primary-foreground">
                {notices.length}
              </span>
            ) : null}
          </button>
        ) : null}
      </aside>
    </>
  );
}

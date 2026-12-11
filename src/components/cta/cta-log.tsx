"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowRight, LogIn, LogOut, ScrollText, UserMinus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useVisibilityInterval } from "@/lib/use-visibility-interval";
import { cn } from "@/lib/utils";
import type { CtaLogAction, CtaLogEntry } from "@/lib/cta-comp";

const POLL_MS = 15000;
/** Leaving this close to the start (or after it) gets flagged. */
const LAST_MINUTE_MS = 60 * 60 * 1000;

/** Leaving the sign-up list and rejoining within this window is noise. */
const QUICK_REJOIN_MS = 2 * 60 * 1000;

/**
 * Drops "left the sign-up list" + "signed up" pairs from the same player a few
 * moments apart (a Leave tap followed by signing straight back up), so only
 * real activity shows: joins, moves, removals and genuine leaves. Leaving a
 * party spot is always kept.
 */
function hideQuickRejoins(entries: CtaLogEntry[]): CtaLogEntry[] {
  const hidden = new Set<string>();
  const joins = entries
    .filter((e) => e.action === "JOIN")
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  for (const leave of entries) {
    if (leave.action !== "LEAVE" || leave.fromSpot) continue;
    const t = Date.parse(leave.createdAt);
    const rejoin = joins.find(
      (j) =>
        j.userId === leave.userId &&
        !hidden.has(j.id) &&
        Date.parse(j.createdAt) > t &&
        Date.parse(j.createdAt) - t <= QUICK_REJOIN_MS,
    );
    if (rejoin) {
      hidden.add(leave.id);
      hidden.add(rejoin.id);
    }
  }
  return entries.filter((e) => !hidden.has(e.id));
}

const ACTION: Record<
  CtaLogAction,
  { icon: typeof LogIn; verb: string; tone: string }
> = {
  JOIN: { icon: LogIn, verb: "signed up", tone: "text-success" },
  LEAVE: { icon: LogOut, verb: "left", tone: "text-destructive" },
  REMOVED: { icon: UserMinus, verb: "was removed", tone: "text-amber-400" },
  MOVED: { icon: ArrowRight, verb: "moved", tone: "text-muted-foreground" },
};

type Filter = "leaves" | "all";

const seenKey = (eventId: string) => `cta-log-seen:${eventId}`;

function fmtDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

function fmtTime(iso: string): string {
  return new Date(iso).toLocaleTimeString(undefined, {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function fmtVsStart(iso: string, startTime: string | null): string | null {
  if (!startTime) return null;
  const diff = new Date(iso).getTime() - new Date(startTime).getTime();
  const mins = Math.round(Math.abs(diff) / 60000);
  const span =
    mins < 60
      ? `${mins}m`
      : mins < 48 * 60
        ? `${Math.floor(mins / 60)}h ${mins % 60}m`
        : `${Math.round(mins / 1440)}d`;
  return diff < 0 ? `${span} before start` : `${span} after start`;
}

function isLastMinute(iso: string, startTime: string | null): boolean {
  if (!startTime) return false;
  return (
    new Date(startTime).getTime() - new Date(iso).getTime() < LAST_MINUTE_MS
  );
}

/** Admin-only sign-up history: who joined, left, got removed or moved. */
export function CtaLogButton({
  eventId,
  startTime,
}: {
  eventId: string;
  startTime: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<Filter>("leaves");
  const [entries, setEntries] = useState<CtaLogEntry[] | null>(null);
  const [seenAt, setSeenAt] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setSeenAt(localStorage.getItem(seenKey(eventId)));
  }, [eventId]);

  const pull = useCallback(async () => {
    try {
      const res = await fetch(`/api/cta/${eventId}/log`, { cache: "no-store" });
      if (!res.ok) return;
      const body = (await res.json()) as { entries?: CtaLogEntry[] };
      if (body.entries) setEntries(hideQuickRejoins(body.entries));
    } catch {
      /* ignore blips */
    }
  }, [eventId]);

  useEffect(() => void pull(), [pull]);
  useVisibilityInterval(() => void pull(), POLL_MS);

  const markSeen = useCallback(() => {
    const now = new Date().toISOString();
    localStorage.setItem(seenKey(eventId), now);
    setSeenAt(now);
  }, [eventId]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  useEffect(() => {
    if (open && entries) markSeen();
  }, [open, entries, markSeen]);

  const leaves = (entries ?? []).filter(
    (e) => e.action === "LEAVE" || e.action === "REMOVED",
  );
  const unseen = open
    ? 0
    : leaves.filter((e) => !seenAt || e.createdAt > seenAt).length;
  const shown = filter === "leaves" ? leaves : (entries ?? []);

  return (
    <div ref={ref} className="relative">
      <Button
        size="sm"
        variant="secondary"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
      >
        <ScrollText className="h-3.5 w-3.5" />
        Log
        {unseen > 0 ? (
          <span className="ml-0.5 rounded-full bg-destructive px-1.5 text-[0.65rem] font-bold leading-4 text-white">
            {unseen} left
          </span>
        ) : null}
      </Button>

      {open ? (
        <div
          role="dialog"
          className="absolute right-0 top-full z-40 mt-1.5 flex max-h-[70vh] w-[min(28rem,calc(100vw-2rem))] flex-col rounded-md border border-border bg-surface-raised shadow-xl"
        >
          <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Sign-up log · admins only
            </span>
            <div className="flex rounded-md border border-border p-0.5 text-xs">
              {(["leaves", "all"] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setFilter(f)}
                  className={cn(
                    "rounded px-2 py-0.5 transition-colors",
                    filter === f
                      ? "bg-primary/15 font-semibold text-primary"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {f === "leaves" ? `Leaves (${leaves.length})` : "All"}
                </button>
              ))}
            </div>
          </div>

          <ol className="min-h-0 flex-1 divide-y divide-border/40 overflow-y-auto">
            {entries === null ? (
              <li className="px-3 py-6 text-center text-xs text-muted-foreground">
                Loading…
              </li>
            ) : shown.length === 0 ? (
              <li className="px-3 py-6 text-center text-xs text-muted-foreground">
                {filter === "leaves"
                  ? "Nobody has left yet."
                  : "No activity yet."}
              </li>
            ) : (
              shown.map((e) => (
                <LogRow key={e.id} entry={e} startTime={startTime} />
              ))
            )}
          </ol>
        </div>
      ) : null}
    </div>
  );
}

function LogRow({
  entry: e,
  startTime,
}: {
  entry: CtaLogEntry;
  startTime: string | null;
}) {
  const { icon: Icon, verb, tone } = ACTION[e.action];
  const late = e.action === "LEAVE" && isLastMinute(e.createdAt, startTime);
  const vsStart = fmtVsStart(e.createdAt, startTime);
  const where =
    e.action === "MOVED"
      ? `${e.fromSpot ?? "sign-up list"} → ${e.toSpot ?? "sign-up list"}`
      : e.action === "JOIN"
        ? null
        : `from ${e.fromSpot ?? "the sign-up list"}`;

  return (
    <li
      className={cn(
        "flex gap-2 px-3 py-2 text-xs",
        late && "bg-destructive/10",
      )}
    >
      <Icon className={cn("mt-0.5 h-3.5 w-3.5 shrink-0", tone)} />
      <div className="min-w-0 flex-1">
        <div className="text-foreground">
          <span className="font-semibold">{e.name}</span>{" "}
          <span
            className={cn(e.action !== "MOVED" && tone, late && "font-bold")}
          >
            {verb}
          </span>
          {e.actorName ? (
            <span className="text-muted-foreground"> by {e.actorName}</span>
          ) : null}
        </div>
        {where ? (
          <div className="truncate text-muted-foreground" title={where}>
            {where}
          </div>
        ) : null}
      </div>
      <div className="shrink-0 text-right tabular-nums">
        <div className="text-[0.65rem] text-muted-foreground">
          {fmtDate(e.createdAt)}
        </div>
        <div className="text-foreground">{fmtTime(e.createdAt)}</div>
        {vsStart ? (
          <div
            className={cn(
              "text-[0.65rem]",
              late ? "font-bold text-destructive" : "text-muted-foreground",
            )}
          >
            {vsStart}
          </div>
        ) : null}
      </div>
    </li>
  );
}

"use client";

import { useEffect, useState } from "react";
import { Timer } from "lucide-react";

import { CTA_LIVE_MS as LIVE_MS, resolveCtaStart } from "@/lib/cta-comp";
import { cn } from "@/lib/utils";

const SOON_MS = 30 * 60_000;

function pad(n: number) {
  return String(n).padStart(2, "0");
}

function formatLeft(ms: number) {
  const s = Math.floor(ms / 1000);
  const d = Math.floor(s / 86_400);
  const h = Math.floor((s % 86_400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d > 0) return `${d}d ${h}h ${pad(m)}m`;
  if (h > 0) return `${h}h ${pad(m)}m ${pad(s % 60)}s`;
  return `${m}m ${pad(s % 60)}s`;
}

/** Under the time input: what the countdown will actually aim at. */
export function CtaStartPreview({ text }: { text: string }) {
  if (!text.trim()) return null;
  const start = resolveCtaStart(text, new Date());
  return (
    <p className="text-xs text-muted-foreground">
      {start ? (
        <>
          Countdown to{" "}
          <span className="font-medium text-foreground">
            {start.toLocaleString("en-GB", {
              weekday: "short",
              day: "numeric",
              month: "short",
              hour: "2-digit",
              minute: "2-digit",
              timeZone: "UTC",
            })}{" "}
            UTC
          </span>
        </>
      ) : (
        "No time found, so no countdown (e.g. “14:00 UTC”)."
      )}
    </p>
  );
}

export function CtaCountdown({
  startTime,
  endedAt,
  className,
}: {
  startTime: string | null;
  endedAt: string | null;
  className?: string;
}) {
  // null until mounted: server time ≠ client time would break hydration.
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    if (!startTime || endedAt) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [startTime, endedAt]);

  if (endedAt) {
    const ended = new Date(endedAt);
    return (
      <span
        className={cn(
          "inline-flex items-center gap-1.5 rounded-md border border-border bg-muted/40 px-2 py-0.5 text-sm font-bold text-muted-foreground",
          className,
        )}
        title={`Ended ${ended.toISOString().slice(0, 16).replace("T", " ")} UTC`}
      >
        <Timer className="h-4 w-4 shrink-0" />
        Ended
      </span>
    );
  }
  if (!startTime || now === null) return null;
  const start = new Date(startTime);
  const left = start.getTime() - now;
  const local = start.toLocaleString(undefined, {
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
  });

  const [label, tone] =
    left > 0
      ? [
          `Starts in ${formatLeft(left)}`,
          left <= SOON_MS
            ? "border-amber-400/40 bg-amber-400/10 text-amber-300"
            : "border-primary/30 bg-primary/10 text-primary",
        ]
      : -left < LIVE_MS
        ? [
            `Live · started ${formatLeft(-left)} ago`,
            "border-emerald-400/40 bg-emerald-400/10 text-emerald-300",
          ]
        : ["Ended", "border-border bg-muted/40 text-muted-foreground"];

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-sm font-bold tabular-nums",
        tone,
        className,
      )}
      title={`${start.toISOString().slice(0, 16).replace("T", " ")} UTC · ${local} your time`}
    >
      <Timer className="h-4 w-4 shrink-0" />
      {label}
      <span className="font-semibold opacity-90">· {local} your time</span>
    </span>
  );
}

/** Card-sized countdown: big number, colour warms up as the start gets closer. */
function shortLeft(ms: number) {
  const m = Math.max(0, Math.floor(ms / 60_000));
  const d = Math.floor(m / 1440);
  const h = Math.floor((m % 1440) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${pad(m % 60)}m`;
  if (m > 0) return `${m}m`;
  return "<1m";
}

/** Stages: >6h calm, <6h amber, <1h orange, <15m red, live green, ended grey. */
function blockTone(left: number, live: boolean, ended: boolean) {
  if (ended) return "bg-muted/50 text-muted-foreground";
  if (live) return "bg-emerald-400/20 text-emerald-800 dark:text-emerald-300";
  if (left <= 15 * 60_000) return "bg-red-400/25 text-red-800 dark:text-red-300";
  if (left <= 60 * 60_000) return "bg-orange-400/25 text-orange-800 dark:text-orange-300";
  if (left <= 6 * 60 * 60_000) return "bg-amber-400/20 text-amber-800 dark:text-amber-300";
  return "bg-primary/10 text-primary";
}

export function CtaCountdownBlock({
  startTime,
  endedAt,
  className,
}: {
  startTime: string | null;
  endedAt: string | null;
  className?: string;
}) {
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    if (!startTime || endedAt) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(t);
  }, [startTime, endedAt]);

  const base =
    "flex w-[5.5rem] shrink-0 flex-col items-center justify-center px-2 py-2 text-center tabular-nums";

  if (endedAt) {
    return (
      <div className={cn(base, blockTone(0, false, true), className)}>
        <span className="text-sm font-semibold">Ended</span>
      </div>
    );
  }
  if (!startTime) {
    return (
      <div className={cn(base, blockTone(0, false, true), className)}>
        <span className="text-xs">No start time</span>
      </div>
    );
  }
  if (now === null) {
    return <div className={cn(base, "bg-muted/30", className)} aria-hidden />;
  }

  const start = new Date(startTime);
  const left = start.getTime() - now;
  const live = left <= 0 && -left < LIVE_MS;
  const over = left <= 0 && !live;
  const local = start.toLocaleString(undefined, {
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
  });

  return (
    <div
      className={cn(base, blockTone(left, live, over), className)}
      title={`${start.toISOString().slice(0, 16).replace("T", " ")} UTC · ${local} your time`}
    >
      {over ? (
        <span className="text-sm font-semibold">Ended</span>
      ) : live ? (
        <>
          <span className="text-sm font-semibold">Live</span>
          <span className="text-[0.65rem]">{shortLeft(-left)} ago</span>
        </>
      ) : (
        <>
          <span className="text-lg font-semibold leading-tight">
            {shortLeft(left)}
          </span>
          <span className="text-[0.65rem]">to start</span>
        </>
      )}
    </div>
  );
}

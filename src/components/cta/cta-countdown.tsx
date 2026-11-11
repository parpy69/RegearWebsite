"use client";

import { useEffect, useState } from "react";
import { Timer } from "lucide-react";

import { resolveCtaStart } from "@/lib/cta-comp";
import { cn } from "@/lib/utils";

/** How long after start a CTA still reads as "Live". */
const LIVE_MS = 2 * 60 * 60_000;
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

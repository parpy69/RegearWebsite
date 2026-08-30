"use client";

import { useEffect, useState } from "react";
import { ArrowRight, X } from "lucide-react";
import { formatDateLong, parseDateOnly } from "@/lib/date";
import {
  consumeTicketMovedNotice,
  type TicketMovedNotice,
} from "@/lib/ticket-moved-notice";
import { cn } from "@/lib/utils";

function labelDay(iso: string): string {
  const d = parseDateOnly(iso);
  return d ? formatDateLong(d) : iso;
}

/**
 * Left-side banner after an officer moves a submission to another CTA day.
 * Reads once from sessionStorage (set by SubmissionForm on save).
 */
export function TicketMovedToast() {
  const [notice, setNotice] = useState<TicketMovedNotice | null>(null);

  useEffect(() => {
    const next = consumeTicketMovedNotice();
    if (next) setNotice(next);
  }, []);

  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(null), 12_000);
    return () => window.clearTimeout(t);
  }, [notice]);

  if (!notice) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        "fixed bottom-6 left-4 z-50 w-[min(22rem,calc(100vw-2rem))]",
        "animate-fade-in rounded-lg border border-primary/50 bg-background/95 p-4 shadow-glow backdrop-blur",
      )}
    >
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1 space-y-1.5">
          <p className="text-[0.65rem] font-semibold uppercase tracking-[0.2em] text-primary">
            Ticket moved
          </p>
          <p className="text-sm font-semibold text-foreground">
            {notice.submitterName}
            <span className="font-normal text-muted-foreground">
              {" "}
              · {notice.categoryName}
            </span>
          </p>
          <p className="flex flex-wrap items-center gap-1.5 text-sm text-foreground">
            <span className="rounded-md border border-border bg-surface/80 px-2 py-0.5 font-medium">
              {labelDay(notice.fromIso)}
            </span>
            <ArrowRight className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden />
            <span className="rounded-md border border-primary/40 bg-primary/10 px-2 py-0.5 font-medium text-primary">
              {labelDay(notice.toIso)}
            </span>
          </p>
          <p className="text-xs text-muted-foreground">
            Submission left this thread and is now on the destination day.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setNotice(null)}
          className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-surface-raised hover:text-foreground"
          aria-label="Dismiss"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

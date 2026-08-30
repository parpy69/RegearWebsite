"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowRight } from "lucide-react";
import { formatDateLong, parseDateOnly } from "@/lib/date";
import {
  consumeTicketMovedNotice,
  type TicketMovedNotice,
} from "@/lib/ticket-moved-notice";
import { SideToast } from "@/components/ui/side-toast";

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
  const dismiss = useCallback(() => setNotice(null), []);

  useEffect(() => {
    const next = consumeTicketMovedNotice();
    if (next) setNotice(next);
  }, []);

  if (!notice) return null;

  return (
    <SideToast eyebrow="Ticket moved" onDismiss={dismiss}>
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
    </SideToast>
  );
}

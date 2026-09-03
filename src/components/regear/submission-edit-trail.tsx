"use client";

import { History } from "lucide-react";
import {
  formatEditEntry,
  parseEditEntries,
} from "@/lib/submission-edit-log";

interface Props {
  logs: Array<{
    id: string;
    actorId?: string | null;
    actorNameSnap: string;
    entries: unknown;
    createdAt: Date | string;
  }>;
  submitterId?: string;
}

export function SubmissionEditTrail({ logs, submitterId }: Props) {
  if (logs.length === 0) return null;

  return (
    <div className="mt-3 space-y-2 rounded-md border border-border/60 bg-surface/30 px-3 py-2">
      <div className="flex items-center gap-1.5 text-[0.65rem] font-semibold uppercase tracking-widest text-muted-foreground">
        <History className="h-3 w-3" aria-hidden />
        Edit trail
      </div>
      <ol className="space-y-2">
        {logs.map((log) => {
          const entries = parseEditEntries(log.entries);
          if (entries.length === 0) return null;
          const when = new Date(log.createdAt).toLocaleString(undefined, {
            hour: "2-digit",
            minute: "2-digit",
            month: "short",
            day: "numeric",
          });
          return (
            <li key={log.id} className="space-y-0.5">
              <p className="text-xs text-muted-foreground">
                <span className="font-medium text-foreground/90">{log.actorNameSnap}</span>
                {submitterId && log.actorId === submitterId ? (
                  <span className="text-muted-foreground/80"> (submitter)</span>
                ) : null}
                {" · "}
                {when}
              </p>
              <ul className="space-y-0.5 pl-3 text-xs text-foreground/85">
                {entries.map((e, i) => (
                  <li key={`${log.id}-${i}`} className="list-disc">
                    {formatEditEntry(e)}
                  </li>
                ))}
              </ul>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

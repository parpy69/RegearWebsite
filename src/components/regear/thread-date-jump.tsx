"use client";

import { useRouter } from "next/navigation";
import { CalendarDays } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Officer/admin jump-to-day control on a regear thread (below Prev/Next).
 * Caps at guild "today" — same rule as Next Day.
 */
export function ThreadDateJump({
  categorySlug,
  dateIso,
  maxDateIso,
}: {
  categorySlug: string;
  dateIso: string;
  maxDateIso: string;
}) {
  const router = useRouter();

  return (
    <label
      className={cn(
        "inline-flex items-center gap-2 rounded-md border border-border bg-surface/60 px-2.5 py-1.5",
        "text-xs text-muted-foreground",
      )}
    >
      <CalendarDays className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden />
      <span className="sr-only">Jump to day</span>
      <input
        type="date"
        value={dateIso}
        max={maxDateIso}
        onChange={(e) => {
          const next = e.target.value;
          if (!/^\d{4}-\d{2}-\d{2}$/.test(next)) return;
          if (next > maxDateIso) return;
          if (next === dateIso) return;
          router.push(`/regear/${categorySlug}/${next}`);
        }}
        className={cn(
          "min-w-[9.5rem] border-0 bg-transparent p-0 font-mono text-xs font-semibold text-foreground",
          "focus-visible:outline-none focus-visible:ring-0",
          "[color-scheme:light] dark:[color-scheme:dark]",
        )}
        aria-label="Jump to day"
      />
    </label>
  );
}

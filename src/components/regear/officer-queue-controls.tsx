"use client";

import { useTransition } from "react";
import { useRouter, usePathname } from "next/navigation";
import { ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import type { CategorySeed } from "@/lib/category-seeds";

interface Props {
  categories: readonly CategorySeed[];
  categorySlug: string;
  dateIso: string; // YYYY-MM-DD
  todayIso: string;
}

/**
 * URL-driven date + category picker for the officer queue.
 *
 * State lives in the query string so page refreshes, back/forward, and
 * shared links all restore the same view — no client-side session state
 * needed. Navigation uses `router.replace` to avoid piling history entries
 * every time the officer flips through days.
 */
export function OfficerQueueControls({
  categories,
  categorySlug,
  dateIso,
  todayIso,
}: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();

  function go(next: { category?: string; date?: string }) {
    const url = new URL(window.location.href);
    url.pathname = pathname;
    url.searchParams.set("category", next.category ?? categorySlug);
    url.searchParams.set("date", next.date ?? dateIso);
    startTransition(() => router.replace(url.pathname + url.search));
  }

  function shiftDay(deltaDays: number) {
    // Parse as UTC to avoid the local-timezone off-by-one when it's late
    // and the browser is west of the guild TZ.
    const d = new Date(dateIso + "T00:00:00Z");
    d.setUTCDate(d.getUTCDate() + deltaDays);
    const iso = d.toISOString().slice(0, 10);
    go({ date: iso });
  }

  const isToday = dateIso === todayIso;
  const isFutureLike = dateIso > todayIso;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex items-center overflow-hidden rounded-md border border-border bg-surface/60">
          <button
            type="button"
            onClick={() => shiftDay(-1)}
            disabled={pending}
            aria-label="Previous day"
            className="inline-flex h-9 w-9 items-center justify-center text-muted-foreground transition-colors hover:bg-surface-raised/70 hover:text-foreground disabled:opacity-50"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <input
            type="date"
            value={dateIso}
            max={todayIso}
            onChange={(e) => {
              if (e.target.value) go({ date: e.target.value });
            }}
            disabled={pending}
            className="h-9 bg-transparent px-2 font-mono text-sm text-foreground focus:outline-none disabled:opacity-50"
          />
          <button
            type="button"
            onClick={() => shiftDay(1)}
            disabled={pending || isToday || isFutureLike}
            aria-label="Next day"
            className="inline-flex h-9 w-9 items-center justify-center text-muted-foreground transition-colors hover:bg-surface-raised/70 hover:text-foreground disabled:opacity-30"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
        <button
          type="button"
          onClick={() => go({ date: todayIso })}
          disabled={pending || isToday}
          className={cn(
            "inline-flex h-9 items-center rounded-md border px-3 text-xs font-medium uppercase tracking-widest transition-colors",
            isToday
              ? "cursor-default border-primary/40 bg-primary/10 text-primary"
              : "border-border bg-surface/60 text-muted-foreground hover:bg-surface-raised/70 hover:text-foreground",
          )}
        >
          Today
        </button>
        {pending ? (
          <Loader2 className="ml-1 h-4 w-4 animate-spin text-muted-foreground" />
        ) : null}
      </div>

      <div className="flex flex-wrap gap-1.5">
        {categories.map((c) => {
          const active = c.slug === categorySlug;
          return (
            <button
              key={c.slug}
              type="button"
              onClick={() => go({ category: c.slug })}
              disabled={pending}
              className={cn(
                "inline-flex h-9 items-center rounded-md border px-3 text-xs font-semibold uppercase tracking-widest transition-colors",
                active
                  ? "border-primary bg-primary text-primary-foreground shadow-glow"
                  : "border-border bg-surface/60 text-muted-foreground hover:bg-surface-raised/70 hover:text-foreground",
              )}
            >
              {c.name}
            </button>
          );
        })}
      </div>
    </div>
  );
}

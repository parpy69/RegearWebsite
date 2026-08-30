"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Search, User } from "lucide-react";
import { cn } from "@/lib/utils";

type Hit = {
  id: string;
  albionName: string;
  role: string;
  status: string;
};

/**
 * Global header IGN search (OFFICER+). Picks a member → /dashboard/member/[id].
 */
export function GlobalUserSearch({
  className,
  onNavigate,
}: {
  className?: string;
  onNavigate?: () => void;
}) {
  const router = useRouter();
  const inputId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [hits, setHits] = useState<Hit[]>([]);
  const [active, setActive] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const close = useCallback(() => {
    setOpen(false);
    setActive(0);
  }, []);

  useEffect(() => {
    function onDoc(e: MouseEvent) {
      if (!rootRef.current?.contains(e.target as Node)) close();
    }
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [close]);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 1) {
      setHits([]);
      setLoading(false);
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;
    const t = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/officer/users/search?q=${encodeURIComponent(q)}&limit=8`,
          { signal: ac.signal, credentials: "same-origin" },
        );
        if (!res.ok) {
          setHits([]);
          setError("Search failed");
          return;
        }
        const data = (await res.json()) as { users?: Hit[] };
        setHits(data.users ?? []);
        setOpen(true);
        setActive(0);
      } catch (err) {
        if ((err as { name?: string })?.name === "AbortError") return;
        setHits([]);
        setError("Search failed");
      } finally {
        setLoading(false);
      }
    }, 180);

    return () => {
      clearTimeout(t);
      ac.abort();
    };
  }, [query]);

  function go(hit: Hit) {
    close();
    setQuery("");
    setHits([]);
    onNavigate?.();
    router.push(`/dashboard/member/${hit.id}`);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Escape") {
      close();
      inputRef.current?.blur();
      return;
    }
    if (!open || hits.length === 0) {
      if (e.key === "Enter") e.preventDefault();
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => Math.min(hits.length - 1, i + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(0, i - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const hit = hits[active];
      if (hit) go(hit);
    }
  }

  const showPanel = open && (loading || hits.length > 0 || error || query.trim());

  return (
    <div ref={rootRef} className={cn("relative", className)}>
      <label htmlFor={inputId} className="sr-only">
        Search member dashboard by IGN
      </label>
      <div className="relative">
        <Search
          className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
          aria-hidden
        />
        <input
          ref={inputRef}
          id={inputId}
          type="search"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onFocus={() => {
            if (query.trim()) setOpen(true);
          }}
          onKeyDown={onKeyDown}
          placeholder="Find member…"
          autoComplete="off"
          spellCheck={false}
          className={cn(
            "h-9 w-[9.5rem] rounded-md border border-border bg-surface/70 pl-8 pr-8 text-xs text-foreground xl:w-[12.5rem]",
            "placeholder:text-muted-foreground",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50",
          )}
        />
        {loading ? (
          <Loader2
            className="absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 animate-spin text-muted-foreground"
            aria-hidden
          />
        ) : null}
      </div>

      {showPanel ? (
        <ul
          role="listbox"
          className="absolute right-0 z-50 mt-1 max-h-72 w-[min(18rem,calc(100vw-2rem))] overflow-auto rounded-md border border-border bg-background/95 py-1 shadow-lg backdrop-blur"
        >
          {error ? (
            <li className="px-3 py-2 text-xs text-warning">{error}</li>
          ) : null}
          {!loading && !error && hits.length === 0 && query.trim() ? (
            <li className="px-3 py-2 text-xs text-muted-foreground">
              No members match
            </li>
          ) : null}
          {hits.map((hit, i) => (
            <li key={hit.id} role="option" aria-selected={i === active}>
              <button
                type="button"
                onMouseEnter={() => setActive(i)}
                onClick={() => go(hit)}
                className={cn(
                  "flex w-full items-center gap-2 px-3 py-2 text-left text-sm transition-colors",
                  i === active
                    ? "bg-primary/15 text-foreground"
                    : "text-foreground hover:bg-surface-raised/70",
                )}
              >
                <User className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden />
                <span className="min-w-0 flex-1 truncate font-mono font-medium">
                  {hit.albionName}
                </span>
                <span className="shrink-0 text-[0.6rem] uppercase tracking-wider text-muted-foreground">
                  {hit.status === "ACTIVE" ? hit.role : hit.status}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Search } from "lucide-react";
import { cn } from "@/lib/utils";

export type UsersIgnSearchEntry = {
  id: string;
  albionName: string;
};

const HIGHLIGHT_ATTR = "data-user-highlight";
const HIGHLIGHT_MS = 3500;

function clearHighlights() {
  document
    .querySelectorAll(`[${HIGHLIGHT_ATTR}]`)
    .forEach((el) => el.removeAttribute(HIGHLIGHT_ATTR));
}

/** Prefer exact → starts-with → contains; ties go to shorter then A–Z. */
export function pickUserByIgnQuery(
  query: string,
  users: readonly UsersIgnSearchEntry[],
): UsersIgnSearchEntry | null {
  const q = query.trim().toLowerCase();
  if (!q) return null;

  const rank = (name: string) => {
    const n = name.toLowerCase();
    if (n === q) return 0;
    if (n.startsWith(q)) return 1;
    if (n.includes(q)) return 2;
    return 9;
  };

  const hits = users
    .map((u) => ({ u, r: rank(u.albionName) }))
    .filter((x) => x.r < 9)
    .sort(
      (a, b) =>
        a.r - b.r ||
        a.u.albionName.length - b.u.albionName.length ||
        a.u.albionName.localeCompare(b.u.albionName),
    );

  return hits[0]?.u ?? null;
}

/**
 * Jump-to-IGN search for the users roster. Scrolls the matching row into view
 * and flashes a highlight on the name — does not change display language or
 * filter state.
 */
export function UsersIgnSearch({
  users,
  filtered,
}: {
  users: readonly UsersIgnSearchEntry[];
  /** True when a status filter is active (affects empty-state copy). */
  filtered?: boolean;
}) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [shown, setShown] = useState<number | null>(null);
  const clearTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (clearTimer.current) clearTimeout(clearTimer.current);
      clearHighlights();
    };
  }, []);

  // Live filter: hide every row whose name doesn't contain what is typed.
  useEffect(() => {
    const q = query.trim().toLowerCase();
    let count = 0;
    for (const u of users) {
      const el = document.getElementById(`user-row-${u.id}`);
      if (!el) continue;
      const match = !q || u.albionName.toLowerCase().includes(q);
      el.style.display = match ? "" : "none";
      if (match) count += 1;
    }
    setShown(q ? count : null);
  }, [query, users]);

  useEffect(() => {
    return () => {
      for (const u of users) {
        const el = document.getElementById(`user-row-${u.id}`);
        if (el) el.style.display = "";
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function go() {
    setMessage(null);
    const hit = pickUserByIgnQuery(query, users);
    if (!hit) {
      setMessage(
        filtered
          ? "No match in this filter — try All statuses"
          : "No user with that name",
      );
      return;
    }

    const row = document.getElementById(`user-row-${hit.id}`);
    if (!row) {
      setMessage("Found them, but couldn’t scroll there");
      return;
    }

    clearHighlights();
    if (clearTimer.current) clearTimeout(clearTimer.current);

    row.setAttribute(HIGHLIGHT_ATTR, "");
    row.scrollIntoView({ behavior: "smooth", block: "center" });
    clearTimer.current = setTimeout(() => {
      row.removeAttribute(HIGHLIGHT_ATTR);
      clearTimer.current = null;
    }, HIGHLIGHT_MS);

    inputRef.current?.blur();
  }

  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        go();
      }}
    >
      <label htmlFor={inputId} className="sr-only">
        Search Albion IGN
      </label>
      <input
        ref={inputRef}
        id={inputId}
        type="search"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          if (message) setMessage(null);
        }}
        placeholder="Find IGN…"
        autoComplete="off"
        spellCheck={false}
        className={cn(
          "h-8 w-[10.5rem] rounded-md border border-border bg-surface/70 px-2.5 text-xs text-foreground",
          "placeholder:text-muted-foreground",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50",
        )}
      />
      <button
        type="submit"
        className={cn(
          "inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-surface/70 px-2.5",
          "text-[0.65rem] font-semibold uppercase tracking-wider text-foreground",
          "transition-colors hover:border-primary/50 hover:text-primary",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50",
        )}
      >
        <Search className="h-3.5 w-3.5" aria-hidden />
        Search
      </button>
      {message ? (
        <span className="text-[0.7rem] text-warning" role="status">
          {message}
        </span>
      ) : shown !== null ? (
        <span
          className={cn(
            "text-[0.7rem]",
            shown === 0 ? "text-warning" : "text-muted-foreground",
          )}
          role="status"
        >
          {shown === 0
            ? filtered
              ? "No match in this filter — try All statuses"
              : "No user with that name"
            : `${shown} match${shown === 1 ? "" : "es"}`}
        </span>
      ) : null}
    </form>
  );
}

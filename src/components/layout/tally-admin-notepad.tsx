"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { ChevronRight, NotebookPen } from "lucide-react";
import { cn } from "@/lib/utils";

const STORAGE_KEY = "tally-admin-notes-open";
const SAVE_MS = 600;
const MAX_TALLY_NOTES_LENGTH = 8000;

function isNotepadRoute(pathname: string): boolean {
  return (
    pathname.startsWith("/officer/tally") ||
    pathname === "/officer" ||
    pathname.startsWith("/regear")
  );
}

/**
 * Fixed right rail on Tally, the officer queue, and Regears. Officer+.
 * Personal — stored on the caller's user row; nobody else can read it.
 */
export function TallyAdminNotepad({ initialBody }: { initialBody: string }) {
  const pathname = usePathname();
  const visible = isNotepadRoute(pathname);

  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(initialBody);
  const [saved, setSaved] = useState(initialBody);
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const timer = useRef<number | null>(null);
  const draftRef = useRef(draft);
  const savedRef = useRef(saved);
  draftRef.current = draft;
  savedRef.current = saved;

  useEffect(() => {
    try {
      if (localStorage.getItem(STORAGE_KEY) !== "0" && window.innerWidth >= 768) {
        setOpen(true);
      }
    } catch {
      /* ignore */
    }
  }, []);

  const persist = useCallback(async (body: string) => {
    setStatus("saving");
    try {
      const res = await fetch("/api/admin/tally-notes", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ body }),
      });
      if (!res.ok) {
        setStatus("error");
        return;
      }
      setSaved(body);
      setStatus("saved");
    } catch {
      setStatus("error");
    }
  }, []);

  useEffect(() => {
    if (!visible) return;
    if (draft === saved) return;
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void persist(draft), SAVE_MS);
    return () => {
      if (timer.current) window.clearTimeout(timer.current);
    };
  }, [draft, saved, visible, persist]);

  useEffect(() => {
    return () => {
      if (draftRef.current !== savedRef.current) {
        void persist(draftRef.current);
      }
    };
  }, [pathname, persist]);

  function toggle(next: boolean) {
    setOpen(next);
    try {
      localStorage.setItem(STORAGE_KEY, next ? "1" : "0");
    } catch {
      /* ignore */
    }
  }

  if (!visible) return null;

  const dirty = draft !== saved;
  const remaining = MAX_TALLY_NOTES_LENGTH - draft.length;

  return (
    <>
      {open ? (
        <button
          type="button"
          aria-label="Close notes"
          className="fixed inset-0 z-20 bg-black/40 md:hidden"
          onClick={() => toggle(false)}
        />
      ) : null}

      <aside
        className={cn(
          "fixed bottom-16 right-0 top-[4.25rem] z-20 flex justify-end",
          "pointer-events-none",
        )}
      >
        <div
          className={cn(
            "pointer-events-auto flex h-full flex-col border-l border-border/70 bg-background/95 shadow-lg backdrop-blur transition-[width] duration-200",
            open ? "w-[18rem]" : "w-0 overflow-hidden border-l-0",
          )}
        >
          <header className="flex items-center justify-between gap-2 border-b border-border/60 px-3 py-2.5">
            <button
              type="button"
              onClick={() => toggle(false)}
              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-surface-raised/70 hover:text-foreground"
              aria-label="Collapse notes"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
            <div className="min-w-0 text-right">
              <p className="text-[0.6rem] font-semibold uppercase tracking-[0.2em] text-primary">
                Notebox
              </p>
              <p className="truncate text-[0.7rem] text-muted-foreground">
                Private — only you
              </p>
            </div>
          </header>

          <div className="flex min-h-0 flex-1 flex-col p-2.5">
            <textarea
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value.slice(0, MAX_TALLY_NOTES_LENGTH));
                setStatus("idle");
              }}
              placeholder="Scratch pad for drops, who still needs a chest, leftovers — only you can see this…"
              className="min-h-0 flex-1 resize-none rounded-md border border-border bg-background px-2.5 py-2 text-xs leading-relaxed text-foreground placeholder:text-muted-foreground/50 focus:border-primary focus:outline-none"
            />
            <div className="mt-1.5 flex items-center justify-between gap-2 text-[0.65rem] text-muted-foreground">
              <span>
                {status === "saving"
                  ? "Saving…"
                  : status === "error"
                    ? "Couldn't save"
                    : status === "saved" && !dirty
                      ? "Saved"
                      : dirty
                        ? "Unsaved"
                        : "\u00a0"}
              </span>
              <span className={cn(remaining < 200 && "text-primary")}>
                {remaining.toLocaleString()}
              </span>
            </div>
          </div>
        </div>

        {!open ? (
          <button
            type="button"
            onClick={() => toggle(true)}
            className="pointer-events-auto m-2 inline-flex h-11 items-center gap-2 self-start rounded-md border border-primary/50 bg-background/95 px-2.5 text-xs font-semibold text-primary shadow-md backdrop-blur hover:bg-primary/10"
            aria-label="Open notes"
          >
            <NotebookPen className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Notes</span>
          </button>
        ) : null}
      </aside>
    </>
  );
}

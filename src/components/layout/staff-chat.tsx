"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { MessageSquare, Send, X } from "lucide-react";
import { cn } from "@/lib/utils";
import type { StaffChatMessageDto } from "@/lib/staff-chat-types";

const POLL_OPEN_MS = 2000;
const POLL_CLOSED_MS = 12_000;
const STORAGE_OPEN = "staff-chat-open";
const STORAGE_SEEN = "staff-chat-seen";

function timeLabel(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function StaffChat({
  selfId,
  selfName,
}: {
  selfId: string;
  selfName: string;
}) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<StaffChatMessageDto[]>([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [unread, setUnread] = useState(0);
  const scroller = useRef<HTMLDivElement | null>(null);
  const seenId = useRef<string | null>(null);
  const stick = useRef(true);

  useEffect(() => {
    try {
      if (localStorage.getItem(STORAGE_OPEN) === "1") setOpen(true);
      seenId.current = localStorage.getItem(STORAGE_SEEN);
    } catch {
      /* ignore */
    }
  }, []);

  const markSeen = useCallback((list: StaffChatMessageDto[]) => {
    const last = list[list.length - 1]?.id ?? null;
    seenId.current = last;
    try {
      if (last) localStorage.setItem(STORAGE_SEEN, last);
    } catch {
      /* ignore */
    }
    setUnread(0);
  }, []);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/staff-chat", {
        cache: "no-store",
        credentials: "same-origin",
      });
      if (!res.ok) return;
      const body = (await res.json()) as { messages?: StaffChatMessageDto[] };
      const list = body.messages ?? [];
      setMessages(list);
      if (open) {
        markSeen(list);
      } else {
        const seen = seenId.current;
        if (!seen) {
          setUnread(list.length);
        } else {
          const idx = list.findIndex((m) => m.id === seen);
          setUnread(idx < 0 ? list.length : list.length - idx - 1);
        }
      }
    } catch {
      /* ignore blips */
    }
  }, [open, markSeen]);

  useEffect(() => {
    void load();
    const id = window.setInterval(
      () => void load(),
      open ? POLL_OPEN_MS : POLL_CLOSED_MS,
    );
    return () => window.clearInterval(id);
  }, [load, open]);

  useEffect(() => {
    if (!open || !stick.current) return;
    const el = scroller.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, open]);

  function toggle(next: boolean) {
    setOpen(next);
    try {
      localStorage.setItem(STORAGE_OPEN, next ? "1" : "0");
    } catch {
      /* ignore */
    }
    if (next) markSeen(messages);
  }

  async function send() {
    const body = draft.trim();
    if (!body || sending) return;
    setSending(true);
    setDraft("");
    const res = await fetch("/api/staff-chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({ body }),
    });
    setSending(false);
    if (!res.ok) {
      setDraft(body);
      return;
    }
    const json = (await res.json()) as { message?: StaffChatMessageDto };
    if (json.message) {
      setMessages((prev) =>
        prev.some((m) => m.id === json.message!.id)
          ? prev
          : [...prev, json.message!],
      );
      markSeen([...(messages.filter((m) => m.id !== json.message!.id)), json.message]);
    }
    stick.current = true;
  }

  return (
    <div className="fixed bottom-4 right-4 z-40 flex flex-col items-end gap-2">
      {open ? (
        <section className="flex h-[min(28rem,70dvh)] w-[min(22rem,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-md border border-border/70 bg-background/95 shadow-xl backdrop-blur">
          <header className="flex items-center justify-between gap-2 border-b border-border/60 px-3 py-2">
            <div className="min-w-0">
              <p className="text-[0.6rem] font-semibold uppercase tracking-[0.2em] text-primary">
                Staff chat
              </p>
              <p className="truncate text-[0.7rem] text-muted-foreground">
                Officers & admins · {selfName}
              </p>
            </div>
            <button
              type="button"
              onClick={() => toggle(false)}
              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-surface-raised/70 hover:text-foreground"
              aria-label="Close staff chat"
            >
              <X className="h-4 w-4" />
            </button>
          </header>

          <div
            ref={scroller}
            className="min-h-0 flex-1 space-y-2 overflow-y-auto px-2.5 py-2"
            onScroll={(e) => {
              const el = e.currentTarget;
              stick.current =
                el.scrollHeight - el.scrollTop - el.clientHeight < 48;
            }}
          >
            {messages.length === 0 ? (
              <p className="px-1 py-8 text-center text-xs text-muted-foreground">
                No messages yet. Ping the other officers here.
              </p>
            ) : (
              messages.map((m) => {
                const mine = m.authorId === selfId;
                return (
                  <div
                    key={m.id}
                    className={cn("flex flex-col", mine ? "items-end" : "items-start")}
                  >
                    <p className="mb-0.5 px-0.5 text-[0.6rem] uppercase tracking-wider text-muted-foreground">
                      {mine ? "You" : m.authorName}
                      <span className="ml-1.5 font-mono normal-case tracking-normal opacity-70">
                        {timeLabel(m.createdAt)}
                      </span>
                    </p>
                    <p
                      className={cn(
                        "max-w-[85%] whitespace-pre-wrap break-words rounded-md px-2.5 py-1.5 text-sm leading-snug",
                        mine
                          ? "bg-primary/15 text-foreground"
                          : "border border-border/60 bg-surface/60 text-foreground",
                      )}
                    >
                      {m.body}
                    </p>
                  </div>
                );
              })
            )}
          </div>

          <form
            className="flex items-end gap-1.5 border-t border-border/60 p-2"
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
          >
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void send();
                }
              }}
              placeholder="Message officers…"
              rows={1}
              maxLength={400}
              className="max-h-24 min-h-9 flex-1 resize-none rounded-md border border-border/60 bg-surface/40 px-2.5 py-1.5 text-sm text-foreground outline-none placeholder:text-muted-foreground/50 focus:border-primary/50"
            />
            <button
              type="submit"
              disabled={sending || !draft.trim()}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-primary/40 bg-primary/15 text-primary hover:bg-primary/25 disabled:opacity-40"
              aria-label="Send"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
        </section>
      ) : null}

      <button
        type="button"
        onClick={() => toggle(!open)}
        className="inline-flex h-11 items-center gap-2 rounded-md border border-primary/50 bg-background/95 px-3 text-xs font-semibold uppercase tracking-wider text-primary shadow-md backdrop-blur hover:bg-primary/10"
        aria-label={open ? "Hide staff chat" : "Open staff chat"}
      >
        <MessageSquare className="h-4 w-4" />
        <span className="hidden sm:inline">Staff</span>
        {!open && unread > 0 ? (
          <span className="inline-flex min-w-[1.15rem] items-center justify-center rounded-full bg-primary px-1.5 py-0.5 text-[0.65rem] font-bold leading-none text-primary-foreground">
            {unread > 9 ? "9+" : unread}
          </span>
        ) : null}
      </button>
    </div>
  );
}

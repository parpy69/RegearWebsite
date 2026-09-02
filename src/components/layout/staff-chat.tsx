"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MessageSquare, Send, X } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  mentionHighlightTokens,
  messagePingsYou,
  splitMentionBody,
  STAFF_MENTION_OPTIONS,
  type StaffChatMessageDto,
  type StaffPerson,
} from "@/lib/staff-chat-types";

const POLL_OPEN_MS = 2000;
const POLL_CLOSED_MS = 4000;
const STORAGE_OPEN = "staff-chat-open";
const STORAGE_SEEN = "staff-chat-seen";

function timeLabel(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function activeMention(text: string, caret: number): { start: number; query: string } | null {
  const left = text.slice(0, caret);
  const at = left.lastIndexOf("@");
  if (at < 0) return null;
  const before = at === 0 ? " " : left[at - 1];
  if (before && !/\s/.test(before)) return null;
  const query = left.slice(at + 1);
  if (/\s/.test(query)) return null;
  return { start: at, query };
}

function MessageBody({
  body,
  pinged,
  tokens,
}: {
  body: string;
  pinged: boolean;
  tokens: string[];
}) {
  const parts = splitMentionBody(body, tokens);
  return (
    <>
      {parts.map((part, i) =>
        part.mention ? (
          <span
            key={i}
            className={cn(
              "rounded-sm px-1 py-0.5 font-semibold",
              pinged
                ? "bg-red-500/25 text-red-300"
                : "bg-primary/20 text-primary",
            )}
          >
            {part.text}
          </span>
        ) : (
          <span key={i}>{part.text}</span>
        ),
      )}
    </>
  );
}

export function StaffChat({
  selfId,
  selfName,
  selfRole,
}: {
  selfId: string;
  selfName: string;
  selfRole: string;
}) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<StaffChatMessageDto[]>([]);
  const [staff, setStaff] = useState<StaffPerson[]>([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [unread, setUnread] = useState(0);
  const [pings, setPings] = useState(0);
  const [picker, setPicker] = useState(0);
  const [caret, setCaret] = useState(0);
  const scroller = useRef<HTMLDivElement | null>(null);
  const input = useRef<HTMLTextAreaElement | null>(null);
  const seenId = useRef<string | null>(null);
  const stick = useRef(true);

  const mention = activeMention(draft, caret);
  const highlightTokens = useMemo(() => mentionHighlightTokens(staff), [staff]);
  const mentionOpts = useMemo(() => {
    if (!mention) return [];
    const q = mention.query.toLowerCase();
    const roles = STAFF_MENTION_OPTIONS.filter(
      (o) =>
        o.token.toLowerCase().startsWith(q) ||
        o.label.toLowerCase().startsWith(q) ||
        o.key.toLowerCase().startsWith(q),
    ).map((o) => ({
      id: `role:${o.key}`,
      token: o.token,
      hint: o.hint,
    }));
    const people = staff
      .filter((s) => s.name.toLowerCase().includes(q))
      .slice(0, 8)
      .map((s) => ({
        id: `user:${s.id}`,
        token: s.name,
        hint: s.role.toLowerCase(),
      }));
    return [...roles, ...people];
  }, [mention, staff]);

  useEffect(() => {
    try {
      if (localStorage.getItem(STORAGE_OPEN) === "1") setOpen(true);
      seenId.current = localStorage.getItem(STORAGE_SEEN);
    } catch {
      /* ignore */
    }
  }, []);

  const pingCount = useCallback(
    (list: StaffChatMessageDto[], sinceId: string | null) => {
      const start = sinceId ? list.findIndex((m) => m.id === sinceId) + 1 : 0;
      const slice = start <= 0 && sinceId ? list : list.slice(Math.max(0, start));
      return slice.filter((m) => messagePingsYou(m, selfId, selfRole)).length;
    },
    [selfId, selfRole],
  );

  const markSeen = useCallback((list: StaffChatMessageDto[]) => {
    const last = list[list.length - 1]?.id ?? null;
    seenId.current = last;
    try {
      if (last) localStorage.setItem(STORAGE_SEEN, last);
    } catch {
      /* ignore */
    }
    setUnread(0);
    setPings(0);
  }, []);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/staff-chat", {
        cache: "no-store",
        credentials: "same-origin",
      });
      if (!res.ok) return;
      const body = (await res.json()) as {
        messages?: StaffChatMessageDto[];
        staff?: StaffPerson[];
      };
      const list = body.messages ?? [];
      setStaff(body.staff ?? []);
      setMessages(list);
      if (open) {
        markSeen(list);
      } else {
        const seen = seenId.current;
        if (!seen) {
          setUnread(list.length);
          setPings(pingCount(list, null));
        } else {
          const idx = list.findIndex((m) => m.id === seen);
          setUnread(idx < 0 ? list.length : list.length - idx - 1);
          setPings(pingCount(list, seen));
        }
      }
    } catch {
      /* ignore blips */
    }
  }, [open, markSeen, pingCount]);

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

  useEffect(() => {
    setPicker(0);
  }, [mention?.query]);

  function toggle(next: boolean) {
    setOpen(next);
    try {
      localStorage.setItem(STORAGE_OPEN, next ? "1" : "0");
    } catch {
      /* ignore */
    }
    if (next) markSeen(messages);
  }

  function insertMention(token: string) {
    if (!mention) return;
    const next = `${draft.slice(0, mention.start)}@${token} ${draft.slice(caret)}`;
    setDraft(next);
    const pos = mention.start + token.length + 2;
    setCaret(pos);
    requestAnimationFrame(() => {
      const el = input.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(pos, pos);
    });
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
      markSeen([
        ...messages.filter((m) => m.id !== json.message!.id),
        json.message,
      ]);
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
                No messages yet. Type @ to ping a person or role.
              </p>
            ) : (
              messages.map((m) => {
                const mine = m.authorId === selfId;
                const pinged = messagePingsYou(m, selfId, selfRole);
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
                      {pinged ? (
                        <span className="ml-1.5 font-semibold normal-case tracking-normal text-red-400">
                          pinged you
                        </span>
                      ) : null}
                    </p>
                    <p
                      className={cn(
                        "max-w-[85%] whitespace-pre-wrap break-words rounded-md px-2.5 py-1.5 text-sm leading-snug",
                        pinged
                          ? "border border-red-500/50 bg-red-500/15 text-foreground"
                          : mine
                            ? "bg-primary/15 text-foreground"
                            : "border border-border/60 bg-surface/60 text-foreground",
                      )}
                    >
                      <MessageBody
                        body={m.body}
                        pinged={pinged}
                        tokens={highlightTokens}
                      />
                    </p>
                  </div>
                );
              })
            )}
          </div>

          <form
            className="relative flex items-end gap-1.5 border-t border-border/60 p-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (mention && mentionOpts[picker]) {
                insertMention(mentionOpts[picker].token);
                return;
              }
              void send();
            }}
          >
            {mention && mentionOpts.length > 0 ? (
              <ul className="absolute bottom-full left-2 right-12 z-10 mb-1 max-h-48 overflow-y-auto rounded-md border border-border/70 bg-surface-raised shadow-lg">
                {mentionOpts.map((o, i) => (
                  <li key={o.id}>
                    <button
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        insertMention(o.token);
                      }}
                      className={cn(
                        "flex w-full items-center justify-between px-2.5 py-1.5 text-left text-sm",
                        i === picker
                          ? "bg-primary/15 text-foreground"
                          : "text-muted-foreground hover:bg-surface/80 hover:text-foreground",
                      )}
                    >
                      <span className="font-semibold text-primary">@{o.token}</span>
                      <span className="text-[0.65rem] uppercase tracking-wider">
                        {o.hint}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
            <textarea
              ref={input}
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value);
                setCaret(e.target.selectionStart);
              }}
              onClick={(e) => setCaret(e.currentTarget.selectionStart)}
              onKeyUp={(e) => setCaret(e.currentTarget.selectionStart)}
              onKeyDown={(e) => {
                if (mention && mentionOpts.length > 0) {
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    setPicker((p) => (p + 1) % mentionOpts.length);
                    return;
                  }
                  if (e.key === "ArrowUp") {
                    e.preventDefault();
                    setPicker(
                      (p) => (p - 1 + mentionOpts.length) % mentionOpts.length,
                    );
                    return;
                  }
                  if (e.key === "Tab" || (e.key === "Enter" && !e.shiftKey)) {
                    e.preventDefault();
                    insertMention(mentionOpts[picker]?.token ?? mentionOpts[0].token);
                    return;
                  }
                  if (e.key === "Escape") {
                    e.preventDefault();
                    setCaret(0);
                    return;
                  }
                }
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void send();
                }
              }}
              placeholder="Message…  @ to ping"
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
        className={cn(
          "inline-flex h-11 items-center gap-2 rounded-md border bg-background/95 px-3 text-xs font-semibold uppercase tracking-wider shadow-md backdrop-blur",
          !open && pings > 0
            ? "border-red-500/70 text-red-400 hover:bg-red-500/10"
            : "border-primary/50 text-primary hover:bg-primary/10",
        )}
        aria-label={open ? "Hide staff chat" : "Open staff chat"}
      >
        <MessageSquare className="h-4 w-4" />
        <span className="hidden sm:inline">Staff</span>
        {!open && pings > 0 ? (
          <span className="inline-flex min-w-[1.15rem] items-center justify-center rounded-full bg-red-500 px-1.5 py-0.5 text-[0.65rem] font-bold leading-none text-white">
            {pings > 9 ? "9+" : pings}
          </span>
        ) : !open && unread > 0 ? (
          <span className="inline-flex min-w-[1.15rem] items-center justify-center rounded-full bg-primary px-1.5 py-0.5 text-[0.65rem] font-bold leading-none text-primary-foreground">
            {unread > 9 ? "9+" : unread}
          </span>
        ) : null}
      </button>
    </div>
  );
}

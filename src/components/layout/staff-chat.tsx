"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ImagePlus,
  MessageSquare,
  Pencil,
  Send,
  Trash2,
  X,
} from "lucide-react";
import { MediaLightbox, useMediaLightbox } from "@/components/regear/media-lightbox";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { blobUploadsEnabled, uploadMediaViaBlob } from "@/lib/client-upload";
import { useVisibilityInterval } from "@/lib/use-visibility-interval";
import { cn } from "@/lib/utils";
import {
  mentionHighlightTokens,
  messagePingsYou,
  splitMentionBody,
  STAFF_CHAT_MAX_LEN,
  STAFF_MENTION_OPTIONS,
  type StaffChatMessageDto,
  type StaffPerson,
} from "@/lib/staff-chat-types";

const POLL_OPEN_MS = 5000;
/** Closed = just the unread pill. */
const POLL_CLOSED_MS = 60_000;
const STORAGE_OPEN = "staff-chat-open";
const STORAGE_SEEN = "staff-chat-seen";
const ACCEPTED = ["image/png", "image/jpeg", "image/webp"] as const;
const MAX_BYTES = 10 * 1024 * 1024;

function timeLabel(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function clipboardImageToFile(raw: File): File {
  const type = (ACCEPTED as readonly string[]).includes(raw.type)
    ? raw.type
    : "image/png";
  const ext =
    type === "image/jpeg" ? "jpg" : type === "image/webp" ? "webp" : "png";
  const name =
    raw.name && raw.name !== "image.png" && raw.name.includes(".")
      ? raw.name
      : `paste-${Date.now()}.${ext}`;
  if (raw.name === name && raw.type === type) return raw;
  return new File([raw], name, { type, lastModified: Date.now() });
}

function looksLikeImage(file: File, mime = file.type): boolean {
  if (mime.startsWith("image/")) return true;
  return !mime && /\.(png|jpe?g|webp)$/i.test(file.name);
}

/** Discord / Win+Shift+S / "Copy image" — files live on `files` and/or `items`. */
function clipboardImages(data: DataTransfer | null): File[] {
  if (!data) return [];
  const out: File[] = [];
  const seen = new Set<string>();
  const push = (raw: File | null, mime = raw?.type ?? "") => {
    if (!raw || raw.size <= 0 || !looksLikeImage(raw, mime)) return;
    const file = clipboardImageToFile(raw);
    const key = `${file.size}:${file.type}:${file.lastModified}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push(file);
  };
  for (const file of Array.from(data.files ?? [])) push(file);
  for (const item of Array.from(data.items ?? [])) {
    if (item.kind !== "file") continue;
    if (item.type && !item.type.startsWith("image/")) continue;
    push(item.getAsFile(), item.type);
  }
  return out;
}

function validateImage(f: File): string | null {
  if (!(ACCEPTED as readonly string[]).includes(f.type)) {
    return "Only PNG, JPEG or WEBP.";
  }
  if (f.size > MAX_BYTES) return "Image too large (max 10 MB).";
  if (f.size <= 0) return "Image is empty.";
  return null;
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
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  const scroller = useRef<HTMLDivElement | null>(null);
  const input = useRef<HTMLTextAreaElement | null>(null);
  const fileInput = useRef<HTMLInputElement | null>(null);
  const editBox = useRef<HTMLDivElement | null>(null);
  const chatRoot = useRef<HTMLDivElement | null>(null);
  const seenId = useRef<string | null>(null);
  const stick = useRef(true);
  const lightbox = useMediaLightbox();
  const confirm = useConfirm();

  const pendingPreview = useMemo(
    () => (pendingFile ? URL.createObjectURL(pendingFile) : null),
    [pendingFile],
  );
  useEffect(() => {
    return () => {
      if (pendingPreview) URL.revokeObjectURL(pendingPreview);
    };
  }, [pendingPreview]);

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
  }, [load]);

  useVisibilityInterval(() => void load(), open ? POLL_OPEN_MS : POLL_CLOSED_MS);

  useEffect(() => {
    if (!open || !stick.current || editingId) return;
    const el = scroller.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, open, editingId]);

  useEffect(() => {
    if (!editingId) return;
    const scrollerEl = scroller.current;
    const box = editBox.current;
    if (!scrollerEl || !box) return;
    const id = requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        const boxRect = box.getBoundingClientRect();
        const scrollerRect = scrollerEl.getBoundingClientRect();
        let delta = 0;
        if (boxRect.bottom > scrollerRect.bottom - 4) {
          delta += boxRect.bottom - scrollerRect.bottom + 8;
        }
        if (boxRect.top < scrollerRect.top + 4) {
          delta -= scrollerRect.top - boxRect.top + 8;
        }
        if (delta) scrollerEl.scrollTop += delta;
        stick.current =
          scrollerEl.scrollHeight - scrollerEl.scrollTop - scrollerEl.clientHeight < 48;
        box.querySelector("textarea")?.focus();
      });
    });
    return () => cancelAnimationFrame(id);
  }, [editingId]);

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

  const attachFile = useCallback((raw: File) => {
    const file = clipboardImageToFile(raw);
    const err = validateImage(file);
    if (err) {
      setError(err);
      return;
    }
    setError(null);
    setPendingFile(file);
  }, []);

  useEffect(() => {
    if (!open) return;
    function onPaste(e: ClipboardEvent) {
      const files = clipboardImages(e.clipboardData);
      if (files.length === 0) return;
      const target = e.target as HTMLElement | null;
      const inside = !!(
        chatRoot.current &&
        target &&
        chatRoot.current.contains(target)
      );
      if (!inside) {
        if (
          target &&
          (target.tagName === "INPUT" ||
            target.tagName === "TEXTAREA" ||
            target.tagName === "SELECT" ||
            target.isContentEditable)
        ) {
          return;
        }
      }
      e.preventDefault();
      attachFile(files[0]);
    }
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [open, attachFile]);

  async function send() {
    const body = draft.trim();
    if ((!body && !pendingFile) || sending) return;
    setSending(true);
    setError(null);
    setDraft("");
    const file = pendingFile;
    setPendingFile(null);
    try {
      let res: Response;
      if (file) {
        if (blobUploadsEnabled()) {
          const imageUrl = await uploadMediaViaBlob(file, "screenshots");
          res = await fetch("/api/staff-chat", {
            method: "POST",
            headers: { "content-type": "application/json" },
            credentials: "same-origin",
            body: JSON.stringify({ body, imageUrl }),
          });
        } else {
          const form = new FormData();
          form.append("body", body);
          form.append("image", file);
          res = await fetch("/api/staff-chat", {
            method: "POST",
            credentials: "same-origin",
            body: form,
          });
        }
      } else {
        res = await fetch("/api/staff-chat", {
          method: "POST",
          headers: { "content-type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify({ body }),
        });
      }
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as
          | { error?: { message?: string } }
          | null;
        setDraft(body);
        setPendingFile(file);
        setError(data?.error?.message ?? "Failed to send.");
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
    } catch (err) {
      setDraft(body);
      setPendingFile(file);
      setError(err instanceof Error ? err.message : "Failed to send.");
    } finally {
      setSending(false);
    }
  }

  function startEdit(m: StaffChatMessageDto) {
    setEditingId(m.id);
    setEditDraft(m.body);
  }

  async function saveEdit(id: string) {
    const body = editDraft.trim();
    const existing = messages.find((m) => m.id === id);
    if (!body && !existing?.imageUrl) {
      setError("Message or picture required.");
      return;
    }
    if (savingEdit) return;
    setSavingEdit(true);
    setError(null);
    const res = await fetch(`/api/staff-chat/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({ body }),
    });
    setSavingEdit(false);
    if (!res.ok) {
      const data = (await res.json().catch(() => null)) as
        | { error?: { message?: string } }
        | null;
      setError(data?.error?.message ?? "Failed to edit.");
      return;
    }
    const json = (await res.json()) as { message?: StaffChatMessageDto };
    if (json.message) {
      setMessages((prev) => prev.map((m) => (m.id === id ? json.message! : m)));
    }
    setEditingId(null);
  }

  function remove(id: string) {
    confirm.ask({
      title: "Delete message?",
      message: "This can't be undone.",
      confirmLabel: "Delete",
      cancelLabel: "Cancel",
      tone: "danger",
      onConfirm: async () => {
        const res = await fetch(`/api/staff-chat/${id}`, {
          method: "DELETE",
          credentials: "same-origin",
        });
        if (!res.ok) {
          setError("Failed to delete.");
          throw new Error("delete failed");
        }
        setMessages((list) => list.filter((m) => m.id !== id));
        if (editingId === id) setEditingId(null);
      },
    });
  }

  const canSend = !sending && (!!draft.trim() || !!pendingFile);

  return (
    <div
      ref={chatRoot}
      className="fixed bottom-4 right-4 z-40 flex flex-col items-end gap-2"
    >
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
            className="min-h-0 flex-1 space-y-2 overflow-y-auto px-2.5 py-2 [overflow-anchor:none]"
            onScroll={(e) => {
              const el = e.currentTarget;
              stick.current =
                el.scrollHeight - el.scrollTop - el.clientHeight < 48;
            }}
          >
            {messages.length === 0 ? (
              <p className="px-1 py-8 text-center text-xs text-muted-foreground">
                No messages yet. Type @ to ping, paste or attach a picture.
              </p>
            ) : (
              messages.map((m) => {
                const mine = m.authorId === selfId;
                const pinged = messagePingsYou(m, selfId, selfRole);
                const editing = editingId === m.id;
                return (
                  <div
                    key={m.id}
                    className={cn("group flex flex-col", mine ? "items-end" : "items-start")}
                  >
                    <p className="mb-0.5 flex max-w-[85%] items-center gap-1 px-0.5 text-[0.6rem] uppercase tracking-wider text-muted-foreground">
                      <span className="min-w-0 truncate">
                        {mine ? "You" : m.authorName}
                        <span className="ml-1.5 font-mono normal-case tracking-normal opacity-70">
                          {timeLabel(m.createdAt)}
                        </span>
                        {m.editedAt ? (
                          <span className="ml-1 font-normal normal-case tracking-normal opacity-60">
                            (edited)
                          </span>
                        ) : null}
                        {pinged ? (
                          <span className="ml-1.5 font-semibold normal-case tracking-normal text-red-400">
                            pinged you
                          </span>
                        ) : null}
                      </span>
                      {mine && !editing ? (
                        <span className="flex shrink-0 gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
                          <button
                            type="button"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => startEdit(m)}
                            className="inline-flex h-5 w-5 items-center justify-center rounded-sm text-muted-foreground hover:text-primary"
                            aria-label="Edit message"
                          >
                            <Pencil className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void remove(m.id)}
                            className="inline-flex h-5 w-5 items-center justify-center rounded-sm text-muted-foreground hover:text-red-400"
                            aria-label="Delete message"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </span>
                      ) : null}
                    </p>
                    {editing ? (
                      <div ref={editBox} className="flex w-[85%] flex-col gap-1">
                        <textarea
                          value={editDraft}
                          onChange={(e) => setEditDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" && !e.shiftKey) {
                              e.preventDefault();
                              void saveEdit(m.id);
                            }
                            if (e.key === "Escape") setEditingId(null);
                          }}
                          rows={2}
                          maxLength={STAFF_CHAT_MAX_LEN}
                          className="resize-none rounded-md border border-primary/50 bg-surface/40 px-2.5 py-1.5 text-sm outline-none"
                        />
                        <div className="flex justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="rounded-md px-2 py-0.5 text-[0.65rem] uppercase tracking-wider text-muted-foreground hover:text-foreground"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={savingEdit}
                            onClick={() => void saveEdit(m.id)}
                            className="rounded-md bg-primary/20 px-2 py-0.5 text-[0.65rem] uppercase tracking-wider text-primary hover:bg-primary/30 disabled:opacity-40"
                          >
                            Save
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div
                        className={cn(
                          "max-w-[85%] overflow-hidden rounded-md",
                          pinged
                            ? "border border-red-500/50 bg-red-500/15 text-foreground"
                            : mine
                              ? "bg-primary/15 text-foreground"
                              : "border border-border/60 bg-surface/60 text-foreground",
                        )}
                      >
                        {m.imageUrl ? (
                          <button
                            type="button"
                            onClick={() =>
                              lightbox.open({
                                url: m.imageUrl!,
                                kind: "image",
                                alt: "Staff chat image",
                              })
                            }
                            className="block w-full"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={m.imageUrl}
                              alt=""
                              className="max-h-48 w-full object-cover"
                            />
                          </button>
                        ) : null}
                        {m.body ? (
                          <p className="whitespace-pre-wrap break-words px-2.5 py-1.5 text-sm leading-snug">
                            <MessageBody
                              body={m.body}
                              pinged={pinged}
                              tokens={highlightTokens}
                            />
                          </p>
                        ) : null}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          <form
            className="relative flex flex-col gap-1.5 border-t border-border/60 p-2"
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
            {pendingPreview ? (
              <div className="relative w-20 overflow-hidden rounded-md border border-border/60">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={pendingPreview} alt="" className="h-16 w-full object-cover" />
                <button
                  type="button"
                  onClick={() => setPendingFile(null)}
                  className="absolute right-0.5 top-0.5 inline-flex h-5 w-5 items-center justify-center rounded-full bg-background/90 text-muted-foreground hover:text-foreground"
                  aria-label="Remove picture"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            ) : null}
            {error ? (
              <p className="px-0.5 text-[0.65rem] text-red-400">{error}</p>
            ) : null}
            <div className="flex items-end gap-1.5">
              <input
                ref={fileInput}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) attachFile(f);
                  e.target.value = "";
                }}
              />
              <button
                type="button"
                onClick={() => fileInput.current?.click()}
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-border/60 text-muted-foreground hover:border-primary/40 hover:text-primary"
                aria-label="Attach picture"
              >
                <ImagePlus className="h-4 w-4" />
              </button>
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
                placeholder="Message…  @ to ping, paste image"
                rows={1}
                maxLength={STAFF_CHAT_MAX_LEN}
                className="max-h-24 min-h-9 flex-1 resize-none rounded-md border border-border/60 bg-surface/40 px-2.5 py-1.5 text-sm text-foreground outline-none placeholder:text-muted-foreground/50 focus:border-primary/50"
              />
              <button
                type="submit"
                disabled={!canSend}
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-primary/40 bg-primary/15 text-primary hover:bg-primary/25 disabled:opacity-40"
                aria-label="Send"
              >
                <Send className="h-4 w-4" />
              </button>
            </div>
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

      <MediaLightbox
        media={lightbox.media}
        onClose={lightbox.close}
        onPrev={lightbox.total > 1 ? lightbox.prev : undefined}
        onNext={lightbox.total > 1 ? lightbox.next : undefined}
        index={lightbox.total > 1 ? lightbox.index : undefined}
        total={lightbox.total > 1 ? lightbox.total : undefined}
      />
      {confirm.dialog}
    </div>
  );
}

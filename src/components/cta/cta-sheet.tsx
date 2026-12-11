"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ClipboardPaste,
  Copy,
  Crown,
  Flag,
  GripVertical,
  Lock,
  LockOpen,
  Move,
  Pencil,
  RotateCcw,
  AlarmClock,
  Clock,
  MessageSquareText,
  ScrollText,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { useVisibilityInterval } from "@/lib/use-visibility-interval";
import { cn } from "@/lib/utils";
import {
  CTA_ROLES,
  CTA_ROLE_LABEL,
  MAX_SLOT_ITEMS,
  SIGNUP_NOTE_MAX,
  SIGNUP_ROLES,
  applySlotOp,
  ctaSpotLabel,
  isWeaponItem,
  parseCtaRole,
  slotIds,
  type CompItem,
  type CompSlot,
  type CtaEventView,
  type CtaRole,
  type CtaSignupView,
  type SlotOp,
} from "@/lib/cta-comp";
import { CtaCompEditor, type CompDraft } from "./cta-comp-editor";
import { CtaCountdown } from "./cta-countdown";
import { CtaLogButton } from "./cta-log";
import { ItemIcon, ItemSearch, ROLE_STYLE } from "./cta-parts";

const DRAG_MIME = "application/x-cta-player";
/**
 * Who's being dragged, kept outside dataTransfer: browser extensions and
 * text-selection drags can drop or replace custom MIME types mid-drag.
 */
let draggingUserId: string | null = null;
/** Breaks out of the 80rem page container so the list + 3 parties fit side by side. */
const BREAKOUT =
  "relative left-1/2 w-[min(115rem,calc(100vw-2rem))] -translate-x-1/2";
const POLL_MS = 5000;

interface Props {
  initial: CtaEventView;
  me: { id: string; albionName: string };
  canArrange: boolean;
  canEdit: boolean;
  canSeeLog: boolean;
}

export function CtaSheet({
  initial,
  me,
  canArrange,
  canEdit,
  canSeeLog,
}: Props) {
  const router = useRouter();
  const confirm = useConfirm();
  const [event, setEvent] = useState(initial);
  const [draft, setDraft] = useState<CompDraft | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Tap-to-move fallback for touch screens (no HTML5 drag there). */
  const [moving, setMoving] = useState<string | null>(null);
  const [copied, setCopied] = useState<CopiedBuild | null>(null);

  useEffect(() => {
    if (!copied) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setCopied(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [copied]);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const pauseRef = useRef(false);
  const draftBaseRef = useRef<string | undefined>(undefined);
  pauseRef.current = busy || draft !== null;

  const bySlot = useMemo(() => {
    const map = new Map<string, CtaSignupView>();
    for (const s of event.signups) if (s.slotId) map.set(s.slotId, s);
    return map;
  }, [event.signups]);

  /** Signed up, not placed yet — staff drag these into spots. */
  const pool = useMemo(
    () =>
      event.signups
        .filter((s) => s.slotId === null)
        .sort(
          (a, b) =>
            ROLE_ORDER.get(a.role)! - ROLE_ORDER.get(b.role)! ||
            a.albionName.localeCompare(b.albionName),
        ),
    [event.signups],
  );

  const mine = event.signups.find((s) => s.userId === me.id) ?? null;
  const totalSlots = useMemo(
    () => slotIds(event.parties).size,
    [event.parties],
  );

  const roleCounts = useMemo(() => {
    const counts = Object.fromEntries(
      CTA_ROLES.map((r) => [r, { filled: 0, total: 0 }]),
    ) as Record<(typeof CTA_ROLES)[number], { filled: number; total: number }>;
    for (const party of event.parties) {
      for (const slot of party.slots) {
        counts[slot.role].total += 1;
        if (bySlot.has(slot.id)) counts[slot.role].filled += 1;
      }
    }
    return counts;
  }, [event.parties, bySlot]);

  const openByRole = useMemo(
    () =>
      Object.fromEntries(
        CTA_ROLES.map((r) => [r, roleCounts[r].total - roleCounts[r].filled]),
      ) as Record<CtaRole, number>,
    [roleCounts],
  );
  const [pickRole, setPickRole] = useState<CtaRole | null>(null);
  const [pickNote, setPickNote] = useState("");
  const [pickLate, setPickLate] = useState(false);
  const lateCount = event.signups.filter((s) => s.late).length;

  const pull = useCallback(async () => {
    if (pauseRef.current) return;
    try {
      const res = await fetch(`/api/cta/${event.id}`, { cache: "no-store" });
      if (!res.ok) return;
      const body = (await res.json()) as { event?: CtaEventView };
      if (body.event && !pauseRef.current) setEvent(body.event);
    } catch {
      /* ignore blips */
    }
  }, [event.id]);

  useVisibilityInterval(() => void pull(), POLL_MS);

  async function call(
    url: string,
    init: { method: string; body?: unknown },
    onConflict?: () => void,
  ): Promise<CtaEventView | null> {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(url, {
        method: init.method,
        headers: init.body ? { "content-type": "application/json" } : undefined,
        body: init.body ? JSON.stringify(init.body) : undefined,
      });
      const body = await res.json().catch(() => ({}));
      if (res.status === 409 && onConflict) {
        onConflict();
        return null;
      }
      if (!res.ok) {
        setError(body?.error?.message ?? "Something went wrong.");
        void pull();
        return null;
      }
      if (body.event) setEvent(body.event as CtaEventView);
      return (body.event as CtaEventView) ?? null;
    } finally {
      setBusy(false);
    }
  }

  const base = `/api/cta/${event.id}`;
  const signUp = (fields: {
    role?: CtaRole | null;
    note?: string;
    late?: boolean;
  }) => call(`${base}/signup`, { method: "POST", body: fields });
  const leave = () => call(`${base}/signup`, { method: "DELETE" });
  /** `toSlotId` null = back to the sign-up list. */
  const move = (userId: string, toSlotId: string | null) => {
    setMoving(null);
    return call(`${base}/arrange`, {
      method: "POST",
      body: { action: "move", userId, toSlotId },
    });
  };
  const remove = (player: CtaSignupView) =>
    confirm.ask({
      title: "Remove from this CTA?",
      message: `${player.albionName} is taken off the sign-up list. They can sign up again.`,
      confirmLabel: "Remove",
      onConfirm: () =>
        call(`${base}/arrange`, {
          method: "POST",
          body: { action: "remove", userId: player.userId },
        }),
    });

  /** Admin quick-edit straight from the sheet — no need to open Edit comp. */
  const slotOp = (slotId: string, op: SlotOp) => {
    setEvent((prev) => ({
      ...prev,
      parties: applySlotOp(prev.parties, slotId, op) ?? prev.parties,
    }));
    void call(`${base}/slots/${slotId}`, { method: "POST", body: op });
  };

  const toggleOpen = () =>
    call(base, { method: "PATCH", body: { signupsOpen: !event.signupsOpen } });

  const toggleEnded = () =>
    event.endedAt
      ? call(base, { method: "PATCH", body: { ended: false } })
      : confirm.ask({
          title: "End this CTA?",
          message:
            "It shows as Ended everywhere and sign-ups close. Members can't join, edit or leave anymore. You can reopen it.",
          confirmLabel: "End CTA",
          onConfirm: () =>
            call(base, { method: "PATCH", body: { ended: true } }),
        });

  async function duplicate() {
    setBusy(true);
    const res = await fetch(`${base}/duplicate`, { method: "POST" });
    const body = await res.json().catch(() => ({}));
    setBusy(false);
    if (res.ok && body.id) router.push(`/cta/${body.id}`);
    else setError(body?.error?.message ?? "Could not duplicate.");
  }

  const deleteEvent = () =>
    confirm.ask({
      title: "Delete this CTA?",
      message: "The comp and every sign-up on it are removed.",
      confirmLabel: "Delete",
      onConfirm: async () => {
        const res = await fetch(base, { method: "DELETE" });
        if (res.ok) {
          router.push("/cta");
          router.refresh();
        } else setError("Could not delete.");
      },
    });

  function startEdit() {
    draftBaseRef.current = event.updatedAt;
    setDraft({
      title: event.title,
      startsAt: event.startsAt,
      notes: event.notes,
      parties: structuredClone(event.parties),
    });
    setMoving(null);
  }

  async function saveEdit() {
    if (!draft) return;
    const kept = slotIds(draft.parties);
    const dropped = event.signups.filter(
      (s) => s.slotId !== null && !kept.has(s.slotId),
    );
    const save = async (force = false) => {
      const next = await call(
        base,
        {
          method: "PATCH",
          body: {
            ...draft,
            title: draft.title.trim() || event.title,
            baseUpdatedAt: force ? undefined : draftBaseRef.current,
          },
        },
        () =>
          confirm.ask({
            title: "Someone else changed this comp",
            message:
              "Another admin saved changes while you were editing. Saving now replaces their changes with yours.",
            confirmLabel: "Overwrite",
            onConfirm: () => save(true),
          }),
      );
      if (next) setDraft(null);
    };
    if (dropped.length === 0) return save();
    confirm.ask({
      title: "Delete spots with people in them?",
      message: `${dropped.map((s) => s.albionName).join(", ")} will go back to the sign-up list.`,
      confirmLabel: "Save anyway",
      onConfirm: () => save(),
    });
  }

  function onDrop(e: React.DragEvent, slotId: string | null) {
    e.preventDefault();
    setDropTarget(null);
    const userId = e.dataTransfer.getData(DRAG_MIME) || draggingUserId;
    draggingUserId = null;
    if (userId) void move(userId, slotId);
  }

  /** Drop-target wiring shared by spots and the sign-up list. */
  const dropProps = (key: string, slotId: string | null) => ({
    onDragOver: (e: React.DragEvent) => {
      if (
        !canArrange ||
        (!draggingUserId && !e.dataTransfer.types.includes(DRAG_MIME))
      ) {
        return;
      }
      e.preventDefault();
      // A dropEffect outside effectAllowed shows the "not allowed" cursor.
      const allowed = e.dataTransfer.effectAllowed;
      e.dataTransfer.dropEffect = /move|all|uninitialized/i.test(allowed)
        ? "move"
        : /copy/i.test(allowed)
          ? "copy"
          : "link";
      setDropTarget(key);
    },
    onDragLeave: () => setDropTarget((cur) => (cur === key ? null : cur)),
    onDrop: (e: React.DragEvent) => onDrop(e, slotId),
  });

  const occupantNames = useMemo(
    () => new Map(Array.from(bySlot, ([id, s]) => [id, s.albionName] as const)),
    [bySlot],
  );
  const movingPlayer = moving
    ? (event.signups.find((s) => s.userId === moving) ?? null)
    : null;

  return (
    <div className="-mt-4 space-y-3">
      <header
        className={cn(
          "relative z-10 flex flex-wrap items-end justify-between gap-3 border-b border-border pb-3",
          !draft && `${BREAKOUT} lg:pl-[15.75rem]`,
        )}
      >
        <div className="min-w-0 space-y-1.5">
          <div className="flex items-center gap-3 text-xs">
            <Link
              href="/cta"
              className="inline-flex items-center gap-1 text-muted-foreground transition-colors hover:text-foreground"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              All CTAs
            </Link>
            {event.startsAt ? (
              <span className="font-bold uppercase tracking-[0.2em] text-primary">
                {event.startsAt}
              </span>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="mr-1 font-display text-2xl font-bold tracking-tight text-foreground">
              {event.title}
            </h1>
            <Badge tone={event.signupsOpen ? "success" : "muted"}>
              {event.endedAt ? "Ended" : event.signupsOpen ? "Open" : "Closed"}
            </Badge>
            <CtaCountdown startTime={event.startTime} endedAt={event.endedAt} />
            <Badge>
              {bySlot.size} / {totalSlots} placed
            </Badge>
            {canArrange && pool.length > 0 ? (
              <Badge tone="muted">{pool.length} waiting</Badge>
            ) : null}
            {canArrange && lateCount > 0 ? (
              <span className="inline-flex items-center gap-1 rounded border border-amber-500/40 bg-amber-500/10 px-1.5 py-0.5 text-xs font-medium text-amber-400">
                <Clock className="h-3 w-3" />
                {lateCount} late
              </span>
            ) : null}
            {(canArrange ? CTA_ROLES : [])
              .filter((r) => roleCounts[r].total > 0)
              .map((r) => (
                <span
                  key={r}
                  className={cn(
                    "rounded border px-1.5 py-0.5 text-xs font-medium",
                    ROLE_STYLE[r].chip,
                  )}
                >
                  {CTA_ROLE_LABEL[r]} {roleCounts[r].filled}/
                  {roleCounts[r].total}
                </span>
              ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {draft ? null : event.endedAt && !canArrange ? (
            <span className="text-xs text-muted-foreground">
              {mine?.slotId
                ? `This CTA has ended · you were in ${spotLabel(event, mine.slotId)}`
                : "This CTA has ended"}
            </span>
          ) : mine ? (
            <span className="inline-flex h-8 items-center gap-1.5 rounded-md border border-primary/40 bg-primary/10 pl-3 pr-1 text-xs text-foreground">
              {mine.slotId ? (
                <>
                  Your spot:
                  <span className="font-semibold">
                    {spotLabel(event, mine.slotId)}
                  </span>
                </>
              ) : (
                "Signed up · waiting to be placed"
              )}
              <RolePicker
                value={mine.role}
                disabled={busy}
                onChange={(role) => void signUp({ role })}
              />
              <SignupNoteInput
                key={mine.note}
                initial={mine.note}
                onSave={(note) => void signUp({ note })}
              />
              <LateToggle
                checked={mine.late}
                disabled={busy}
                onChange={(late) => void signUp({ late })}
              />
              <SmallBtn disabled={busy} onClick={() => void leave()}>
                Leave
              </SmallBtn>
            </span>
          ) : event.signupsOpen || canArrange ? (
            <span className="inline-flex items-center gap-1.5">
              <RolePicker
                value={pickRole}
                disabled={busy}
                onChange={setPickRole}
                className="h-8 text-xs"
              />
              <input
                value={pickNote}
                maxLength={SIGNUP_NOTE_MAX}
                onChange={(e) => setPickNote(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter")
                    void signUp({
                      role: pickRole,
                      note: pickNote,
                      late: pickLate,
                    });
                }}
                placeholder="Note (e.g. x GA or x Siegebow)"
                className="h-8 w-56 rounded-md border border-border bg-surface-raised/60 px-2 text-xs text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
              />
              <LateToggle
                checked={pickLate}
                disabled={busy}
                onChange={setPickLate}
                className="h-8"
              />
              <Button
                size="sm"
                loading={busy}
                onClick={() =>
                  void signUp({
                    role: pickRole,
                    note: pickNote,
                    late: pickLate,
                  })
                }
              >
                Sign up
              </Button>
            </span>
          ) : (
            <span className="text-xs text-muted-foreground">
              Sign-ups are closed
            </span>
          )}

          {canSeeLog && !draft ? (
            <CtaLogButton eventId={event.id} startTime={event.startTime} />
          ) : null}

          {canEdit && draft ? (
            <>
              <Button
                size="sm"
                variant="secondary"
                disabled={busy}
                onClick={() => setDraft(null)}
              >
                Cancel
              </Button>
              <Button size="sm" loading={busy} onClick={() => void saveEdit()}>
                Save comp
              </Button>
            </>
          ) : canEdit ? (
            <>
              <Button
                size="sm"
                variant="secondary"
                disabled={busy}
                onClick={toggleEnded}
              >
                {event.endedAt ? (
                  <RotateCcw className="h-3.5 w-3.5" />
                ) : (
                  <Flag className="h-3.5 w-3.5" />
                )}
                {event.endedAt ? "Reopen CTA" : "End CTA"}
              </Button>
              {event.endedAt ? null : (
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busy}
                  onClick={toggleOpen}
                >
                  {event.signupsOpen ? (
                    <Lock className="h-3.5 w-3.5" />
                  ) : (
                    <LockOpen className="h-3.5 w-3.5" />
                  )}
                  {event.signupsOpen ? "Close sign-ups" : "Open sign-ups"}
                </Button>
              )}
              <Button
                size="sm"
                variant="secondary"
                disabled={busy}
                onClick={() => void duplicate()}
              >
                <Copy className="h-3.5 w-3.5" />
                Duplicate
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={busy}
                onClick={deleteEvent}
                aria-label="Delete CTA"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
              <Button size="sm" disabled={busy} onClick={startEdit}>
                <Pencil className="h-3.5 w-3.5" />
                Edit comp
              </Button>
            </>
          ) : null}
        </div>
      </header>

      {error ? (
        <div className="flex items-center justify-between rounded-md border border-destructive/40 bg-destructive/10 px-4 py-2 text-sm text-destructive">
          {error}
          <button
            type="button"
            onClick={() => setError(null)}
            aria-label="Dismiss"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : null}

      {draft ? (
        <CtaCompEditor
          draft={draft}
          onChange={setDraft}
          occupants={occupantNames}
          disabled={busy}
        />
      ) : (
        <div className={cn(BREAKOUT, "flex flex-col gap-3")}>
          {/* Indent = sign-up column (w-60) + gap, so banners line up with the parties at any zoom. */}
          <div className="flex flex-col gap-3 empty:hidden lg:pl-[15.75rem]">
            {event.notes ? (
              <div className="surface-panel whitespace-pre-wrap px-5 py-4 text-sm text-foreground">
                {event.notes}
              </div>
            ) : null}

            {copied ? (
              <div className="surface-panel flex flex-wrap items-center justify-between gap-2 border-primary/50 bg-primary/5 px-4 py-2 text-sm">
                <span className="flex flex-wrap items-center gap-1.5">
                  Build copied
                  {copied.items.map((item, i) => (
                    <ItemIcon key={`${item.id}-${i}`} item={item} size={24} />
                  ))}
                  <span className="text-muted-foreground">
                    — hit Paste on any spot
                    {copied.notes ? " (notes included)" : ""}.
                  </span>
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setCopied(null)}
                >
                  Done
                </Button>
              </div>
            ) : null}

            {movingPlayer ? (
              <div className="surface-panel flex flex-wrap items-center justify-between gap-2 border-warning/50 bg-warning/5 px-4 py-2 text-sm">
                <span>
                  Placing{" "}
                  <span className="font-semibold">
                    {movingPlayer.albionName}
                  </span>{" "}
                  — tap a spot (taken spots swap).
                </span>
                <div className="flex gap-1">
                  {movingPlayer.slotId ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busy}
                      onClick={() => void move(movingPlayer.userId, null)}
                    >
                      Back to list
                    </Button>
                  ) : null}
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setMoving(null)}
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            ) : null}
          </div>

          <div className="flex flex-col gap-3 lg:flex-row lg:items-start">
            <div className="flex shrink-0 flex-col gap-3 lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:w-60">
              {mine?.slotId ? (
                <YourSpotCard event={event} slotId={mine.slotId} />
              ) : null}
              <SignupPool
                pool={pool}
                openByRole={openByRole}
                meId={me.id}
                canArrange={canArrange}
                busy={busy}
                moving={moving}
                dropActive={dropTarget === "pool"}
                dropProps={dropProps("pool", null)}
                onStartMove={setMoving}
                onRemove={remove}
              />
            </div>

            <div className="min-w-0 flex-1 space-y-3">
              {event.parties.length === 0 ? (
                <div className="surface-panel px-5 py-10 text-center text-sm text-muted-foreground">
                  No parties yet.{canEdit ? " Hit Edit comp to build one." : ""}
                </div>
              ) : null}

              <div className="grid items-start gap-3 md:grid-cols-2 2xl:grid-cols-3">
                {event.parties.map((party, partyIndex) => {
                  const filled = party.slots.filter((s) =>
                    bySlot.has(s.id),
                  ).length;
                  return (
                    <section
                      key={party.id}
                      className="surface-panel relative hover:z-10 focus-within:z-20 [&_li:last-child]:rounded-bl-lg"
                    >
                      <h2 className="flex items-baseline gap-2 border-b border-border px-3 py-1.5 font-display text-sm font-semibold text-foreground">
                        {party.name || `Party ${partyIndex + 1}`}
                        <span className="text-xs font-normal text-muted-foreground">
                          {filled} / {party.slots.length}
                        </span>
                      </h2>
                      <ol className="divide-y divide-border/40">
                        {party.slots.map((slot, slotIndex) => (
                          <SlotRow
                            key={slot.id}
                            slot={slot}
                            index={slotIndex}
                            player={bySlot.get(slot.id) ?? null}
                            meId={me.id}
                            canArrange={canArrange}
                            canEdit={canEdit}
                            busy={busy}
                            moving={moving}
                            dropActive={dropTarget === slot.id}
                            dropProps={dropProps(slot.id, slot.id)}
                            onSlotOp={(op) => slotOp(slot.id, op)}
                            copied={copied}
                            onCopy={() =>
                              setCopied({
                                slotId: slot.id,
                                items: slot.items,
                                notes: slot.notes,
                              })
                            }
                            onPaste={() =>
                              copied &&
                              slotOp(slot.id, {
                                op: "setBuild",
                                items: copied.items,
                                notes: copied.notes || undefined,
                              })
                            }
                            onMoveHere={() =>
                              moving && void move(moving, slot.id)
                            }
                            onStartMove={setMoving}
                            onUnplace={(userId) => void move(userId, null)}
                          />
                        ))}
                      </ol>
                    </section>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {confirm.dialog}
    </div>
  );
}

function spotLabel(event: CtaEventView, slotId: string): string {
  return ctaSpotLabel(event.parties, slotId);
}

interface DropProps {
  onDragOver: (e: React.DragEvent) => void;
  onDragLeave: () => void;
  onDrop: (e: React.DragEvent) => void;
}

/** What the signed-in member was assigned: spot, build and the staff's notes. */
function YourSpotCard({
  event,
  slotId,
}: {
  event: CtaEventView;
  slotId: string;
}) {
  const partyIndex = event.parties.findIndex((p) =>
    p.slots.some((s) => s.id === slotId),
  );
  if (partyIndex < 0) return null;
  const party = event.parties[partyIndex];
  const slotIndex = party.slots.findIndex((s) => s.id === slotId);
  const slot = party.slots[slotIndex];

  return (
    <section
      className={cn(
        "surface-panel flex max-h-[60vh] shrink-0 flex-col overflow-hidden border-l-4",
        ROLE_STYLE[slot.role].edge,
      )}
    >
      <div className="space-y-1.5 border-b border-border px-2.5 py-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-sm font-semibold text-foreground">
            Your spot
          </h2>
          <button
            type="button"
            onClick={() =>
              document
                .getElementById(`spot-${slotId}`)
                ?.scrollIntoView({ behavior: "smooth", block: "center" })
            }
            className="text-[0.7rem] text-primary hover:underline"
          >
            Show me
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-foreground">
          {slotIndex === 0 ? (
            <Crown
              className="h-3.5 w-3.5 text-amber-400"
              aria-label="Party leader"
            />
          ) : null}
          <span className="font-semibold">
            {party.name || `Party ${partyIndex + 1}`} · #{slotIndex + 1}
          </span>
          <span
            className={cn(
              "rounded border px-1.5 py-0.5 text-[0.6rem] font-bold uppercase tracking-wider",
              ROLE_STYLE[slot.role].chip,
            )}
          >
            {CTA_ROLE_LABEL[slot.role]}
          </span>
        </div>
        {slot.label ? (
          <p className="text-xs font-semibold text-primary">{slot.label}</p>
        ) : null}
      </div>

      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-2.5 py-2">
        {slot.items.length > 0 ? (
          <ul className="space-y-1">
            {slot.items.map((item, i) => (
              <li
                key={`${item.id}-${i}`}
                className="flex items-center gap-2 text-xs"
              >
                <ItemIcon item={item} size={32} />
                <span className="truncate text-foreground">{item.name}</span>
              </li>
            ))}
          </ul>
        ) : null}
        {slot.notes ? (
          <div>
            <h3 className="mb-0.5 text-[0.65rem] font-semibold uppercase tracking-wider text-muted-foreground">
              Notes
            </h3>
            <p className="whitespace-pre-wrap break-words text-sm text-foreground">
              {slot.notes}
            </p>
          </div>
        ) : slot.items.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            No build or notes for this spot yet.
          </p>
        ) : null}
      </div>
    </section>
  );
}

/** Edits your own sign-up note; saves on Enter / blur. Remount (key) to resync. */
function SignupNoteInput({
  initial,
  onSave,
}: {
  initial: string;
  onSave: (note: string) => void;
}) {
  const [value, setValue] = useState(initial);
  const save = () => {
    if (value.trim() !== initial) onSave(value.trim());
  };
  return (
    <input
      value={value}
      maxLength={SIGNUP_NOTE_MAX}
      onChange={(e) => setValue(e.target.value)}
      onBlur={save}
      onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
      placeholder="Add a note…"
      aria-label="Your sign-up note"
      className="h-6 w-40 rounded border border-border bg-surface-raised/60 px-1.5 text-[0.7rem] text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
    />
  );
}

function RolePicker({
  value,
  onChange,
  disabled,
  className,
}: {
  value: CtaRole | null;
  onChange: (role: CtaRole | null) => void;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <select
      value={value ?? ""}
      disabled={disabled}
      onChange={(e) => onChange(parseCtaRole(e.target.value))}
      aria-label="Preferred role"
      className={cn(
        "h-6 cursor-pointer rounded border px-1 text-[0.7rem] font-semibold",
        value
          ? ROLE_STYLE[value].chip
          : "border-border bg-surface-raised text-foreground",
        className,
      )}
    >
      <option value="" className="bg-surface-raised text-foreground">
        Any role
      </option>
      {SIGNUP_ROLES.map((role) => (
        <option
          key={role}
          value={role}
          className="bg-surface-raised text-foreground"
        >
          {CTA_ROLE_LABEL[role]}
        </option>
      ))}
    </select>
  );
}

/** A placed player's sign-up note, opened on click. */
function NoteButton({ name, note }: { name: string; note: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <span ref={ref} className="relative flex shrink-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={`${name}'s note`}
        title={note}
        className={cn(
          "rounded p-0.5 transition-colors hover:bg-primary/15",
          open ? "text-primary" : "text-primary/80",
        )}
      >
        <MessageSquareText className="h-3.5 w-3.5" />
      </button>
      {open ? (
        <span
          role="dialog"
          className="absolute right-0 top-full z-30 mt-1.5 w-60 cursor-auto rounded-md border border-border bg-surface-raised p-2.5 text-left shadow-xl"
        >
          <span className="mb-1 block text-[0.65rem] font-semibold uppercase tracking-wider text-muted-foreground">
            {name}&apos;s note
          </span>
          <span className="block whitespace-pre-wrap break-words text-xs font-normal text-foreground">
            {note}
          </span>
        </span>
      ) : null}
    </span>
  );
}

function LateToggle({
  checked,
  disabled,
  onChange,
  className,
}: {
  checked: boolean;
  disabled?: boolean;
  onChange: (late: boolean) => void;
  className?: string;
}) {
  return (
    <label
      className={cn(
        "inline-flex h-6 cursor-pointer select-none items-center gap-1.5 rounded-md border px-2 text-xs transition-colors",
        checked
          ? "border-amber-500/50 bg-amber-500/10 text-amber-400"
          : "border-border text-muted-foreground hover:text-foreground",
        disabled && "cursor-default opacity-60",
        className,
      )}
    >
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="h-3.5 w-3.5 accent-amber-500"
      />
      <Clock className="h-3.5 w-3.5" />
      I&apos;ll be late
    </label>
  );
}

/** Staff-only drag handle. Members see the same chip, inert. */
function PlayerChip({
  player,
  meId,
  canArrange,
  moving,
  showNoteIcon = true,
  centered = false,
  hideLate = false,
  className,
  children,
}: {
  player: CtaSignupView;
  meId: string;
  canArrange: boolean;
  moving: string | null;
  /** Off where the note is already printed (sign-up list). */
  showNoteIcon?: boolean;
  /** Spots: name centred in the box. The sign-up list stays left-aligned. */
  centered?: boolean;
  /** Spots show the late marker next to the spot number instead. */
  hideLate?: boolean;
  className?: string;
  children?: React.ReactNode;
}) {
  const isMe = player.userId === meId;
  return (
    <div
      draggable={canArrange}
      onDragStart={(e) => {
        draggingUserId = player.userId;
        e.dataTransfer.setData(DRAG_MIME, player.userId);
        e.dataTransfer.setData("text/plain", player.albionName);
        e.dataTransfer.effectAllowed = "move";
      }}
      onDragEnd={() => {
        draggingUserId = null;
      }}
      className={cn(
        "flex h-6 items-center gap-1 rounded border border-border bg-surface-raised/70 px-1.5 text-xs",
        canArrange && "cursor-grab select-none active:cursor-grabbing",
        moving === player.userId && "border-warning ring-1 ring-warning",
        className,
      )}
    >
      {canArrange ? (
        <GripVertical className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
      ) : null}
      <span
        title={[
          player.albionName,
          player.role ? `signed up as ${CTA_ROLE_LABEL[player.role]}` : "",
          player.note ? `“${player.note}”` : "",
          player.late ? "will be late" : "",
        ]
          .filter(Boolean)
          .join(" · ")}
        className={cn(
          "flex-1 truncate font-medium",
          centered && "text-center",
          isMe ? "text-primary" : "text-foreground",
        )}
      >
        {player.albionName}
      </span>
      {player.late && !hideLate ? (
        <Clock
          className="h-3.5 w-3.5 shrink-0 text-amber-400"
          aria-label="Will be late"
        >
          <title>Will be late</title>
        </Clock>
      ) : null}
      {player.note && showNoteIcon ? (
        <NoteButton name={player.albionName} note={player.note} />
      ) : null}
      {children}
    </div>
  );
}

function IconAction({
  label,
  onClick,
  disabled,
  danger,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "text-muted-foreground disabled:opacity-40",
        danger ? "hover:text-destructive" : "hover:text-foreground",
      )}
    >
      {children}
    </button>
  );
}

function SignupPool({
  pool,
  openByRole,
  meId,
  canArrange,
  busy,
  moving,
  dropActive,
  dropProps,
  onStartMove,
  onRemove,
}: {
  pool: CtaSignupView[];
  openByRole: Record<CtaRole, number>;
  meId: string;
  canArrange: boolean;
  busy: boolean;
  moving: string | null;
  dropActive: boolean;
  dropProps: DropProps;
  onStartMove: (userId: string) => void;
  onRemove: (player: CtaSignupView) => void;
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<PoolFilter>("ALL");

  const countBy = useMemo(() => {
    const counts = new Map<PoolFilter, number>([["ALL", pool.length]]);
    for (const p of pool) {
      const key = p.role ?? "ANY";
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return counts;
  }, [pool]);

  const q = query.trim().toLowerCase();
  const visible = pool.filter(
    (p) =>
      (filter === "ALL" || (p.role ?? "ANY") === filter) &&
      (!q ||
        p.albionName.toLowerCase().includes(q) ||
        p.note.toLowerCase().includes(q)),
  );
  const tabs = POOL_FILTERS.filter(
    (f) =>
      f === "ALL" ||
      f === filter ||
      (countBy.get(f) ?? 0) > 0 ||
      (f !== "ANY" && openByRole[f] > 0),
  );

  return (
    <aside
      {...dropProps}
      className={cn(
        "surface-panel flex max-h-80 min-h-40 flex-col overflow-hidden transition-colors lg:max-h-none lg:flex-1",
        dropActive && "bg-primary/10 ring-2 ring-primary",
      )}
    >
      <div className="space-y-1.5 border-b border-border px-2.5 py-2">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="font-display text-sm font-semibold text-foreground">
            Signed up
          </h2>
          <span className="text-xs tabular-nums text-muted-foreground">
            {pool.length} waiting
          </span>
        </div>
        {canArrange ? (
          <>
            <div className="relative">
              <Search className="pointer-events-none absolute left-1.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Find player or note…"
                className="h-7 w-full rounded border border-border bg-surface-raised/60 pl-6 pr-2 text-xs text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
              />
            </div>
            <div className="flex flex-wrap gap-1">
              {tabs.map((f) => {
                const active = filter === f;
                const role = f === "ALL" || f === "ANY" ? null : f;
                return (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setFilter(f)}
                    title={
                      role
                        ? `${openByRole[role]} open ${CTA_ROLE_LABEL[role]} spots`
                        : undefined
                    }
                    className={cn(
                      "rounded border px-1.5 py-0.5 text-[0.6rem] font-semibold uppercase tracking-wider transition-opacity",
                      role
                        ? ROLE_STYLE[role].chip
                        : "border-border text-muted-foreground",
                      active
                        ? "ring-1 ring-foreground/60"
                        : "opacity-60 hover:opacity-100",
                    )}
                  >
                    {f === "ALL"
                      ? "All"
                      : f === "ANY"
                        ? "Any"
                        : CTA_ROLE_LABEL[f]}{" "}
                    <span className="tabular-nums">{countBy.get(f) ?? 0}</span>
                    {role ? (
                      <span className="font-normal normal-case opacity-80">
                        /{openByRole[role]}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </>
        ) : null}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-1.5 py-1.5">
        {visible.length === 0 ? (
          <p className="px-1 py-2 text-xs text-muted-foreground">
            {pool.length === 0
              ? canArrange
                ? "Nobody waiting. Drag a placed player here to unplace them."
                : "Nobody waiting."
              : "No matches."}
          </p>
        ) : (
          <ul className="space-y-0.5">
            {visible.map((p) => (
              <PoolEntry
                key={p.userId}
                player={p}
                meId={meId}
                canArrange={canArrange}
                busy={busy}
                moving={moving}
                showRole={filter === "ALL"}
                onStartMove={onStartMove}
                onRemove={onRemove}
              />
            ))}
          </ul>
        )}
      </div>
    </aside>
  );
}

type PoolFilter = "ALL" | "ANY" | CtaRole;
const POOL_FILTERS: PoolFilter[] = ["ALL", ...SIGNUP_ROLES, "ANY"];
const ROLE_ORDER = new Map<CtaRole | null, number>(
  [...CTA_ROLES, null].map((r, i) => [r, i]),
);

function PoolEntry({
  player: p,
  meId,
  canArrange,
  busy,
  moving,
  showRole,
  onStartMove,
  onRemove,
}: {
  player: CtaSignupView;
  meId: string;
  canArrange: boolean;
  busy: boolean;
  moving: string | null;
  showRole: boolean;
  onStartMove: (userId: string) => void;
  onRemove: (player: CtaSignupView) => void;
}) {
  return (
    <li>
      <PlayerChip
        player={p}
        meId={meId}
        canArrange={canArrange}
        moving={moving}
        showNoteIcon={false}
        className="border-transparent bg-transparent hover:border-border hover:bg-surface-raised/70"
      >
        {showRole && p.role ? (
          <span
            className={cn(
              "shrink-0 rounded border px-1 text-[0.55rem] font-bold uppercase",
              ROLE_STYLE[p.role].chip,
            )}
          >
            {CTA_ROLE_LABEL[p.role].slice(0, 4)}
          </span>
        ) : null}
        {canArrange && !moving ? (
          <>
            <IconAction
              label={`Place ${p.albionName}`}
              disabled={busy}
              onClick={() => onStartMove(p.userId)}
            >
              <Move className="h-3.5 w-3.5" />
            </IconAction>
            <IconAction
              label={`Remove ${p.albionName} from this CTA`}
              disabled={busy}
              danger
              onClick={() => onRemove(p)}
            >
              <X className="h-3.5 w-3.5" />
            </IconAction>
          </>
        ) : null}
      </PlayerChip>
      {p.note ? (
        <p
          title={p.note}
          className={cn(
            "truncate pb-0.5 pr-1 text-[0.65rem] italic text-muted-foreground",
            canArrange ? "pl-6" : "pl-1.5",
          )}
        >
          {p.note}
        </p>
      ) : null}
    </li>
  );
}

interface CopiedBuild {
  slotId: string;
  items: CompItem[];
  notes: string;
}

interface SlotRowProps {
  slot: CompSlot;
  copied: CopiedBuild | null;
  onCopy: () => void;
  onPaste: () => void;
  index: number;
  player: CtaSignupView | null;
  meId: string;
  canArrange: boolean;
  canEdit: boolean;
  busy: boolean;
  moving: string | null;
  dropActive: boolean;
  dropProps: DropProps;
  onSlotOp: (op: SlotOp) => void;
  onMoveHere: () => void;
  onStartMove: (userId: string) => void;
  onUnplace: (userId: string) => void;
}

function SlotRow({
  slot,
  index,
  player,
  meId,
  canArrange,
  canEdit,
  busy,
  moving,
  dropActive,
  dropProps,
  onSlotOp,
  onMoveHere,
  onStartMove,
  onUnplace,
  copied,
  onCopy,
  onPaste,
}: SlotRowProps) {
  const [open, setOpen] = useState(false);
  const isMe = player?.userId === meId;
  const isLeader = index === 0;
  const isMoveTarget =
    canArrange && moving !== null && player?.userId !== moving;
  return (
    <li
      {...dropProps}
      id={`spot-${slot.id}`}
      className={cn(
        "group/row scroll-mt-24 border-l-4 transition-colors",
        ROLE_STYLE[slot.role].edge,
        isMe && "bg-primary/5",
        player?.late && !isMe && "bg-amber-400/10",
        copied?.slotId === slot.id && "bg-primary/10",
        dropActive && "bg-primary/15",
      )}
    >
      <div className="flex h-9 items-center gap-1.5 px-2">
        {canEdit ? (
          <span className="flex w-5 shrink-0 justify-center">
            {copied && copied.slotId !== slot.id ? (
              <button
                type="button"
                onClick={onPaste}
                title="Paste copied build here"
                aria-label={`Paste copied build into spot ${index + 1}`}
                className="rounded p-0.5 text-primary hover:bg-primary/15"
              >
                <ClipboardPaste className="h-3.5 w-3.5" />
              </button>
            ) : !copied && slot.items.length > 0 ? (
              <span className="opacity-0 transition-opacity focus-within:opacity-100 group-hover/row:opacity-100">
                <IconAction label="Copy this build" onClick={onCopy}>
                  <Copy className="h-3.5 w-3.5" />
                </IconAction>
              </span>
            ) : null}
          </span>
        ) : null}
        {/* Three fixed columns (late / leader / number) so every row lines up. */}
        <span className="flex shrink-0 items-center text-[0.7rem] font-semibold tabular-nums text-muted-foreground">
          <span className="flex w-4 justify-center">
            {player?.late ? (
              <AlarmClock
                className="h-3.5 w-3.5 text-amber-500"
                aria-label="Will be late"
              >
                <title>Will be late</title>
              </AlarmClock>
            ) : null}
          </span>
          <span className="flex w-4 justify-center">
            {isLeader ? (
              <Crown
                className="h-3 w-3 text-amber-400"
                aria-label="Party leader"
              />
            ) : null}
          </span>
          <span className="w-5 text-right">{index + 1}</span>
        </span>

        <span
          title={canEdit ? "Change role" : undefined}
          className={cn(
            "relative inline-flex h-5 w-[5.25rem] shrink-0 items-center justify-center rounded border text-[0.6rem] font-bold uppercase tracking-wider",
            ROLE_STYLE[slot.role].chip,
            canEdit && "cursor-pointer hover:brightness-125",
          )}
        >
          {CTA_ROLE_LABEL[slot.role]}
          {canEdit ? (
            <select
              value={slot.role}
              disabled={busy}
              onChange={(e) =>
                onSlotOp({ op: "set", role: e.target.value as CtaRole })
              }
              aria-label={`Role for spot ${index + 1}`}
              className="absolute inset-0 cursor-pointer opacity-0"
            >
              {CTA_ROLES.map((role) => (
                <option key={role} value={role}>
                  {CTA_ROLE_LABEL[role]}
                </option>
              ))}
            </select>
          ) : null}
        </span>

        <BuildCell
          expandable={canEdit}
          open={open}
          onToggle={() => setOpen((v) => !v)}
          title={slot.items.map((i) => i.name).join(" · ") || undefined}
        >
          {/* Icons shrink, then clip, when the row is narrow (zoomed in) — never over the label. */}
          <span className="flex min-w-0 flex-1 items-center gap-1 overflow-x-clip">
            {slot.items.map((item, i) => (
              <ItemIcon
                key={`${item.id}-${i}`}
                item={item}
                size={isWeaponItem(item) ? 32 : 26}
                zoom
                className={cn(
                  "min-w-4 shrink object-contain",
                  // The strip clips sideways; a centred zoom would lose its left part.
                  i === 0 && "origin-left",
                )}
              />
            ))}
            {slot.items.length === 0 && canEdit ? (
              <span className="truncate text-[0.7rem] text-muted-foreground/70">
                + Set build
              </span>
            ) : null}
          </span>
          {slot.label ? (
            <span className="max-w-[45%] shrink-0 truncate rounded bg-surface-raised/80 px-1.5 py-0.5 text-[0.65rem] text-muted-foreground">
              {slot.label}
            </span>
          ) : null}
          {slot.notes && canEdit ? (
            <ScrollText
              className={cn(
                "h-3.5 w-3.5 shrink-0",
                open ? "text-primary" : "text-muted-foreground",
              )}
              aria-label="Has notes"
            />
          ) : null}
        </BuildCell>

        <div className="flex w-36 shrink-0 justify-end">
          {player ? (
            <PlayerChip
              player={player}
              meId={meId}
              canArrange={canArrange}
              moving={moving}
              centered
              hideLate
              className="w-full"
            >
              {isMoveTarget ? (
                <SmallBtn disabled={busy} onClick={onMoveHere}>
                  Swap
                </SmallBtn>
              ) : null}
              {canArrange && !moving ? (
                <IconAction
                  label={`Send ${player.albionName} back to the sign-up list`}
                  disabled={busy}
                  danger
                  onClick={() => onUnplace(player.userId)}
                >
                  <X className="h-3.5 w-3.5" />
                </IconAction>
              ) : null}
            </PlayerChip>
          ) : isMoveTarget ? (
            <Button
              size="sm"
              variant="outline"
              className="h-6 w-full rounded px-2 text-xs"
              disabled={busy}
              onClick={onMoveHere}
            >
              Move here
            </Button>
          ) : (
            <span className="flex h-6 w-full items-center justify-center rounded border border-dashed border-border text-[0.7rem] text-muted-foreground">
              Open
            </span>
          )}
        </div>
      </div>

      {open && canEdit ? (
        <SlotDetails
          slot={slot}
          canEdit={canEdit}
          busy={busy}
          onSlotOp={onSlotOp}
        />
      ) : null}
    </li>
  );
}

/**
 * Staff get a toggle for the build editor; members get a plain div so the
 * icons' hover zoom still works (disabled buttons swallow pointer events).
 */
function BuildCell({
  expandable,
  open,
  onToggle,
  title,
  children,
}: {
  expandable: boolean;
  open: boolean;
  onToggle: () => void;
  title?: string;
  children: React.ReactNode;
}) {
  const className = "flex min-w-0 flex-1 items-center gap-1.5 text-left";
  if (!expandable) {
    return (
      <div title={title} className={className}>
        {children}
      </div>
    );
  }
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      title={title}
      className={className}
    >
      {children}
    </button>
  );
}

/** Expanded build + notes. Admins edit in place; text saves on blur. */
function SlotDetails({
  slot,
  canEdit,
  busy,
  onSlotOp,
}: {
  slot: CompSlot;
  canEdit: boolean;
  busy: boolean;
  onSlotOp: (op: SlotOp) => void;
}) {
  const [label, setLabel] = useState(slot.label);
  const [notes, setNotes] = useState(slot.notes);
  // Only fields typed in here get sent — untouched ones follow other admins' edits.
  const dirty = useRef({ label: false, notes: false });

  useEffect(() => {
    if (!dirty.current.label) setLabel(slot.label);
  }, [slot.label]);
  useEffect(() => {
    if (!dirty.current.notes) setNotes(slot.notes);
  }, [slot.notes]);

  const commitText = () => {
    const op: Extract<SlotOp, { op: "set" }> = { op: "set" };
    if (dirty.current.label && label.trim() !== slot.label)
      op.label = label.trim();
    if (dirty.current.notes && notes.trim() !== slot.notes)
      op.notes = notes.trim();
    dirty.current = { label: false, notes: false };
    if (op.label !== undefined || op.notes !== undefined) onSlotOp(op);
  };

  return (
    <div className="space-y-2 border-t border-border/40 bg-surface/40 px-3 py-2 pl-12">
      <div className="flex flex-wrap items-center gap-1.5">
        {slot.items.map((item, i) => (
          <div
            key={`${item.id}-${i}`}
            className="group relative flex items-center gap-1.5 rounded border border-border bg-surface-raised/60 py-0.5 pl-0.5 pr-2"
          >
            <ItemIcon item={item} size={48} />
            <span className="text-xs text-foreground">{item.name}</span>
            {canEdit ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => onSlotOp({ op: "removeItem", itemId: item.id })}
                aria-label={`Remove ${item.name}`}
                className="absolute -right-1.5 -top-1.5 hidden rounded-full bg-destructive p-0.5 text-white group-hover:block"
              >
                <X className="h-2.5 w-2.5" />
              </button>
            ) : null}
          </div>
        ))}
        {slot.items.length === 0 && !canEdit ? (
          <span className="text-xs text-muted-foreground">No build set.</span>
        ) : null}
      </div>

      {canEdit ? (
        <div className="grid gap-2 md:grid-cols-2">
          <div className="space-y-2">
            {slot.items.length < MAX_SLOT_ITEMS ? (
              <ItemSearch
                disabled={busy}
                onPick={(item) => onSlotOp({ op: "addItem", item })}
              />
            ) : null}
            <input
              value={label}
              maxLength={60}
              onChange={(e) => {
                dirty.current.label = true;
                setLabel(e.target.value);
              }}
              onBlur={commitText}
              placeholder="Label (e.g. Defend sneak BS)"
              className="h-8 w-full rounded-md border border-border bg-surface-raised/60 px-2 text-xs text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
            />
          </div>
          <textarea
            value={notes}
            maxLength={1000}
            onChange={(e) => {
              dirty.current.notes = true;
              setNotes(e.target.value);
            }}
            onBlur={commitText}
            rows={3}
            placeholder="How to play this spot…"
            className="w-full resize-y rounded-md border border-border bg-surface-raised/60 px-2 py-1.5 text-xs text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
          />
        </div>
      ) : slot.notes ? (
        <p className="whitespace-pre-wrap text-xs text-muted-foreground">
          {slot.notes}
        </p>
      ) : null}
    </div>
  );
}

function SmallBtn({
  onClick,
  disabled,
  children,
}: {
  onClick: () => void;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="rounded px-1.5 py-0.5 text-xs text-primary hover:bg-primary/10 disabled:opacity-50"
    >
      {children}
    </button>
  );
}

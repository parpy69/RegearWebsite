"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Copy,
  Crown,
  GripVertical,
  Lock,
  LockOpen,
  Move,
  Pencil,
  ScrollText,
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
  slotIds,
  type CompSlot,
  type CtaEventView,
  type CtaRole,
  type CtaSignupView,
} from "@/lib/cta-comp";
import { CtaCompEditor, type CompDraft } from "./cta-comp-editor";
import { ItemIcon, ROLE_STYLE, RoleChip } from "./cta-parts";

const DRAG_MIME = "application/x-cta-player";
const POLL_MS = 5000;

interface Props {
  initial: CtaEventView;
  me: { id: string; albionName: string };
  canArrange: boolean;
  canEdit: boolean;
}

export function CtaSheet({ initial, me, canArrange, canEdit }: Props) {
  const router = useRouter();
  const confirm = useConfirm();
  const [event, setEvent] = useState(initial);
  const [draft, setDraft] = useState<CompDraft | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Tap-to-move fallback for touch screens (no HTML5 drag there). */
  const [moving, setMoving] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const pauseRef = useRef(false);
  pauseRef.current = busy || draft !== null;

  const bySlot = useMemo(() => {
    const map = new Map<string, CtaSignupView>();
    for (const s of event.signups) map.set(s.slotId, s);
    return map;
  }, [event.signups]);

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
  const signUp = (slotId: string) =>
    call(`${base}/signup`, { method: "POST", body: { slotId } });
  const leave = () => call(`${base}/signup`, { method: "DELETE" });
  const move = (userId: string, toSlotId: string) => {
    setMoving(null);
    return call(`${base}/arrange`, {
      method: "POST",
      body: { action: "move", userId, toSlotId },
    });
  };
  const remove = (player: CtaSignupView) =>
    confirm.ask({
      title: "Remove from sheet?",
      message: `${player.albionName} will lose their spot.`,
      confirmLabel: "Remove",
      onConfirm: () =>
        call(`${base}/arrange`, {
          method: "POST",
          body: { action: "remove", userId: player.userId },
        }),
    });

  /** Admin quick-edit straight from the sheet — no need to open Edit comp. */
  const setSlotRole = (slotId: string, role: CtaRole) => {
    const parties = event.parties.map((p) => ({
      ...p,
      slots: p.slots.map((s) => (s.id === slotId ? { ...s, role } : s)),
    }));
    setEvent((prev) => ({ ...prev, parties }));
    void call(base, { method: "PATCH", body: { parties } });
  };

  const toggleOpen = () =>
    call(base, { method: "PATCH", body: { signupsOpen: !event.signupsOpen } });

  async function duplicate() {
    setBusy(true);
    const res = await fetch(`${base}/duplicate`, { method: "POST" });
    const body = await res.json().catch(() => ({}));
    setBusy(false);
    if (res.ok && body.id) router.push(`/comps/${body.id}`);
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
          router.push("/comps");
          router.refresh();
        } else setError("Could not delete.");
      },
    });

  function startEdit() {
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
    const dropped = event.signups.filter((s) => !kept.has(s.slotId));
    const save = async () => {
      const next = await call(base, {
        method: "PATCH",
        body: { ...draft, title: draft.title.trim() || event.title },
      });
      if (next) setDraft(null);
    };
    if (dropped.length === 0) return save();
    confirm.ask({
      title: "Remove signed-up spots?",
      message: `${dropped.map((s) => s.albionName).join(", ")} will lose their spot.`,
      confirmLabel: "Save anyway",
      onConfirm: save,
    });
  }

  function onDrop(e: React.DragEvent, slotId: string) {
    e.preventDefault();
    setDropTarget(null);
    const userId = e.dataTransfer.getData(DRAG_MIME);
    if (userId) void move(userId, slotId);
  }

  const occupantNames = useMemo(
    () => new Map(event.signups.map((s) => [s.slotId, s.albionName])),
    [event.signups],
  );

  return (
    <div className="-mt-4 space-y-3">
      <header className="flex flex-wrap items-end justify-between gap-3 border-b border-border pb-3">
        <div className="min-w-0 space-y-1.5">
          <div className="flex items-center gap-3 text-xs">
            <Link
              href="/comps"
              className="inline-flex items-center gap-1 text-muted-foreground transition-colors hover:text-foreground"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              All CTAs
            </Link>
            {event.startsAt ? (
              <span className="font-semibold uppercase tracking-[0.2em] text-primary/80">
                {event.startsAt}
              </span>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="mr-1 font-display text-2xl font-bold tracking-tight text-foreground">
              {event.title}
            </h1>
            <Badge tone={event.signupsOpen ? "success" : "muted"}>
              {event.signupsOpen ? "Open" : "Closed"}
            </Badge>
            <Badge>
              {event.signups.length} / {totalSlots}
            </Badge>
            {CTA_ROLES.filter((r) => roleCounts[r].total > 0).map((r) => (
              <span
                key={r}
                className={cn(
                  "rounded border px-1.5 py-0.5 text-xs font-medium",
                  ROLE_STYLE[r].chip,
                )}
              >
                {CTA_ROLE_LABEL[r]} {roleCounts[r].filled}/{roleCounts[r].total}
              </span>
            ))}
            {mine && !draft ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/40 bg-primary/10 py-0.5 pl-2.5 pr-1 text-xs text-foreground">
                Your spot:{" "}
                <span className="font-semibold">
                  {spotLabel(event, mine.slotId)}
                </span>
                <SmallBtn disabled={busy} onClick={() => void leave()}>
                  Leave
                </SmallBtn>
              </span>
            ) : null}
          </div>
        </div>

        {canEdit ? (
          <div className="flex flex-wrap items-center gap-2">
            {draft ? (
              <>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busy}
                  onClick={() => setDraft(null)}
                >
                  Cancel
                </Button>
                <Button
                  size="sm"
                  loading={busy}
                  onClick={() => void saveEdit()}
                >
                  Save comp
                </Button>
              </>
            ) : (
              <>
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
            )}
          </div>
        ) : null}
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
        <>
          {event.notes ? (
            <div className="surface-panel whitespace-pre-wrap px-5 py-4 text-sm text-foreground">
              {event.notes}
            </div>
          ) : null}

          {moving ? (
            <div className="surface-panel flex items-center justify-between border-warning/50 bg-warning/5 px-5 py-3 text-sm">
              <span>
                Moving{" "}
                <span className="font-semibold">
                  {event.signups.find((s) => s.userId === moving)?.albionName}
                </span>{" "}
                — tap a spot to drop them there (taken spots swap).
              </span>
              <Button size="sm" variant="ghost" onClick={() => setMoving(null)}>
                Cancel
              </Button>
            </div>
          ) : null}

          {event.parties.length === 0 ? (
            <div className="surface-panel px-5 py-10 text-center text-sm text-muted-foreground">
              No parties yet.{canEdit ? " Hit Edit comp to build one." : ""}
            </div>
          ) : null}

          {/* Breaks out of the 80rem page container so 3 parties fit side by side. */}
          <div className="relative left-1/2 grid w-[min(100rem,calc(100vw-2rem))] -translate-x-1/2 items-start gap-3 lg:grid-cols-2 xl:grid-cols-3">
            {event.parties.map((party, partyIndex) => {
              const filled = party.slots.filter((s) => bySlot.has(s.id)).length;
              return (
                <section
                  key={party.id}
                  className="surface-panel overflow-hidden"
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
                        mine={mine}
                        open={event.signupsOpen}
                        canArrange={canArrange}
                        canEdit={canEdit}
                        busy={busy}
                        moving={moving}
                        dropActive={dropTarget === slot.id}
                        onRoleChange={(role) => setSlotRole(slot.id, role)}
                        onSignUp={() => void signUp(slot.id)}
                        onLeave={() => void leave()}
                        onMoveHere={() => moving && void move(moving, slot.id)}
                        onStartMove={(userId) => setMoving(userId)}
                        onRemove={remove}
                        onDragOver={(e) => {
                          if (
                            !canArrange ||
                            !e.dataTransfer.types.includes(DRAG_MIME)
                          )
                            return;
                          e.preventDefault();
                          e.dataTransfer.dropEffect = "move";
                          setDropTarget(slot.id);
                        }}
                        onDragLeave={() =>
                          setDropTarget((cur) => (cur === slot.id ? null : cur))
                        }
                        onDrop={(e) => onDrop(e, slot.id)}
                      />
                    ))}
                  </ol>
                </section>
              );
            })}
          </div>
        </>
      )}

      {confirm.dialog}
    </div>
  );
}

function spotLabel(event: CtaEventView, slotId: string): string {
  for (const [pi, party] of event.parties.entries()) {
    const si = party.slots.findIndex((s) => s.id === slotId);
    if (si < 0) continue;
    const slot = party.slots[si];
    const what = slot.label || CTA_ROLE_LABEL[slot.role];
    return `${party.name || `Party ${pi + 1}`} · #${si + 1} ${what}`;
  }
  return "a spot";
}

interface SlotRowProps {
  slot: CompSlot;
  index: number;
  player: CtaSignupView | null;
  meId: string;
  mine: CtaSignupView | null;
  open: boolean;
  canArrange: boolean;
  canEdit: boolean;
  busy: boolean;
  moving: string | null;
  dropActive: boolean;
  onRoleChange: (role: CtaRole) => void;
  onSignUp: () => void;
  onLeave: () => void;
  onMoveHere: () => void;
  onStartMove: (userId: string) => void;
  onRemove: (player: CtaSignupView) => void;
  onDragOver: (e: React.DragEvent) => void;
  onDragLeave: () => void;
  onDrop: (e: React.DragEvent) => void;
}

function SlotRow({
  slot,
  index,
  player,
  meId,
  mine,
  open,
  canArrange,
  canEdit,
  busy,
  moving,
  dropActive,
  onRoleChange,
  onSignUp,
  onLeave,
  onMoveHere,
  onStartMove,
  onRemove,
  onDragOver,
  onDragLeave,
  onDrop,
}: SlotRowProps) {
  const [showNotes, setShowNotes] = useState(false);
  const isMe = player?.userId === meId;
  const isLeader = index === 0;
  const isMoveTarget =
    canArrange && moving !== null && player?.userId !== moving;
  const canSignUp = !player && !mine && (open || canArrange);

  return (
    <li
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      className={cn(
        "border-l-4 transition-colors",
        ROLE_STYLE[slot.role].edge,
        isMe && "bg-primary/5",
        dropActive && "bg-primary/15",
      )}
    >
      <div className="flex h-7 items-center gap-1.5 px-2">
        <span className="flex w-8 shrink-0 items-center justify-end gap-0.5 text-[0.7rem] font-semibold tabular-nums text-muted-foreground">
          {isLeader ? (
            <Crown
              className="h-3 w-3 text-amber-400"
              aria-label="Party leader"
            />
          ) : null}
          {index + 1}
        </span>

        {canEdit ? (
          <select
            value={slot.role}
            disabled={busy}
            onChange={(e) => onRoleChange(e.target.value as CtaRole)}
            aria-label={`Role for spot ${index + 1}`}
            className={cn(
              "h-5 w-[5.5rem] shrink-0 cursor-pointer rounded border px-0.5 text-[0.6rem] font-semibold uppercase tracking-wider",
              ROLE_STYLE[slot.role].chip,
            )}
          >
            {CTA_ROLES.map((role) => (
              <option
                key={role}
                value={role}
                className="bg-surface-raised text-foreground"
              >
                {CTA_ROLE_LABEL[role]}
              </option>
            ))}
          </select>
        ) : (
          <RoleChip
            role={slot.role}
            className="w-[5.5rem] shrink-0 justify-center px-0.5 py-0 text-[0.6rem]"
          />
        )}

        <div className="flex min-w-0 flex-1 items-center gap-1">
          {slot.items.map((item, i) => (
            <ItemIcon key={`${item.id}-${i}`} item={item} size={22} />
          ))}
          <span className="truncate text-xs text-foreground">
            {slot.label || (isLeader ? "Party leader" : "")}
          </span>
          {slot.notes ? (
            <button
              type="button"
              onClick={() => setShowNotes((v) => !v)}
              aria-expanded={showNotes}
              title="How to play"
              className={cn(
                "shrink-0 rounded p-0.5 transition-colors hover:text-primary",
                showNotes ? "text-primary" : "text-muted-foreground",
              )}
            >
              <ScrollText className="h-3.5 w-3.5" />
            </button>
          ) : null}
        </div>

        <div className="flex w-36 shrink-0 justify-end">
          {player ? (
            <div
              draggable={canArrange}
              onDragStart={(e) => {
                e.dataTransfer.setData(DRAG_MIME, player.userId);
                e.dataTransfer.effectAllowed = "move";
              }}
              className={cn(
                "flex h-6 w-full items-center gap-1 rounded border border-border bg-surface-raised/70 px-1.5 text-xs",
                canArrange && "cursor-grab active:cursor-grabbing",
                moving === player.userId &&
                  "border-warning ring-1 ring-warning",
              )}
            >
              {canArrange ? (
                <GripVertical className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              ) : null}
              <span
                className={cn(
                  "flex-1 truncate font-medium",
                  isMe ? "text-primary" : "text-foreground",
                )}
              >
                {player.albionName}
              </span>
              {isMoveTarget ? (
                <SmallBtn disabled={busy} onClick={onMoveHere}>
                  Swap
                </SmallBtn>
              ) : isMe ? (
                <SmallBtn disabled={busy} onClick={onLeave}>
                  Leave
                </SmallBtn>
              ) : null}
              {canArrange && !moving ? (
                <>
                  <button
                    type="button"
                    title="Move"
                    aria-label={`Move ${player.albionName}`}
                    disabled={busy}
                    onClick={() => onStartMove(player.userId)}
                    className="text-muted-foreground hover:text-foreground"
                  >
                    <Move className="h-3.5 w-3.5" />
                  </button>
                  {!isMe ? (
                    <button
                      type="button"
                      title="Remove"
                      aria-label={`Remove ${player.albionName}`}
                      disabled={busy}
                      onClick={() => onRemove(player)}
                      className="text-muted-foreground hover:text-destructive"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  ) : null}
                </>
              ) : null}
            </div>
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
          ) : canSignUp ? (
            <Button
              size="sm"
              variant="secondary"
              className="h-6 w-full rounded px-2 text-xs"
              disabled={busy}
              onClick={onSignUp}
            >
              Sign up
            </Button>
          ) : (
            <span className="flex h-6 w-full items-center justify-center rounded border border-dashed border-border text-[0.7rem] text-muted-foreground">
              Open
            </span>
          )}
        </div>
      </div>

      {showNotes && slot.notes ? (
        <p className="whitespace-pre-wrap px-3 pb-2 pl-12 text-xs text-muted-foreground">
          {slot.notes}
        </p>
      ) : null}
    </li>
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

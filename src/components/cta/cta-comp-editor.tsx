"use client";

import { ArrowDown, ArrowUp, Crown, Plus, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Label, Textarea } from "@/components/ui/input";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { cn } from "@/lib/utils";
import {
  CTA_ROLES,
  CTA_ROLE_LABEL,
  MAX_PARTIES,
  MAX_SLOT_ITEMS,
  PARTY_SIZE,
  newParty,
  newSlot,
  sortBuild,
  type CompParty,
  type CompSlot,
  type CtaRole,
} from "@/lib/cta-comp";
import { ItemIcon, ItemSearch, ROLE_STYLE } from "./cta-parts";
import { CtaPresetBar } from "./cta-preset-bar";
import { CtaStartPreview } from "./cta-countdown";

export interface CompDraft {
  title: string;
  startsAt: string;
  notes: string;
  parties: CompParty[];
}

interface Props {
  draft: CompDraft;
  onChange: (next: CompDraft) => void;
  /** slotId → signed-up player, so admins see who a deleted spot would drop. */
  occupants: Map<string, string>;
  disabled?: boolean;
}

const PARTY_SIZES = Array.from({ length: PARTY_SIZE }, (_, i) => i + 1);

export function CtaCompEditor({ draft, onChange, occupants, disabled }: Props) {
  const confirm = useConfirm();
  const setParties = (fn: (prev: CompParty[]) => CompParty[]) =>
    onChange({ ...draft, parties: fn(draft.parties) });

  const updateParty = (partyId: string, fn: (p: CompParty) => CompParty) =>
    setParties((prev) => prev.map((p) => (p.id === partyId ? fn(p) : p)));

  const updateSlot = (
    partyId: string,
    slotId: string,
    patch: Partial<CompSlot>,
  ) =>
    updateParty(partyId, (p) => ({
      ...p,
      slots: p.slots.map((s) => (s.id === slotId ? { ...s, ...patch } : s)),
    }));

  const moveSlot = (partyId: string, index: number, dir: -1 | 1) =>
    updateParty(partyId, (p) => {
      const to = index + dir;
      if (to < 0 || to >= p.slots.length) return p;
      const slots = [...p.slots];
      [slots[index], slots[to]] = [slots[to], slots[index]];
      return { ...p, slots };
    });

  /** Capped fights (e.g. 50v50): shrink from the bottom, grow with blank DPS spots. */
  const resizeParty = (party: CompParty, size: number) => {
    const apply = () =>
      updateParty(party.id, (p) => ({
        ...p,
        slots:
          size <= p.slots.length
            ? p.slots.slice(0, size)
            : [
                ...p.slots,
                ...Array.from({ length: size - p.slots.length }, () =>
                  newSlot(),
                ),
              ],
      }));
    const bumped = party.slots
      .slice(size)
      .map((s) => occupants.get(s.id))
      .filter((name): name is string => Boolean(name));
    if (bumped.length === 0) return apply();
    confirm.ask({
      title: `Shrink ${party.name || "party"} to ${size}?`,
      message: `${bumped.join(", ")} ${bumped.length === 1 ? "goes" : "go"} back to the sign-up list when you save.`,
      confirmLabel: "Shrink",
      onConfirm: apply,
    });
  };

  return (
    <div className="space-y-6">
      {confirm.dialog}
      <CtaPresetBar
        parties={draft.parties}
        onLoad={(parties) => onChange({ ...draft, parties })}
        disabled={disabled}
      />
      <div className="surface-panel grid gap-4 p-5 md:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="cta-edit-title">Title</Label>
          <Input
            id="cta-edit-title"
            value={draft.title}
            maxLength={80}
            disabled={disabled}
            onChange={(e) => onChange({ ...draft, title: e.target.value })}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="cta-edit-time" hint="Optional">
            Time
          </Label>
          <Input
            id="cta-edit-time"
            value={draft.startsAt}
            maxLength={60}
            disabled={disabled}
            onChange={(e) => onChange({ ...draft, startsAt: e.target.value })}
            placeholder="Sat 18:00 UTC"
          />
          <CtaStartPreview text={draft.startsAt} />
        </div>
        <div className="space-y-1.5 md:col-span-2">
          <Label htmlFor="cta-edit-notes" hint="Shown at the top of the sheet">
            CTA notes
          </Label>
          <Textarea
            id="cta-edit-notes"
            value={draft.notes}
            maxLength={4000}
            disabled={disabled}
            onChange={(e) => onChange({ ...draft, notes: e.target.value })}
            placeholder="Meet at Lymhurst bank 17:45. Swap to T8.3 if you have it."
          />
        </div>
      </div>

      {draft.parties.map((party, partyIndex) => (
        <section
          key={party.id}
          className="surface-panel relative space-y-4 p-5 focus-within:z-20"
        >
          <div className="flex flex-wrap items-center gap-3">
            <Input
              value={party.name}
              maxLength={40}
              disabled={disabled}
              onChange={(e) =>
                updateParty(party.id, (p) => ({ ...p, name: e.target.value }))
              }
              className="h-9 max-w-xs font-display font-semibold"
              placeholder={`Party ${partyIndex + 1}`}
            />
            <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
              Size
              <select
                value={party.slots.length}
                disabled={disabled}
                onChange={(e) => resizeParty(party, Number(e.target.value))}
                className="h-8 rounded-md border border-input bg-surface/70 px-2 text-xs font-semibold text-foreground"
              >
                {PARTY_SIZES.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
              / {PARTY_SIZE} spots
            </label>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="ml-auto text-destructive"
              disabled={disabled}
              onClick={() =>
                setParties((prev) => prev.filter((p) => p.id !== party.id))
              }
            >
              <Trash2 className="h-3.5 w-3.5" />
              Remove party
            </Button>
          </div>

          <div className="space-y-2">
            {party.slots.map((slot, slotIndex) => {
              const occupant = occupants.get(slot.id);
              return (
                <div
                  key={slot.id}
                  className={cn(
                    "space-y-2 rounded-md border border-border/70 border-l-4 bg-surface/40 p-3",
                    ROLE_STYLE[slot.role].edge,
                  )}
                >
                  <div className="flex items-center gap-2">
                    <span className="flex w-9 shrink-0 items-center justify-end gap-1 text-xs font-semibold tabular-nums text-muted-foreground">
                      {slotIndex === 0 ? (
                        <Crown
                          className="h-3.5 w-3.5 text-amber-400"
                          aria-label="Party leader"
                        />
                      ) : null}
                      {slotIndex + 1}
                    </span>
                    <select
                      value={slot.role}
                      disabled={disabled}
                      onChange={(e) =>
                        updateSlot(party.id, slot.id, {
                          role: e.target.value as CtaRole,
                        })
                      }
                      className="h-8 rounded-md border border-input bg-surface/70 px-2 text-xs font-semibold uppercase tracking-wider text-foreground"
                    >
                      {CTA_ROLES.map((role) => (
                        <option key={role} value={role}>
                          {CTA_ROLE_LABEL[role]}
                        </option>
                      ))}
                    </select>
                    <Input
                      value={slot.label}
                      maxLength={60}
                      disabled={disabled}
                      onChange={(e) =>
                        updateSlot(party.id, slot.id, { label: e.target.value })
                      }
                      placeholder="Build, e.g. Hand of Justice"
                      className="h-8 flex-1 text-xs"
                    />
                    <div className="flex">
                      <IconBtn
                        label="Move up"
                        disabled={disabled || slotIndex === 0}
                        onClick={() => moveSlot(party.id, slotIndex, -1)}
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </IconBtn>
                      <IconBtn
                        label="Move down"
                        disabled={
                          disabled || slotIndex === party.slots.length - 1
                        }
                        onClick={() => moveSlot(party.id, slotIndex, 1)}
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </IconBtn>
                      <IconBtn
                        label="Remove spot"
                        disabled={disabled}
                        onClick={() =>
                          updateParty(party.id, (p) => ({
                            ...p,
                            slots: p.slots.filter((s) => s.id !== slot.id),
                          }))
                        }
                        className="hover:text-destructive"
                      >
                        <X className="h-3.5 w-3.5" />
                      </IconBtn>
                    </div>
                  </div>

                  <div className="grid gap-2 pl-11 md:grid-cols-2">
                    <div className="space-y-2">
                      {slot.items.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5">
                          {slot.items.map((item, i) => (
                            <button
                              key={`${item.id}-${i}`}
                              type="button"
                              disabled={disabled}
                              title={`Remove ${item.name}`}
                              onClick={() =>
                                updateSlot(party.id, slot.id, {
                                  items: slot.items.filter((_, j) => j !== i),
                                })
                              }
                              className="group relative"
                            >
                              <ItemIcon item={item} size={36} />
                              <span className="absolute -right-1 -top-1 hidden h-4 w-4 items-center justify-center rounded-full bg-destructive text-destructive-foreground group-hover:flex">
                                <X className="h-3 w-3" />
                              </span>
                            </button>
                          ))}
                        </div>
                      ) : null}

                      {slot.items.length < MAX_SLOT_ITEMS ? (
                        <ItemSearch
                          disabled={disabled}
                          onPick={(item) =>
                            updateSlot(party.id, slot.id, {
                              items: sortBuild([...slot.items, item]),
                            })
                          }
                        />
                      ) : null}
                    </div>

                    <Textarea
                      value={slot.notes}
                      maxLength={1000}
                      disabled={disabled}
                      onChange={(e) =>
                        updateSlot(party.id, slot.id, { notes: e.target.value })
                      }
                      placeholder="How to play this spot…"
                      className="min-h-16 text-xs"
                    />
                  </div>

                  {occupant ? (
                    <p className="text-[0.7rem] text-muted-foreground">
                      Signed up:{" "}
                      <span className="text-foreground">{occupant}</span>
                    </p>
                  ) : null}
                </div>
              );
            })}
          </div>

          {party.slots.length < PARTY_SIZE ? (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={disabled}
              onClick={() =>
                updateParty(party.id, (p) => ({
                  ...p,
                  slots: [...p.slots, newSlot()],
                }))
              }
            >
              <Plus className="h-3.5 w-3.5" />
              Add spot
            </Button>
          ) : null}
        </section>
      ))}

      {draft.parties.length < MAX_PARTIES ? (
        <Button
          type="button"
          variant="secondary"
          disabled={disabled}
          onClick={() => setParties((prev) => [...prev, newParty(prev.length)])}
        >
          <Plus className="h-4 w-4" />
          Add party
        </Button>
      ) : null}
    </div>
  );
}

function IconBtn({
  label,
  onClick,
  disabled,
  className,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "flex h-7 w-7 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-surface-raised hover:text-foreground disabled:opacity-30",
        className,
      )}
    >
      {children}
    </button>
  );
}

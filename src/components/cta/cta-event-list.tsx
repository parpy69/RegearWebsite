"use client";

import { useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarDays, Pencil, Plus, Trash2, UsersRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { CtaCountdown, CtaStartPreview } from "@/components/cta/cta-countdown";
import {
  MAX_PARTIES,
  PARTY_SIZE,
  type CtaEventSummary,
  type CtaPresetSummary,
} from "@/lib/cta-comp";

/** Fixed locale + UTC so server and client render the same text. */
function fmtUtc(iso: string, withTime = false): string {
  const s = new Date(iso).toLocaleString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
    timeZone: "UTC",
  });
  return withTime ? `${s} UTC` : s;
}

export function CtaEventList({
  events,
  presets: initialPresets,
  canEdit,
}: {
  events: CtaEventSummary[];
  presets: CtaPresetSummary[];
  canEdit: boolean;
}) {
  const router = useRouter();
  const confirm = useConfirm();
  const [title, setTitle] = useState("");
  const [startsAt, setStartsAt] = useState("");
  const [presets, setPresets] = useState(initialPresets);
  /** `blank:<n>` for an empty n-party comp, otherwise a preset id. */
  const [comp, setComp] = useState("blank:1");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [presetError, setPresetError] = useState<string | null>(null);

  /** Resolves true when saved, so the chip knows whether to close its input. */
  async function renamePreset(preset: CtaPresetSummary, name: string) {
    const trimmed = name.trim();
    if (!trimmed || trimmed === preset.name) return true;
    setPresetError(null);
    const res = await fetch(`/api/cta/presets/${preset.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: trimmed }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      setPresetError(body?.error?.message ?? "Could not rename preset.");
      return false;
    }
    if (body.presets) setPresets(body.presets);
    return true;
  }

  const deletePreset = (preset: CtaPresetSummary) =>
    confirm.ask({
      title: `Delete "${preset.name}"?`,
      message: "CTAs already made from it keep their comp.",
      confirmLabel: "Delete",
      onConfirm: async () => {
        const res = await fetch(`/api/cta/presets/${preset.id}`, {
          method: "DELETE",
        });
        const body = await res.json().catch(() => ({}));
        if (res.ok && body.presets) {
          setPresets(body.presets);
          if (comp === preset.id) setComp("blank:1");
        }
      },
    });

  async function onCreate(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!title.trim()) return;
    setBusy(true);
    setError(null);
    const res = await fetch("/api/cta", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        title,
        startsAt,
        ...(comp.startsWith("blank:")
          ? { partyCount: Number(comp.slice(6)) }
          : { presetId: comp }),
      }),
    });
    const body = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok || !body?.id) {
      setError(body?.error?.message ?? "Could not create the CTA.");
      return;
    }
    router.push(`/cta/${body.id}`);
  }

  return (
    <div className="space-y-6">
      {canEdit ? (
        <form
          onSubmit={onCreate}
          className="surface-panel grid gap-3 p-5 md:grid-cols-[1fr_14rem_14rem_auto] md:items-end"
        >
          <div className="space-y-1.5">
            <Label htmlFor="cta-title">New CTA</Label>
            <Input
              id="cta-title"
              value={title}
              maxLength={80}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Saturday ZvZ mass"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="cta-time" hint="Optional">
              Time
            </Label>
            <Input
              id="cta-time"
              value={startsAt}
              maxLength={60}
              onChange={(e) => setStartsAt(e.target.value)}
              placeholder="Sat 18:00 UTC"
            />
            <CtaStartPreview text={startsAt} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="cta-preset">Comp</Label>
            <select
              id="cta-preset"
              value={comp}
              onChange={(e) => setComp(e.target.value)}
              className="h-10 w-full rounded-md border border-input bg-surface/70 px-3 text-sm text-foreground"
            >
              <optgroup label="Blank">
                {Array.from({ length: MAX_PARTIES }, (_, i) => i + 1).map(
                  (n) => (
                    <option key={n} value={`blank:${n}`}>
                      Blank · {n} {n === 1 ? "party" : "parties"} (
                      {n * PARTY_SIZE})
                    </option>
                  ),
                )}
              </optgroup>
              {presets.length > 0 ? (
                <optgroup label="Presets">
                  {presets.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} · {p.partyCount}{" "}
                      {p.partyCount === 1 ? "party" : "parties"}
                    </option>
                  ))}
                </optgroup>
              ) : null}
            </select>
          </div>
          <Button type="submit" loading={busy} disabled={!title.trim()}>
            <Plus className="h-4 w-4" />
            Create
          </Button>
          {error ? (
            <p className="text-sm text-destructive md:col-span-4">{error}</p>
          ) : null}
        </form>
      ) : null}

      {canEdit ? (
        <div className="surface-panel space-y-3 p-5">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="font-display text-lg font-semibold text-foreground">
              Presets
            </h2>
            <span className="text-xs text-muted-foreground">
              Save one from any CTA via Edit comp → Save as preset
            </span>
          </div>
          {presets.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No presets yet. Build a comp (e.g. Full Brawl, ZvZ) and save it.
            </p>
          ) : (
            <ul className="flex flex-wrap gap-2">
              {presets.map((p) => (
                <PresetChip
                  key={p.id}
                  preset={p}
                  onRename={(name) => renamePreset(p, name)}
                  onDelete={() => deletePreset(p)}
                />
              ))}
            </ul>
          )}
          {presetError ? (
            <p className="text-sm text-destructive">{presetError}</p>
          ) : null}
        </div>
      ) : null}

      {events.length === 0 ? (
        <div className="surface-panel px-5 py-10 text-center text-sm text-muted-foreground">
          No CTAs yet.
        </div>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {events.map((ev) => (
            <li key={ev.id}>
              <Link
                href={`/cta/${ev.id}`}
                className="surface-panel flex h-full flex-col gap-2 p-5 transition-colors hover:border-primary/50"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="font-display text-lg font-semibold text-foreground">
                    {ev.title}
                  </span>
                  <Badge tone={ev.signupsOpen ? "success" : "muted"}>
                    {ev.endedAt ? "Ended" : ev.signupsOpen ? "Open" : "Closed"}
                  </Badge>
                </div>
                <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
                  {ev.startsAt ? (
                    <span className="font-semibold text-foreground">
                      {ev.startsAt}
                    </span>
                  ) : null}
                  <span
                    className="inline-flex items-center gap-1 text-muted-foreground"
                    title={`Created ${fmtUtc(ev.createdAt, true)}`}
                  >
                    <CalendarDays className="h-3.5 w-3.5" />
                    {fmtUtc(ev.startTime ?? ev.createdAt)}
                  </span>
                </span>
                <CtaCountdown
                  startTime={ev.startTime}
                  endedAt={ev.endedAt}
                  className="w-fit"
                />

                <span className="mt-auto inline-flex items-center gap-1.5 text-sm text-foreground">
                  <UsersRound className="h-4 w-4 text-primary" />
                  {ev.signupCount} signed up · {ev.placedCount} / {ev.slotCount}{" "}
                  placed
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {confirm.dialog}
    </div>
  );
}

function PresetChip({
  preset,
  onRename,
  onDelete,
}: {
  preset: CtaPresetSummary;
  onRename: (name: string) => Promise<boolean>;
  onDelete: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(preset.name);
  // Enter saves, then the input unmounts and blurs — don't save twice.
  const saving = useRef(false);
  const cancelled = useRef(false);

  async function save() {
    if (saving.current || cancelled.current) return;
    saving.current = true;
    const ok = await onRename(name);
    saving.current = false;
    if (ok) setEditing(false);
  }

  return (
    <li className="flex items-center gap-2 rounded-md border border-border bg-surface/50 py-1 pl-3 pr-1 text-sm">
      {editing ? (
        <input
          autoFocus
          value={name}
          maxLength={40}
          aria-label="Preset name"
          onChange={(e) => setName(e.target.value)}
          onFocus={(e) => e.currentTarget.select()}
          onBlur={() => void save()}
          onKeyDown={(e) => {
            if (e.key === "Enter") void save();
            if (e.key === "Escape") {
              cancelled.current = true;
              setEditing(false);
            }
          }}
          className="h-7 w-44 rounded border border-primary/50 bg-background px-2 font-medium text-foreground outline-none focus:ring-1 focus:ring-primary"
        />
      ) : (
        <button
          type="button"
          title="Rename"
          onClick={() => {
            cancelled.current = false;
            setName(preset.name);
            setEditing(true);
          }}
          className="group/name inline-flex items-center gap-1.5 font-medium text-foreground hover:text-primary"
        >
          {preset.name}
          <Pencil className="h-3 w-3 text-muted-foreground group-hover/name:text-primary" />
        </button>
      )}
      <span className="text-xs text-muted-foreground">
        {preset.partyCount} {preset.partyCount === 1 ? "party" : "parties"} ·{" "}
        {preset.slotCount} spots
      </span>
      <button
        type="button"
        aria-label={`Delete ${preset.name}`}
        onClick={onDelete}
        className="flex h-7 w-7 items-center justify-center rounded text-muted-foreground hover:text-destructive"
      >
        <Trash2 className="h-3.5 w-3.5" />
      </button>
    </li>
  );
}

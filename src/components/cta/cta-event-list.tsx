"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus, Trash2, UsersRound } from "lucide-react";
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
    router.push(`/comps/${body.id}`);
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
                <li
                  key={p.id}
                  className="flex items-center gap-2 rounded-md border border-border bg-surface/50 py-1 pl-3 pr-1 text-sm"
                >
                  <span className="font-medium text-foreground">{p.name}</span>
                  <span className="text-xs text-muted-foreground">
                    {p.partyCount} {p.partyCount === 1 ? "party" : "parties"} ·{" "}
                    {p.slotCount} spots
                  </span>
                  <button
                    type="button"
                    aria-label={`Delete ${p.name}`}
                    onClick={() => deletePreset(p)}
                    className="flex h-7 w-7 items-center justify-center rounded text-muted-foreground hover:text-destructive"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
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
                href={`/comps/${ev.id}`}
                className="surface-panel flex h-full flex-col gap-2 p-5 transition-colors hover:border-primary/50"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="font-display text-lg font-semibold text-foreground">
                    {ev.title}
                  </span>
                  <Badge tone={ev.signupsOpen ? "success" : "muted"}>
                    {ev.signupsOpen ? "Open" : "Closed"}
                  </Badge>
                </div>
                {ev.startsAt ? (
                  <span className="text-sm text-muted-foreground">
                    {ev.startsAt}
                  </span>
                ) : null}
                <CtaCountdown startTime={ev.startTime} className="w-fit" />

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

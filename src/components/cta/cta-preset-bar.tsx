"use client";

import { useEffect, useState } from "react";
import { Download, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useConfirm } from "@/components/ui/confirm-dialog";
import {
  cloneParties,
  type CompParty,
  type CtaPresetSummary,
} from "@/lib/cta-comp";

interface Props {
  parties: CompParty[];
  onLoad: (parties: CompParty[]) => void;
  disabled?: boolean;
}

/** Edit-mode toolbar: swap the draft to a preset, or save the draft as one. */
export function CtaPresetBar({ parties, onLoad, disabled }: Props) {
  const confirm = useConfirm();
  const [presets, setPresets] = useState<CtaPresetSummary[] | null>(null);
  const [loadId, setLoadId] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    void fetch("/api/cta/presets", { cache: "no-store" })
      .then((r) => r.json())
      .then((b) => setPresets(b.presets ?? []))
      .catch(() => setPresets([]));
  }, []);

  const load = () => {
    const preset = presets?.find((p) => p.id === loadId);
    if (!preset) return;
    confirm.ask({
      title: `Load "${preset.name}"?`,
      message:
        "Replaces every party on this draft. People signed up lose their spot when you save.",
      confirmLabel: "Load preset",
      tone: "primary",
      onConfirm: async () => {
        const res = await fetch(`/api/cta/presets/${preset.id}`, {
          cache: "no-store",
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok || !body.parties) {
          setNote({
            ok: false,
            text: body?.error?.message ?? "Could not load preset.",
          });
          return;
        }
        onLoad(cloneParties(body.parties as CompParty[]));
        setName(preset.name);
        setNote({
          ok: true,
          text: `Loaded ${preset.name}. Save comp to apply.`,
        });
      },
    });
  };

  const save = async () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const run = async () => {
      setBusy(true);
      const res = await fetch("/api/cta/presets", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: trimmed, parties }),
      });
      const body = await res.json().catch(() => ({}));
      setBusy(false);
      if (!res.ok) {
        setNote({
          ok: false,
          text: body?.error?.message ?? "Could not save preset.",
        });
        return;
      }
      setPresets(body.presets ?? presets);
      setNote({ ok: true, text: `Saved preset "${trimmed}".` });
    };
    const exists = presets?.some(
      (p) => p.name.toLowerCase() === trimmed.toLowerCase(),
    );
    if (!exists) return run();
    confirm.ask({
      title: `Overwrite "${trimmed}"?`,
      message:
        "The preset gets this draft's parties. Existing CTAs aren't changed.",
      confirmLabel: "Overwrite",
      tone: "primary",
      onConfirm: run,
    });
  };

  const off = disabled || busy;

  return (
    <div className="surface-panel flex flex-wrap items-center gap-3 p-4">
      <span className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
        Presets
      </span>
      <div className="flex items-center gap-2">
        <select
          value={loadId}
          disabled={off || !presets?.length}
          onChange={(e) => setLoadId(e.target.value)}
          className="h-9 rounded-md border border-input bg-surface/70 px-2 text-sm text-foreground"
        >
          <option value="">
            {presets === null
              ? "Loading…"
              : presets.length
                ? "Pick a preset"
                : "No presets yet"}
          </option>
          {presets?.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <Button
          size="sm"
          variant="secondary"
          disabled={off || !loadId}
          onClick={load}
        >
          <Download className="h-3.5 w-3.5" />
          Load
        </Button>
      </div>
      <div className="ml-auto flex items-center gap-2">
        <Input
          value={name}
          maxLength={40}
          disabled={off}
          onChange={(e) => setName(e.target.value)}
          placeholder="Full Brawl, ZvZ…"
          className="h-9 w-44"
        />
        <Button
          size="sm"
          disabled={off || !name.trim() || parties.length === 0}
          loading={busy}
          onClick={() => void save()}
        >
          <Save className="h-3.5 w-3.5" />
          Save as preset
        </Button>
      </div>
      {note ? (
        <p
          className={
            note.ok
              ? "w-full text-xs text-success"
              : "w-full text-xs text-destructive"
          }
        >
          {note.text}
        </p>
      ) : null}
      {confirm.dialog}
    </div>
  );
}

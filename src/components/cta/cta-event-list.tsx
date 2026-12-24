"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CalendarDays,
  ChevronRight,
  Pencil,
  Plus,
  Trash2,
  UsersRound,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { CtaCountdownBlock, CtaStartPreview } from "@/components/cta/cta-countdown";
import {
  MAX_PARTIES,
  PARTY_SIZE,
  isCtaPast,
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
  events: initialEvents,
  hasMore: initialHasMore,
  serverNow,
  presets: initialPresets,
  canEdit,
}: {
  events: CtaEventSummary[];
  hasMore: boolean;
  /** Same clock on server and first client render, so the split can't mismatch. */
  serverNow: number;
  presets: CtaPresetSummary[];
  canEdit: boolean;
}) {
  const router = useRouter();
  const confirm = useConfirm();
  const [events, setEvents] = useState(initialEvents);
  const [hasMore, setHasMore] = useState(initialHasMore);
  const [pastOpen, setPastOpen] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [now, setNow] = useState(serverNow);

  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);

  const { active, past, pastByMonth } = useMemo(() => {
    const active: CtaEventSummary[] = [];
    const past: CtaEventSummary[] = [];
    for (const ev of events) (isCtaPast(ev, now) ? past : active).push(ev);
    // Soonest first; no time set goes last.
    active.sort(
      (a, b) =>
        (a.startTime ? Date.parse(a.startTime) : Infinity) -
          (b.startTime ? Date.parse(b.startTime) : Infinity) ||
        b.createdAt.localeCompare(a.createdAt),
    );
    past.sort((a, b) => ctaDay(b).localeCompare(ctaDay(a)));
    const months = new Map<string, CtaEventSummary[]>();
    for (const ev of past) {
      const key = new Date(ctaDay(ev)).toLocaleString("en-GB", {
        month: "long",
        year: "numeric",
        timeZone: "UTC",
      });
      months.set(key, [...(months.get(key) ?? []), ev]);
    }
    return { active, past, pastByMonth: [...months] };
  }, [events, now]);

  async function loadMore() {
    const oldest = events.reduce<string | null>(
      (min, ev) => (!min || ev.createdAt < min ? ev.createdAt : min),
      null,
    );
    if (!oldest) return;
    setLoadingMore(true);
    setLoadError(null);
    try {
      const res = await fetch(`/api/cta?before=${encodeURIComponent(oldest)}`, {
        cache: "no-store",
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !Array.isArray(body.events)) {
        setLoadError(body?.error?.message ?? "Could not load older CTAs.");
        return;
      }
      setEvents((prev) => {
        const seen = new Set(prev.map((e) => e.id));
        return [
          ...prev,
          ...(body.events as CtaEventSummary[]).filter((e) => !seen.has(e.id)),
        ];
      });
      setHasMore(Boolean(body.hasMore));
    } catch {
      setLoadError("Could not load older CTAs.");
    } finally {
      setLoadingMore(false);
    }
  }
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
      <section className="space-y-3">
        <h2 className="font-display text-lg font-semibold text-foreground">Upcoming</h2>
      {active.length === 0 ? (
        <div className="surface-panel px-5 py-4 text-center text-sm text-muted-foreground">
          {events.length === 0 ? "No CTAs yet." : "No upcoming CTAs."}
        </div>
      ) : (
        <ul className={GRID}>
          {active.map((ev) => (
            <EventCard key={ev.id} ev={ev} />
          ))}
        </ul>
      )}
      </section>

      {canEdit ? (
        <section className="space-y-3">
        <h2 className="font-display text-lg font-semibold text-foreground">New CTA</h2>
        <form
          onSubmit={onCreate}
          className="surface-panel grid gap-3 p-5 md:grid-cols-[1fr_14rem_14rem_auto] md:items-end"
        >
          <div className="space-y-1.5">
            <Label htmlFor="cta-title">Name</Label>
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
        </section>
      ) : null}

      {canEdit ? (
        <section className="space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <h2 className="font-display text-lg font-semibold text-foreground">
              Presets
              {presets.length > 0 ? (
                <span className="ml-2 text-sm font-normal text-muted-foreground">
                  {presets.length}
                </span>
              ) : null}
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
            <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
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
        </section>
      ) : null}

      {past.length > 0 || hasMore ? (
        <section className="space-y-4">
          <button
            type="button"
            onClick={() => setPastOpen((v) => !v)}
            aria-expanded={pastOpen}
            className="flex w-full items-center gap-2 border-b border-border pb-2 text-left font-display text-lg font-semibold text-foreground"
          >
            <ChevronRight
              className={cn(
                "h-4 w-4 text-muted-foreground transition-transform",
                pastOpen && "rotate-90",
              )}
            />
            Past CTAs
            <span className="text-sm font-normal text-muted-foreground">
              {past.length}
              {hasMore ? "+" : ""}
            </span>
          </button>

          {pastOpen ? (
            <>
              {pastByMonth.map(([month, list]) => (
                <div key={month} className="space-y-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    {month} · {list.length}
                  </h3>
                  <ul className={GRID}>
                    {list.map((ev) => (
                      <EventCard key={ev.id} ev={ev} />
                    ))}
                  </ul>
                </div>
              ))}
              {hasMore ? (
                <div className="flex flex-col items-center gap-1">
                  <Button
                    variant="secondary"
                    size="sm"
                    loading={loadingMore}
                    onClick={() => void loadMore()}
                  >
                    Load older CTAs
                  </Button>
                  {loadError ? (
                    <p className="text-xs text-destructive">{loadError}</p>
                  ) : null}
                </div>
              ) : null}
            </>
          ) : null}
        </section>
      ) : null}
      {confirm.dialog}
    </div>
  );
}

const GRID = "grid gap-3 md:grid-cols-2 xl:grid-cols-3";

/** The day the CTA ran (its start), else the day it was made. */
const ctaDay = (ev: CtaEventSummary) => ev.startTime ?? ev.createdAt;

function EventCard({ ev }: { ev: CtaEventSummary }) {
  const pct =
    ev.slotCount > 0
      ? Math.min(100, Math.round((ev.placedCount / ev.slotCount) * 100))
      : 0;
  return (
    <li>
      <Link
        href={`/cta/${ev.id}`}
        className="surface-panel flex h-full overflow-hidden transition-colors hover:border-primary/50"
      >
        <CtaCountdownBlock startTime={ev.startTime} endedAt={ev.endedAt} />
        <div className="flex min-w-0 flex-1 flex-col gap-1.5 px-3 py-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate font-display text-sm font-semibold text-foreground">
              {ev.title}
            </span>
            <Badge tone={ev.signupsOpen ? "success" : "muted"}>
              {ev.endedAt ? "Ended" : ev.signupsOpen ? "Open" : "Closed"}
            </Badge>
          </div>
          <span
            className="flex items-center gap-1.5 text-xs text-muted-foreground"
            title={`Created ${fmtUtc(ev.createdAt, true)}`}
          >
            {ev.startsAt ? (
              <span className="font-semibold text-foreground">{ev.startsAt}</span>
            ) : null}
            <CalendarDays className="h-3 w-3" />
            {fmtUtc(ctaDay(ev))}
          </span>
          <div className="h-1.5 overflow-hidden rounded-full bg-border/60">
            <div className="h-full bg-primary/60" style={{ width: `${pct}%` }} />
          </div>
          <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <UsersRound className="h-3.5 w-3.5 text-primary" />
            <span className="font-semibold text-foreground">
              {ev.placedCount} / {ev.slotCount}
            </span>
            placed · {ev.signupCount} signed up
          </span>
        </div>
      </Link>
    </li>
  );
}

/** Preset size at a glance: one pastel per party count. */
const PARTY_TONE: Record<number, string> = {
  1: "bg-[#E2E0D8] text-[#444441] dark:bg-[#343942] dark:text-[#d3d6db]",
  2: "bg-[#CFE0FA] text-[#0C447C] dark:bg-[#24406b] dark:text-[#bcd6fb]",
  3: "bg-[#FAE0BB] text-[#633806] dark:bg-[#5e4220] dark:text-[#fad9a8]",
  4: "bg-[#D3EBB8] text-[#27500A] dark:bg-[#29523a] dark:text-[#c2ebc9]",
};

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
    <li className="rounded-xl border border-border bg-surface py-2 pl-3.5 pr-2 text-sm">
      <div className="flex h-7 items-center justify-between gap-2">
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
          className="h-7 min-w-0 flex-1 rounded border border-primary/50 bg-background px-2 font-medium text-foreground outline-none focus:ring-1 focus:ring-primary"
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
          className="group/name inline-flex min-w-0 items-center gap-1.5 font-semibold text-foreground hover:text-primary"
        >
          <span className="truncate">{preset.name}</span>
          <Pencil className="h-3 w-3 shrink-0 text-muted-foreground group-hover/name:text-primary" />
        </button>
      )}
      <button
        type="button"
        aria-label={`Delete ${preset.name}`}
        onClick={onDelete}
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded text-muted-foreground hover:text-destructive"
      >
        <Trash2 className="h-3.5 w-3.5" />
      </button>
      </div>
      <p className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
        <span
          className={cn(
            "rounded-full px-2 py-px font-semibold",
            PARTY_TONE[preset.partyCount] ?? PARTY_TONE[1],
          )}
        >
          {preset.partyCount} {preset.partyCount === 1 ? "party" : "parties"}
        </span>
        {preset.slotCount} spots
      </p>
    </li>
  );
}

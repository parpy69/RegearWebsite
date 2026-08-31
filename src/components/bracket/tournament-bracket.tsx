"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Gift, ScrollText, Trophy } from "lucide-react";
import { PageHeader } from "@/components/ui/container";
import { cn } from "@/lib/utils";
import {
  BRACKET_SIZES,
  championName,
  hasLosersBracket,
  loserMatchKey,
  matchKey,
  matchWinner,
  matchesInRound,
  normalizeBracket,
  rebuildBracket,
  roundCount,
  roundFormat,
  roundLabel,
  runnerUpName,
  seedBracket,
  thirdPlaceName,
  winsNeededForKey,
  type BracketMatch,
  type BracketSize,
  type BracketState,
  type Side,
} from "@/lib/bracket";

const DRAG_MIME = "application/x-oc-team";
const LIVE_MS = 1500;
const LIVE_CH = "oc-bracket";

function sameBracket(a: BracketState, b: BracketState): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

interface Props {
  initial: BracketState;
  canEdit: boolean;
}

export function TournamentBracket({ initial, canEdit }: Props) {
  const [state, setState] = useState<BracketState>(initial);
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error">(
    "idle",
  );
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const skipPersist = useRef(true);
  const dirty = useRef(false);
  const editGen = useRef(0);
  const stateRef = useRef(state);
  const lastAt = useRef<string | null>(null);
  stateRef.current = state;

  const applyRemote = useCallback((next: BracketState, updatedAt?: string | null) => {
    if (dirty.current) return;
    if (updatedAt && lastAt.current && updatedAt < lastAt.current) return;
    const local = stateRef.current;
    const merged: BracketState = {
      ...next,
      prizePool: local.prizePool,
      rules: local.rules,
    };
    if (sameBracket(merged, local)) {
      if (updatedAt) lastAt.current = updatedAt;
      return;
    }
    if (updatedAt) lastAt.current = updatedAt;
    skipPersist.current = true;
    setState(merged);
  }, []);

  const persist = useCallback(async (next: BracketState) => {
    const mine = editGen.current;
    setStatus("saving");
    setError(null);
    const res = await fetch("/api/bracket", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        title: next.title,
        size: next.size,
        matches: next.matches,
        prizePool: next.prizePool,
        rules: next.rules,
      }),
      cache: "no-store",
      credentials: "same-origin",
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      setError(body?.error?.message ?? "Could not save bracket.");
      setStatus("error");
      return;
    }
    const body = (await res.json().catch(() => ({}))) as {
      bracket?: BracketState;
      updatedAt?: string | null;
    };
    if (mine === editGen.current) dirty.current = false;
    if (body.updatedAt) lastAt.current = body.updatedAt;
    setStatus("saved");
    try {
      const ch = new BroadcastChannel(LIVE_CH);
      ch.postMessage({
        bracket: body.bracket ?? next,
        updatedAt: body.updatedAt ?? null,
      });
      ch.close();
    } catch {
      /* Safari private / unsupported */
    }
  }, []);

  useEffect(() => {
    if (skipPersist.current) {
      skipPersist.current = false;
      return;
    }
    if (!canEdit) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void persist(state), 450);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [state, canEdit, persist]);

  const pull = useCallback(async () => {
    if (dirty.current) return;
    try {
      const res = await fetch("/api/bracket", {
        cache: "no-store",
        credentials: "same-origin",
      });
      if (!res.ok) return;
      const body = (await res.json()) as {
        bracket?: BracketState;
        updatedAt?: string | null;
        data?: { bracket?: BracketState; updatedAt?: string | null };
      };
      const raw = body.bracket ?? body.data?.bracket;
      if (!raw) return;
      applyRemote(
        normalizeBracket(raw),
        body.updatedAt ?? body.data?.updatedAt ?? null,
      );
    } catch {
      /* ignore blips */
    }
  }, [applyRemote]);

  useEffect(() => {
    void pull();
    const id = window.setInterval(() => void pull(), LIVE_MS);
    const onVis = () => {
      if (document.visibilityState === "visible") void pull();
    };
    window.addEventListener("focus", onVis);
    document.addEventListener("visibilitychange", onVis);

    let ch: BroadcastChannel | null = null;
    try {
      ch = new BroadcastChannel(LIVE_CH);
      ch.onmessage = (e) => {
        const msg = e.data as {
          bracket?: BracketState;
          updatedAt?: string | null;
        } | null;
        if (!msg?.bracket) return;
        applyRemote(normalizeBracket(msg.bracket), msg.updatedAt);
      };
    } catch {
      /* ignore */
    }

    return () => {
      window.clearInterval(id);
      window.removeEventListener("focus", onVis);
      document.removeEventListener("visibilitychange", onVis);
      ch?.close();
    };
  }, [pull, applyRemote]);

  function patch(updater: (prev: BracketState) => BracketState) {
    if (!canEdit) return;
    editGen.current += 1;
    dirty.current = true;
    setState(updater);
    setStatus("idle");
  }

  function setMatch(key: string, next: Partial<BracketMatch>) {
    patch((prev) =>
      seedBracket({
        ...prev,
        matches: {
          ...prev.matches,
          [key]: { ...prev.matches[key], ...next },
        },
      }),
    );
  }

  function onSize(size: BracketSize) {
    patch((prev) => rebuildBracket(prev, size));
  }

  const rounds = roundCount(state.size);
  const champ = championName(state);
  const runner = runnerUpName(state);
  const third = thirdPlaceName(state);
  const showLosers = hasLosersBracket(state.size);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Tournament"
        title={
          canEdit ? (
            <input
              value={state.title}
              onChange={(e) =>
                patch((p) => ({ ...p, title: e.target.value }))
              }
              className="w-full max-w-xl bg-transparent font-display text-3xl font-bold tracking-tight text-foreground outline-none focus:border-b focus:border-primary sm:text-4xl"
              maxLength={80}
            />
          ) : (
            state.title
          )
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {canEdit ? (
              <>
                <label className="inline-flex items-center gap-2 text-xs text-muted-foreground">
                  Size
                  <select
                    value={state.size}
                    onChange={(e) => onSize(Number(e.target.value) as BracketSize)}
                    className="h-9 rounded-md border border-border bg-surface/70 px-2 text-xs font-semibold uppercase tracking-wider text-foreground"
                  >
                    {BRACKET_SIZES.map((n) => (
                      <option key={n} value={n}>
                        {n} teams
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  onClick={() => patch((p) => rebuildBracket(p))}
                  className="inline-flex h-9 items-center rounded-md border border-border bg-surface/70 px-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
                >
                  Reset
                </button>
              </>
            ) : null}
            <span className="text-xs text-muted-foreground">
              {canEdit
                ? status === "saving"
                  ? "Saving…"
                  : status === "saved"
                    ? "Saved"
                    : status === "error"
                      ? error
                      : "Admin edit"
                : "View only"}
            </span>
          </div>
        }
      />

      <div className="relative overflow-x-auto pb-14">
        <div className="mb-4 flex items-end justify-end gap-2 pr-1">
          <p className="font-display text-lg font-bold uppercase tracking-[0.2em] text-foreground">
            Winners bracket
          </p>
          <span className="mb-0.5 h-8 w-1.5 bg-primary" aria-hidden />
        </div>

        <div
          className="flex min-w-max items-stretch gap-8 md:gap-12"
          style={{ minHeight: state.size >= 16 ? 720 : state.size >= 8 ? 520 : 280 }}
        >
          {Array.from({ length: rounds }, (_, round) => (
            <RoundColumn
              key={round}
              label={roundLabel(state.size, round)}
              size={state.size}
              round={round}
              state={state}
              canEdit={canEdit}
              secondPlace={round === rounds - 1 ? runner : undefined}
              onChange={setMatch}
            />
          ))}

          <div className="flex w-56 shrink-0 flex-col">
            <ColumnHead label="Champion" />
            <div className="flex flex-1 flex-col justify-around">
              <div className="relative">
                <div
                  className={cn(
                    "flex min-h-[4.5rem] items-center rounded-md border bg-surface/40 px-3",
                    champ ? "border-emerald-500/50" : "border-border/70",
                  )}
                >
                  <div
                    className={cn(
                      "flex items-center gap-2",
                      champ ? "text-foreground" : "text-muted-foreground",
                    )}
                  >
                    <span
                      className={cn(
                        "h-8 w-1 shrink-0 rounded-sm",
                        champ ? "bg-emerald-500" : "bg-border",
                      )}
                    />
                    <span className="font-display text-sm font-bold uppercase tracking-wider">
                      {champ || "TBD"}
                    </span>
                  </div>
                </div>
                <Trophy
                  className={cn(
                    "pointer-events-none absolute left-1/2 top-full mt-4 h-8 w-8 -translate-x-1/2",
                    champ ? "text-primary" : "text-muted-foreground/40",
                  )}
                  aria-hidden
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {showLosers ? (
        <div className="relative overflow-x-auto rounded-md border border-amber-500/30 bg-amber-500/[0.06] px-4 py-5 pb-14">
          <div className="mb-1 flex items-end justify-end gap-2 pr-1">
            <p className="font-display text-lg font-bold uppercase tracking-[0.2em] text-amber-200">
              Losers bracket
            </p>
            <span className="mb-0.5 h-8 w-1.5 bg-amber-400" aria-hidden />
          </div>
          <p className="mb-5 text-right text-[0.65rem] font-semibold uppercase tracking-[0.18em] text-amber-200/55">
            QF + SF losers · winner takes 3rd
          </p>

          <div
            className="flex min-w-max items-stretch gap-8 md:gap-12"
            style={{ minHeight: 280 }}
          >
            <MatchColumn
              label="QF losers"
              note="1 Round"
              keys={[loserMatchKey(0, 0), loserMatchKey(0, 1)]}
              state={state}
              canEdit={canEdit}
              lockedNames
              tone="losers"
              onChange={setMatch}
            />
            <MatchColumn
              label="SF drop-in"
              note="1 Round"
              keys={[loserMatchKey(1, 0), loserMatchKey(1, 1)]}
              state={state}
              canEdit={canEdit}
              lockedNames
              tone="losers"
              onChange={setMatch}
            />
            <MatchColumn
              label="Losers finals"
              note="Best of 3"
              keys={[loserMatchKey(2, 0)]}
              state={state}
              canEdit={canEdit}
              lockedNames
              tone="losers"
              onChange={setMatch}
            />
            <div className="flex w-56 shrink-0 flex-col">
              <ColumnHead label="3rd place" tone="losers" />
              <div className="flex flex-1 flex-col justify-around">
                <div className="relative">
                  <div
                    className={cn(
                      "flex min-h-[4.5rem] items-center rounded-md border bg-surface/40 px-3",
                      third ? "border-[#cd7f32]/70" : "border-border/70",
                    )}
                  >
                    <div
                      className={cn(
                        "flex items-center gap-2",
                        third ? "text-foreground" : "text-muted-foreground",
                      )}
                    >
                      <span
                        className={cn(
                          "h-8 w-1 shrink-0 rounded-sm",
                          third ? "bg-[#cd7f32]" : "bg-border",
                        )}
                      />
                      <span className="font-display text-sm font-bold uppercase tracking-wider">
                        {third || "TBD"}
                      </span>
                    </div>
                  </div>
                  <Trophy
                    className={cn(
                      "pointer-events-none absolute left-1/2 top-full mt-4 h-8 w-8 -translate-x-1/2",
                      third ? "text-[#cd7f32]" : "text-muted-foreground/40",
                    )}
                    aria-hidden
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-2">
        <InfoCard
          icon={Gift}
          title="Prize pool"
          value={state.prizePool}
          canEdit={canEdit}
          placeholder={"1st — …\n2nd — …\n3rd — …"}
          onChange={(prizePool) => patch((p) => ({ ...p, prizePool }))}
        />
        <InfoCard
          icon={ScrollText}
          title="Rules"
          value={state.rules}
          canEdit={canEdit}
          placeholder="Match format, no-shows, disputes…"
          onChange={(rules) => patch((p) => ({ ...p, rules }))}
        />
      </div>
    </div>
  );
}

function InfoCard({
  icon: Icon,
  title,
  value,
  canEdit,
  placeholder,
  onChange,
}: {
  icon: typeof Gift;
  title: string;
  value: string;
  canEdit: boolean;
  placeholder: string;
  onChange: (v: string) => void;
}) {
  return (
    <section className="rounded-md border border-border/70 bg-surface/40 p-5">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Icon className="h-4 w-4 text-primary" aria-hidden />
          <h2 className="font-display text-sm font-bold uppercase tracking-[0.2em] text-foreground">
            {title}
          </h2>
        </div>
        <span className="h-5 w-1 bg-primary" aria-hidden />
      </div>
      {canEdit ? (
        <textarea
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          rows={6}
          className="w-full resize-y rounded-md border border-border/60 bg-background/40 px-3 py-2.5 font-mono text-sm leading-relaxed text-foreground outline-none placeholder:text-muted-foreground/50 focus:border-primary/50"
        />
      ) : (
        <p className="whitespace-pre-wrap text-sm leading-relaxed text-muted-foreground">
          {value.trim() || "TBD"}
        </p>
      )}
    </section>
  );
}

function RoundColumn({
  label,
  size,
  round,
  state,
  canEdit,
  secondPlace,
  onChange,
}: {
  label: string;
  size: BracketSize;
  round: number;
  state: BracketState;
  canEdit: boolean;
  secondPlace?: string;
  onChange: (key: string, next: Partial<BracketMatch>) => void;
}) {
  const n = matchesInRound(size, round);
  const keys = Array.from({ length: n }, (_, slot) => matchKey(round, slot));
  return (
    <MatchColumn
      label={label}
      note={roundFormat(size, round)}
      keys={keys}
      state={state}
      canEdit={canEdit}
      seedRound={round === 0}
      secondPlace={secondPlace}
      onChange={onChange}
    />
  );
}

function ColumnHead({
  label,
  note,
  tone = "winners",
}: {
  label: string;
  note?: string;
  tone?: "winners" | "losers";
}) {
  return (
    <div className="mb-3">
      <p
        className={cn(
          "text-[0.65rem] font-semibold uppercase tracking-[0.2em]",
          tone === "losers" ? "text-amber-200/70" : "text-muted-foreground",
        )}
      >
        {label}
      </p>
      <p
        className={cn(
          "mt-0.5 text-[0.6rem] font-medium uppercase tracking-[0.16em]",
          tone === "losers" ? "text-amber-200/45" : "text-muted-foreground/65",
          !note && "invisible",
        )}
      >
        {note || "1 Round"}
      </p>
    </div>
  );
}

function MatchColumn({
  label,
  note,
  keys,
  state,
  canEdit,
  seedRound = false,
  lockedNames = false,
  tone = "winners",
  secondPlace,
  onChange,
}: {
  label: string;
  note?: string;
  keys: string[];
  state: BracketState;
  canEdit: boolean;
  seedRound?: boolean;
  lockedNames?: boolean;
  tone?: "winners" | "losers";
  secondPlace?: string;
  onChange: (key: string, next: Partial<BracketMatch>) => void;
}) {
  return (
    <div className="flex w-56 shrink-0 flex-col">
      <ColumnHead label={label} note={note} tone={tone} />
      <div className="flex flex-1 flex-col justify-around gap-6">
        {keys.map((key) => {
          const match = state.matches[key];
          if (!match) return null;
          return (
            <div key={key} className="relative">
              <MatchCard
                matchKey={key}
                match={match}
                canEdit={canEdit}
                seedRound={seedRound}
                lockedNames={lockedNames}
                tone={tone}
                winsNeed={winsNeededForKey(state.size, key)}
                onChange={(next) => onChange(key, next)}
              />
              {secondPlace !== undefined ? (
                <div className="pointer-events-none absolute left-0 right-0 top-full mt-5 flex flex-col items-center">
                  <p className="mb-2 text-[0.6rem] font-semibold uppercase tracking-[0.18em] text-slate-400">
                    2nd place
                  </p>
                  <div
                    className={cn(
                      "flex w-full min-h-[3.25rem] items-center rounded-md border bg-surface/40 px-3",
                      secondPlace
                        ? "border-slate-400/50"
                        : "border-border/70",
                    )}
                  >
                    <div
                      className={cn(
                        "flex items-center gap-2",
                        secondPlace
                          ? "text-foreground"
                          : "text-muted-foreground",
                      )}
                    >
                      <span
                        className={cn(
                          "h-7 w-1 shrink-0 rounded-sm",
                          secondPlace ? "bg-slate-300" : "bg-border",
                        )}
                      />
                      <span className="font-display text-sm font-bold uppercase tracking-wider">
                        {secondPlace || "TBD"}
                      </span>
                    </div>
                  </div>
                  <Trophy
                    className={cn(
                      "mt-3 h-8 w-8",
                      secondPlace
                        ? "text-slate-300"
                        : "text-muted-foreground/40",
                    )}
                    aria-hidden
                  />
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function MatchCard({
  matchKey: key,
  match,
  canEdit,
  seedRound,
  lockedNames = false,
  tone = "winners",
  winsNeed = 1,
  onChange,
}: {
  matchKey: string;
  match: BracketMatch;
  canEdit: boolean;
  seedRound: boolean;
  lockedNames?: boolean;
  tone?: "winners" | "losers";
  winsNeed?: number;
  onChange: (next: Partial<BracketMatch>) => void;
}) {
  const winner = matchWinner(match, winsNeed);
  const allowDrop = canEdit && !seedRound && !lockedNames;
  return (
    <div
      className={cn(
        "relative rounded-md border bg-surface/40 p-1",
        tone === "losers" ? "border-amber-500/25" : "border-border/70",
      )}
    >
      <TeamRow
        side="A"
        name={match.teamA}
        score={match.scoreA}
        won={winner === "A"}
        lost={winner === "B"}
        canEdit={canEdit}
        nameEditable={canEdit && seedRound && !lockedNames}
        tone={tone}
        onName={(teamA) => onChange({ teamA })}
        onScore={(scoreA) => onChange({ scoreA })}
        onDropName={allowDrop ? (teamA) => onChange({ teamA }) : undefined}
      />
      <TeamRow
        side="B"
        name={match.teamB}
        score={match.scoreB}
        won={winner === "B"}
        lost={winner === "A"}
        canEdit={canEdit}
        nameEditable={canEdit && seedRound && !lockedNames}
        tone={tone}
        onName={(teamB) => onChange({ teamB })}
        onScore={(scoreB) => onChange({ scoreB })}
        onDropName={allowDrop ? (teamB) => onChange({ teamB }) : undefined}
      />
      <span className="sr-only">{key}</span>
    </div>
  );
}

function TeamRow({
  name,
  score,
  won,
  lost,
  canEdit,
  nameEditable,
  tone = "winners",
  onName,
  onScore,
  onDropName,
}: {
  side: Side;
  name: string;
  score: number | null;
  won: boolean;
  lost: boolean;
  canEdit: boolean;
  nameEditable: boolean;
  tone?: "winners" | "losers";
  onName: (v: string) => void;
  onScore: (v: number | null) => void;
  onDropName?: (v: string) => void;
}) {
  const [over, setOver] = useState(false);
  const label = name.trim() || "TBD";
  const winBar = tone === "losers" ? "bg-amber-400" : "bg-emerald-500";
  const winBg = tone === "losers" ? "bg-amber-400/10" : "bg-emerald-500/10";

  return (
    <div
      className={cn(
        "flex items-stretch overflow-hidden rounded-sm",
        over && (tone === "losers" ? "ring-1 ring-amber-400" : "ring-1 ring-primary"),
      )}
      onDragOver={
        onDropName
          ? (e) => {
              e.preventDefault();
              setOver(true);
            }
          : undefined
      }
      onDragLeave={() => setOver(false)}
      onDrop={
        onDropName
          ? (e) => {
              e.preventDefault();
              setOver(false);
              const raw =
                e.dataTransfer.getData(DRAG_MIME) ||
                e.dataTransfer.getData("text/plain");
              if (raw.trim()) onDropName(raw.trim());
            }
          : undefined
      }
    >
      <span
        className={cn("w-1 shrink-0", won ? winBar : "bg-foreground/80")}
        aria-hidden
      />
      <div
        draggable={canEdit && Boolean(name.trim())}
        onDragStart={
          canEdit && name.trim()
            ? (e) => {
                e.dataTransfer.setData(DRAG_MIME, name.trim());
                e.dataTransfer.setData("text/plain", name.trim());
                e.dataTransfer.effectAllowed = "copy";
              }
            : undefined
        }
        className={cn(
          "flex min-w-0 flex-1 items-center px-2 py-1.5",
          won && winBg,
          lost && "opacity-50",
          canEdit && name.trim() && "cursor-grab active:cursor-grabbing",
        )}
      >
        {nameEditable ? (
          <input
            value={name}
            onChange={(e) => onName(e.target.value)}
            placeholder="Team name"
            className="w-full bg-transparent text-xs font-semibold uppercase tracking-wider text-foreground outline-none placeholder:text-muted-foreground/50"
            maxLength={48}
          />
        ) : (
          <span className="truncate text-xs font-semibold uppercase tracking-wider text-foreground">
            {label}
          </span>
        )}
      </div>
      {canEdit ? (
        <input
          type="number"
          min={0}
          max={99}
          value={score ?? ""}
          onChange={(e) => {
            const v = e.target.value;
            onScore(v === "" ? null : Math.min(99, Math.max(0, Number(v))));
          }}
          className="w-9 shrink-0 border-l border-border/60 bg-background/40 text-center font-mono text-xs tabular-nums text-foreground outline-none"
          aria-label="Score"
        />
      ) : (
        <span className="flex w-9 shrink-0 items-center justify-center border-l border-border/60 font-mono text-xs tabular-nums text-muted-foreground">
          {score ?? "–"}
        </span>
      )}
    </div>
  );
}

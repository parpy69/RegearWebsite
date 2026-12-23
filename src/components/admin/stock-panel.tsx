"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Trash2 } from "lucide-react";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { tierTagClassName } from "@/lib/item-chip-styles";
import type { StockOverview, StockPreview, StockRow } from "@/lib/stock";
import { cn } from "@/lib/utils";

const LOW = 20;
const GOOD = 50;

type Level = "below" | "low" | "mid" | "good";

function levelOf(left: number): Level {
  if (left < 0) return "below";
  if (left < LOW) return "low";
  return left < GOOD ? "mid" : "good";
}

const RED =
  "border-[#F2B8B8] bg-[#FCECEC] text-[#791F1F] dark:border-[#7d3a42] dark:bg-[#3a1c20] dark:text-[#fbc4c4]";
const AMBER =
  "border-[#F5CE98] bg-[#FDF1E1] text-[#633806] dark:border-[#7d5a2a] dark:bg-[#3a2a14] dark:text-[#fad9a8]";
const GREEN =
  "border-[#BFDDA0] bg-[#EBF5E1] text-[#27500A] dark:border-[#3b6b4a] dark:bg-[#1b3324] dark:text-[#c2ebc9]";

const LEVELS: Array<{ id: Level; label: string; card: string; badge: string }> = [
  {
    id: "below",
    label: "Below zero, recount",
    card: RED,
    badge: "bg-[#F7CFCF] text-[#791F1F] dark:bg-[#5e2a31] dark:text-[#fbc4c4]",
  },
  {
    id: "low",
    label: `Under ${LOW} left`,
    card: RED,
    badge: "bg-[#F7CFCF] text-[#791F1F] dark:bg-[#5e2a31] dark:text-[#fbc4c4]",
  },
  {
    id: "mid",
    label: `${LOW} to ${GOOD - 1} left`,
    card: AMBER,
    badge: "bg-[#FAE0BB] text-[#633806] dark:bg-[#5e4220] dark:text-[#fad9a8]",
  },
  {
    id: "good",
    label: `${GOOD} or more left`,
    card: GREEN,
    badge: "bg-[#D3EBB8] text-[#27500A] dark:bg-[#29523a] dark:text-[#c2ebc9]",
  },
];

const GROUPS: Array<{ id: string; label: string; match: (r: StockRow) => boolean }> = [
  { id: "all", label: "All", match: () => true },
  { id: "weapons", label: "Weapons", match: (r) => r.slot === "mainhand" },
  { id: "offhands", label: "Off-hands", match: (r) => r.slot === "offhand" },
  { id: "helmets", label: "Helmets", match: (r) => r.slot === "head" },
  { id: "armor", label: "Armor", match: (r) => r.slot === "chest" },
  { id: "shoes", label: "Shoes", match: (r) => r.slot === "shoes" },
];

const BUTTON =
  "inline-flex h-9 items-center gap-2 rounded-md border border-border bg-surface/70 px-3 text-sm font-medium text-foreground transition-colors hover:bg-surface-raised disabled:opacity-50";
const BUTTON_GREEN =
  "inline-flex h-9 items-center gap-2 rounded-md border border-[#BFDDA0] bg-[#D3EBB8] px-3 text-sm font-medium text-[#27500A] transition-opacity hover:opacity-80 disabled:opacity-50 dark:border-[#3b6b4a] dark:bg-[#29523a] dark:text-[#c2ebc9]";

const fmt = (n: number) => n.toLocaleString("en-US").replace("-", "−");
const signed = (n: number) => (n > 0 ? `+${fmt(n)}` : fmt(n));

/** Viewer's own time zone; UTC until mounted because the server can't know it. */
function LocalTime({ iso }: { iso: string }) {
  const opts: Intl.DateTimeFormatOptions = {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  };
  const [text, setText] = useState(
    `${new Date(iso).toLocaleString("en-US", { ...opts, timeZone: "UTC" })} UTC`,
  );
  useEffect(() => {
    setText(
      new Date(iso).toLocaleString("en-US", {
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      }),
    );
  }, [iso]);
  return <>{text}</>;
}

async function send(method: "POST" | "DELETE", body: unknown) {
  const res = await fetch("/api/admin/inventory", {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => null)) as {
    preview?: StockPreview;
    error?: { message?: string };
  } | null;
  if (!res.ok) throw new Error(data?.error?.message ?? "Something went wrong.");
  return data;
}

export function StockPanel({ stock }: { stock: StockOverview }) {
  const hasCount = stock.countedAt !== null;
  const [form, setForm] = useState<"COUNT" | "RESTOCK" | null>(
    hasCount ? null : "COUNT",
  );
  const [level, setLevel] = useState<Level | null>(null);
  const [group, setGroup] = useState("all");
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<string | null>(null);

  const totals = useMemo(() => {
    const t: Record<Level, number> = { below: 0, low: 0, mid: 0, good: 0 };
    for (const r of stock.rows) t[levelOf(r.left)] += 1;
    return t;
  }, [stock.rows]);

  const q = query.trim().toLowerCase();
  const match = GROUPS.find((g) => g.id === group)?.match ?? (() => true);
  const rows = stock.rows.filter(
    (r) =>
      match(r) &&
      (!level || levelOf(r.left) === level) &&
      (!q || r.name.toLowerCase().includes(q)),
  );
  const left = rows.reduce((n, r) => n + Math.max(0, r.left), 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {stock.countedAt ? (
            <>
              Last full count: <LocalTime iso={stock.countedAt} />
            </>
          ) : (
            "No full count yet. Paste one to start."
          )}
        </p>
        <div className="flex gap-2">
          <button
            type="button"
            className={BUTTON}
            aria-expanded={form === "COUNT"}
            onClick={() => setForm(form === "COUNT" ? null : "COUNT")}
          >
            New full count
          </button>
          <button
            type="button"
            className={BUTTON_GREEN}
            aria-expanded={form === "RESTOCK"}
            disabled={!hasCount}
            onClick={() => setForm(form === "RESTOCK" ? null : "RESTOCK")}
          >
            + Add restock
          </button>
        </div>
      </div>

      {form ? (
        <LogForm key={form} kind={form} onClose={() => setForm(null)} />
      ) : null}

      {hasCount ? (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {LEVELS.map((l) => (
              <button
                key={l.id}
                type="button"
                aria-pressed={level === l.id}
                onClick={() => setLevel(level === l.id ? null : l.id)}
                className={cn(
                  "rounded-xl border px-4 py-3 text-left transition-shadow",
                  l.card,
                  level === l.id && "ring-2 ring-current",
                )}
              >
                <span className="block text-xs font-semibold">{l.label}</span>
                <span className="font-display text-2xl font-semibold">
                  {totals[l.id]}
                </span>
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {GROUPS.map((g) => (
              <button
                key={g.id}
                type="button"
                aria-pressed={group === g.id}
                onClick={() => setGroup(g.id)}
                className={cn(
                  "rounded-md border px-3 py-1.5 text-sm transition-colors",
                  group === g.id
                    ? "border-amber-300/80 bg-amber-100/60 text-amber-900 dark:bg-amber-400/15 dark:text-amber-200"
                    : "border-border/70 text-muted-foreground hover:text-foreground",
                )}
              >
                {g.label}
              </button>
            ))}
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search item"
              aria-label="Search item"
              className="h-9 w-48 rounded-md border border-border bg-surface/70 px-3 text-sm"
            />
            <span className="ml-auto text-xs text-muted-foreground">
              {fmt(rows.length)} rows, {fmt(left)} pieces left
            </span>
          </div>

          <div className="overflow-x-auto rounded-xl border border-border bg-surface">
            <table className="w-full min-w-[36rem] text-sm tabular-nums">
              <thead>
                <tr className="text-xs text-muted-foreground">
                  <th className="px-4 py-2.5 text-left font-semibold">Item</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Last count</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Restocked</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Dropped</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Left</th>
                  <th className="px-4 py-2.5" />
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const key = `${r.itemId}#${r.tier}`;
                  const badge = LEVELS.find((l) => l.id === levelOf(r.left))?.badge;
                  return (
                    <Fragment key={key}>
                      <tr className="border-t border-border/70">
                        <td className="px-4 py-1.5">
                          <span
                            className={cn(
                              "mr-2.5 inline-block w-8 rounded px-1 text-center text-[0.65rem] font-semibold leading-4",
                              tierTagClassName(r.tier),
                            )}
                          >
                            T{r.tier}
                          </span>
                          {r.name}
                        </td>
                        <td className="px-3 py-1.5 text-right">{fmt(r.counted)}</td>
                        <td className="px-3 py-1.5 text-right">
                          {r.added ? signed(r.added) : <Dash />}
                        </td>
                        <td className="px-3 py-1.5 text-right">
                          {r.dropped ? fmt(-r.dropped) : <Dash />}
                        </td>
                        <td className="px-3 py-1.5 text-right">
                          <span
                            className={cn(
                              "inline-block min-w-12 rounded-md px-2 py-0.5 text-center font-semibold",
                              badge,
                            )}
                          >
                            {fmt(r.left)}
                          </span>
                        </td>
                        <td className="px-4 py-1.5 text-right">
                          <button
                            type="button"
                            aria-expanded={editing === key}
                            aria-label={`Correct ${r.name} T${r.tier}`}
                            onClick={() => setEditing(editing === key ? null : key)}
                            className="text-xs text-muted-foreground underline-offset-2 hover:text-primary hover:underline"
                          >
                            Correct
                          </button>
                        </td>
                      </tr>
                      {editing === key ? (
                        <tr>
                          <td colSpan={6} className="px-4 pb-3 pt-1">
                            <CorrectForm row={r} onDone={() => setEditing(null)} />
                          </td>
                        </tr>
                      ) : null}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
            {rows.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-muted-foreground">
                Nothing matches these filters.
              </p>
            ) : null}
          </div>
        </>
      ) : null}

      {stock.logs.length > 0 ? <History logs={stock.logs} /> : null}
    </div>
  );
}

function Dash() {
  return <span className="text-muted-foreground">0</span>;
}

/** Type the real amount; the site works out the difference. */
function CorrectForm({ row, onDone }: { row: StockRow; onDone: () => void }) {
  const router = useRouter();
  const [value, setValue] = useState(String(Math.max(0, row.left)));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const actual = /^\d{1,5}$/.test(value.trim()) ? Number(value) : null;

  async function save() {
    if (actual === null || actual === row.left) return;
    setBusy(true);
    setError(null);
    try {
      await send("POST", {
        action: "adjust",
        itemId: row.itemId,
        tier: row.tier,
        amount: actual - row.left,
      });
      router.refresh();
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save.");
      setBusy(false);
    }
  }

  return (
    <form
      className="flex flex-wrap items-center gap-2 text-sm"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <label className="flex items-center gap-2">
        Actually left
        <input
          autoFocus
          inputMode="numeric"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          className="h-9 w-24 rounded-md border border-border bg-surface px-3 text-right"
        />
      </label>
      <button
        type="submit"
        className={BUTTON_GREEN}
        disabled={busy || actual === null || actual === row.left}
      >
        Save
      </button>
      <button type="button" className={BUTTON} onClick={onDone} disabled={busy}>
        Cancel
      </button>
      {error ? <span className="text-destructive">{error}</span> : null}
    </form>
  );
}

function LogForm({
  kind,
  onClose,
}: {
  kind: "COUNT" | "RESTOCK";
  onClose: () => void;
}) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [subtract, setSubtract] = useState(false);
  const [preview, setPreview] = useState<StockPreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isCount = kind === "COUNT";

  async function run(dryRun: boolean, subtractRemovals = subtract) {
    setBusy(true);
    setError(null);
    try {
      const data = await send("POST", {
        action: "log",
        kind,
        text,
        subtractRemovals,
        dryRun,
      });
      if (dryRun) {
        setPreview(data?.preview ?? null);
        setBusy(false);
      } else {
        router.refresh();
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't read that log.");
      setBusy(false);
    }
  }

  async function addFiles(files: FileList | null) {
    if (!files?.length) return;
    const texts = await Promise.all([...files].map((f) => f.text()));
    setText((t) => [t, ...texts].filter((x) => x.trim()).join("\n"));
    setPreview(null);
  }

  return (
    <section className="space-y-3 rounded-xl border border-border bg-surface p-4">
      <div>
        <h2 className="font-display text-lg font-semibold">
          {isCount ? "New full count" : "Add restock"}
        </h2>
        <p className="text-sm text-muted-foreground">
          {isCount
            ? "Put all regear items in the chest, copy the chest log and paste it here. It replaces the current stock. Using more than one tab? Paste every log here before saving."
            : "Deposit the new gear, copy the chest log and paste it here. Lines from your last count or an earlier restock are skipped."}
        </p>
      </div>
      <textarea
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setPreview(null);
        }}
        rows={6}
        spellCheck={false}
        placeholder="Paste the chest log"
        aria-label="Chest log"
        className="w-full rounded-md border border-border bg-background px-3 py-2 font-mono text-xs"
      />

      {preview ? (
        <PreviewDetails
          kind={kind}
          preview={preview}
          subtract={subtract}
          busy={busy}
          onSubtract={(on) => {
            setSubtract(on);
            void run(true, on);
          }}
        />
      ) : null}
      {error ? <p className="text-sm text-destructive">{error}</p> : null}

      <div className="flex flex-wrap items-center gap-2">
        {preview ? (
          <button
            type="button"
            className={BUTTON_GREEN}
            disabled={busy || preview.itemTiers === 0}
            onClick={() => void run(false)}
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {isCount ? "Save as current stock" : "Add to stock"}
          </button>
        ) : (
          <button
            type="button"
            className={BUTTON_GREEN}
            disabled={busy || !text.trim()}
            onClick={() => void run(true)}
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Check log
          </button>
        )}
        <label className={cn(BUTTON, "cursor-pointer")}>
          Upload .txt
          <input
            type="file"
            accept=".txt,.tsv,text/plain"
            multiple
            className="sr-only"
            onChange={(e) => {
              void addFiles(e.target.files);
              e.target.value = "";
            }}
          />
        </label>
        <button type="button" className={BUTTON} disabled={busy} onClick={onClose}>
          Cancel
        </button>
      </div>
    </section>
  );
}

function PreviewDetails({
  kind,
  preview: p,
  subtract,
  busy,
  onSubtract,
}: {
  kind: "COUNT" | "RESTOCK";
  preview: StockPreview;
  subtract: boolean;
  busy: boolean;
  onSubtract: (on: boolean) => void;
}) {
  const isCount = kind === "COUNT";
  const list = isCount
    ? p.differences.map((d) => ({
        key: `${d.name}#${d.tier}`,
        name: d.name,
        tier: d.tier,
        text: `${fmt(d.expected)} → ${fmt(d.counted)}`,
      }))
    : p.additions.map((a) => ({
        key: `${a.name}#${a.tier}`,
        name: a.name,
        tier: a.tier,
        text: signed(a.quantity),
      }));

  return (
    <div className="space-y-2 rounded-lg border border-border bg-background/60 p-3 text-sm">
      <p className="font-semibold">
        {p.itemTiers === 0
          ? "Nothing new to save in this log."
          : `${fmt(p.pieces)} pieces, ${fmt(p.itemTiers)} different items and tiers`}
      </p>
      <ul className="space-y-0.5 text-muted-foreground">
        {p.repeatedLines > 0 ? (
          <li>
            {fmt(p.repeatedLines)} repeated line{p.repeatedLines === 1 ? "" : "s"}{" "}
            counted once.
          </li>
        ) : null}
        {p.skippedLines > 0 ? (
          <li>{fmt(p.skippedLines)} lines skipped, already in your stock.</li>
        ) : null}
        {p.unreadableLines > 0 ? (
          <li className="text-destructive">
            {fmt(p.unreadableLines)} line{p.unreadableLines === 1 ? "" : "s"}{" "}
            couldn&apos;t be read and won&apos;t be counted.
          </li>
        ) : null}
        {p.unknown.length > 0 ? (
          <li>
            Left out, not on the regear list:{" "}
            {p.unknown.map((u) => `${u.name} (${fmt(u.quantity)})`).join(", ")}.
          </li>
        ) : null}
      </ul>
      {p.removed > 0 ? (
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={subtract}
            disabled={busy}
            onChange={(e) => onSubtract(e.target.checked)}
          />
          Subtract the {fmt(p.removed)} pieces taken out in this log
        </label>
      ) : null}
      {list.length > 0 ? (
        <details open={!isCount}>
          <summary className="cursor-pointer font-medium">
            {isCount
              ? `${fmt(list.length)} different from the stock on the site`
              : "What will be added"}
          </summary>
          <ul className="mt-2 grid max-h-64 gap-x-6 gap-y-0.5 overflow-y-auto sm:grid-cols-2">
            {list.map((l) => (
              <li key={l.key} className="flex items-center gap-2 tabular-nums">
                <span
                  className={cn(
                    "w-8 rounded px-1 text-center text-[0.65rem] font-semibold leading-4",
                    tierTagClassName(l.tier),
                  )}
                >
                  T{l.tier}
                </span>
                <span className="flex-1 truncate">{l.name}</span>
                <span>{l.text}</span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}

function History({ logs }: { logs: StockOverview["logs"] }) {
  const router = useRouter();
  const confirm = useConfirm();

  return (
    <details className="rounded-xl border border-border bg-surface px-4 py-3">
      <summary className="cursor-pointer text-sm font-semibold">
        Counts and restocks
      </summary>
      <ul className="mt-2 divide-y divide-border/70 text-sm">
        {logs.map((l) => (
          <li key={l.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
            <span className="font-medium">
              {l.kind === "ADJUST" ? `Correction: ${l.label}` : l.label}
            </span>
            {l.current ? (
              <span className="rounded-full bg-[#D3EBB8] px-2 text-xs font-semibold text-[#27500A] dark:bg-[#29523a] dark:text-[#c2ebc9]">
                Current
              </span>
            ) : null}
            <span className="text-muted-foreground">
              <LocalTime iso={l.effectiveAt} />, by {l.createdByName}
            </span>
            <span className="ml-auto tabular-nums">
              {l.kind === "COUNT" ? fmt(l.pieces) : signed(l.pieces)}
            </span>
            <button
              type="button"
              aria-label={`Delete ${l.label}`}
              className="rounded p-1 text-muted-foreground hover:text-destructive"
              onClick={() =>
                confirm.ask({
                  title: "Delete this entry?",
                  message:
                    l.kind === "COUNT" && l.current
                      ? "This is your current full count. Stock goes back to the count before it."
                      : "Its pieces will no longer count toward the stock.",
                  confirmLabel: "Delete",
                  tone: "danger",
                  onConfirm: async () => {
                    await send("DELETE", { id: l.id });
                    router.refresh();
                  },
                })
              }
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </li>
        ))}
      </ul>
      {confirm.dialog}
    </details>
  );
}

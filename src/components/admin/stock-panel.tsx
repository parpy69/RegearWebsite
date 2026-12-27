"use client";

import {
  Fragment,
  useEffect,
  useMemo,
  useState,
  type CSSProperties,
} from "react";
import { useRouter } from "next/navigation";
import { Loader2, Trash2 } from "lucide-react";
import {
  AddItemForm,
  ItemListPanel,
  useRemoveItem,
} from "@/components/admin/item-list-panel";
import { useConfirm } from "@/components/ui/confirm-dialog";
import type { CatalogItem } from "@/lib/item-catalog";
import { tierTagClassName } from "@/lib/item-chip-styles";
import { STOCK_GROUPS, stockGroupOf, type StockGroup } from "@/lib/stock-groups";
import type { StockOverview, StockPreview, StockRow } from "@/lib/stock";
import { cn } from "@/lib/utils";

const LOW = 30;
const GOOD = 40;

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

export function StockPanel({
  stock,
  items,
}: {
  stock: StockOverview;
  items: CatalogItem[];
}) {
  const hasCount = stock.countedAt !== null;
  const [form, setForm] = useState<"COUNT" | "RESTOCK" | "ITEMS" | null>(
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
  const visible = (r: StockRow) => !level || levelOf(r.left) === level;
  const blocks = useMemo(() => buildBlocks(stock.rows), [stock.rows]);
  const shown = blocks
    .filter((b) => group === "all" || b.group.id === group)
    .map((b) => ({
      ...b,
      items: b.items.filter(
        (i) =>
          (!q || i.name.toLowerCase().includes(q)) &&
          [...i.tiers.values()].some(visible),
      ),
    }))
    .filter((b) => b.items.length > 0);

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
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={BUTTON}
            aria-expanded={form === "ITEMS"}
            onClick={() => setForm(form === "ITEMS" ? null : "ITEMS")}
          >
            Add or remove items
          </button>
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

      {form === "ITEMS" ? (
        <ItemListPanel items={items} onClose={() => setForm(null)} />
      ) : form ? (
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
            {[{ id: "all", label: "All" }, ...blocks.map((b) => b.group)].map((g) => (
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
              Click a number to see its details or correct it
            </span>
          </div>

          {shown.length > 0 ? (
            <div className="gap-4 lg:columns-2 2xl:columns-3">
              {shown.map((b) => (
                <GroupTable
                  key={b.group.id}
                  block={b}
                  visible={visible}
                  editing={editing}
                  onEdit={setEditing}
                />
              ))}
            </div>
          ) : (
            <p className="rounded-xl border border-border bg-surface px-4 py-8 text-center text-sm text-muted-foreground">
              Nothing matches these filters.
            </p>
          )}
        </>
      ) : null}

      {stock.logs.length > 0 ? <History logs={stock.logs} /> : null}
    </div>
  );
}

interface StockBlockItem {
  itemId: string;
  name: string;
  order: number;
  tiers: Map<number, StockRow>;
}

interface StockBlock {
  group: StockGroup;
  tiers: number[];
  items: StockBlockItem[];
}

/** One block per role / slot: items down, tiers across. */
function buildBlocks(rows: StockRow[]): StockBlock[] {
  const items = new Map<string, Map<string, StockBlockItem>>();
  for (const r of rows) {
    const { id, order } = stockGroupOf(r);
    const group = items.get(id) ?? new Map<string, StockBlockItem>();
    items.set(id, group);
    const item = group.get(r.itemId) ?? {
      itemId: r.itemId,
      name: r.name,
      order,
      tiers: new Map<number, StockRow>(),
    };
    group.set(r.itemId, item);
    item.tiers.set(r.tier, r);
  }
  return STOCK_GROUPS.flatMap((group) => {
    const list = [...(items.get(group.id)?.values() ?? [])];
    if (list.length === 0) return [];
    list.sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
    const tiers = [...new Set(list.flatMap((i) => [...i.tiers.keys()]))].sort(
      (a, b) => a - b,
    );
    return [{ group, tiers, items: list }];
  });
}

function sumLeft(rows: Iterable<StockRow | undefined>): number {
  let n = 0;
  for (const r of rows) n += r?.left ?? 0;
  return n;
}

function GroupTable({
  block,
  visible,
  editing,
  onEdit,
}: {
  block: StockBlock;
  visible: (r: StockRow) => boolean;
  editing: string | null;
  onEdit: (key: string | null) => void;
}) {
  const { group, tiers, items } = block;
  const remove = useRemoveItem();
  const total = sumLeft(items.flatMap((i) => [...i.tiers.values()]));

  return (
    <section
      style={
        {
          "--h": group.head[0],
          "--dh": group.head[1],
          "--t": group.title[0],
          "--dt": group.title[1],
        } as CSSProperties
      }
      className="mb-4 break-inside-avoid overflow-hidden rounded-xl border border-border bg-surface"
    >
      <div className="flex items-baseline justify-between gap-3 bg-[var(--t)] px-4 py-2.5 dark:bg-[var(--dt)]">
        <h2 className="font-display text-lg font-bold uppercase tracking-wide">
          {group.label}
        </h2>
        <span className="text-sm font-semibold tabular-nums">
          {fmt(total)} left
        </span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm tabular-nums">
          <thead>
            <tr className="bg-[var(--h)] text-xs font-semibold dark:bg-[var(--dh)]">
              <th scope="col" className="px-4 py-2 text-left">
                Item
              </th>
              {tiers.map((t) => (
                <th key={t} scope="col" className="w-16 px-2 py-2 text-center">
                  T{t}
                </th>
              ))}
              <th scope="col" className="w-20 px-3 py-2 text-center">
                Total
              </th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => {
              const open = [...item.tiers.values()].find(
                (r) => editing === `${r.itemId}#${r.tier}`,
              );
              return (
                <Fragment key={item.itemId}>
                  <tr className="border-t border-border/70">
                    <th scope="row" className="px-4 py-1.5 text-left font-medium">
                      {item.name}
                    </th>
                    {tiers.map((t) => {
                      const r = item.tiers.get(t);
                      if (!r) {
                        return (
                          <td
                            key={t}
                            className="border-l border-border/50 text-center text-muted-foreground/50"
                          >
                            ·
                          </td>
                        );
                      }
                      const key = `${r.itemId}#${r.tier}`;
                      return (
                        <td key={t} className="border-l border-border/50 p-0">
                          <button
                            type="button"
                            aria-expanded={editing === key}
                            aria-label={`${r.name} T${t}: ${r.left} left`}
                            onClick={() => onEdit(editing === key ? null : key)}
                            className={cn(
                              "block w-full px-2 py-1.5 text-center font-semibold hover:underline",
                              LEVELS.find((l) => l.id === levelOf(r.left))?.badge,
                              !visible(r) && "opacity-30",
                              editing === key && "ring-2 ring-inset ring-current",
                            )}
                          >
                            {fmt(r.left)}
                          </button>
                        </td>
                      );
                    })}
                    <td className="border-l border-border/50 px-3 py-1.5 text-center font-semibold">
                      {fmt(sumLeft(item.tiers.values()))}
                    </td>
                  </tr>
                  {open ? (
                    <tr>
                      <td
                        colSpan={tiers.length + 2}
                        className="space-y-2 border-t border-border/70 bg-background/60 px-4 py-3"
                      >
                        <p>
                          <span className="font-semibold">T{open.tier}</span>{" "}
                          {fmt(open.counted)} counted, {fmt(open.added)} restocked,{" "}
                          {fmt(open.dropped)} dropped
                        </p>
                        <CorrectForm
                          key={open.tier}
                          row={open}
                          onDone={() => onEdit(null)}
                        />
                        <button
                          type="button"
                          onClick={() =>
                            remove.ask({ id: item.itemId, name: item.name })
                          }
                          className="text-xs text-destructive hover:underline"
                        >
                          Remove {item.name} from the list
                        </button>
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-[var(--h)] bg-[var(--t)] font-semibold dark:border-[var(--dh)] dark:bg-[var(--dt)]">
              <th scope="row" className="px-4 py-2 text-left">
                Total
              </th>
              {tiers.map((t) => (
                <td key={t} className="px-2 py-2 text-center">
                  {fmt(sumLeft(items.map((i) => i.tiers.get(t))))}
                </td>
              ))}
              <td className="px-3 py-2 text-center">{fmt(total)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      {remove.dialog}
    </section>
  );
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
          onItemAdded={() => void run(true)}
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
  onItemAdded,
}: {
  kind: "COUNT" | "RESTOCK";
  preview: StockPreview;
  subtract: boolean;
  busy: boolean;
  onSubtract: (on: boolean) => void;
  onItemAdded: () => void;
}) {
  const [adding, setAdding] = useState<string | null>(null);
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
            Left out, not on the regear list. Click one to add it:{" "}
            {p.unknown.map((u) => (
              <button
                key={u.name}
                type="button"
                onClick={() => setAdding(u.name)}
                className="mr-1.5 mt-1 rounded-md border border-border px-2 py-0.5 text-foreground hover:border-primary"
              >
                {u.name} ({fmt(u.quantity)})
              </button>
            ))}
          </li>
        ) : null}
      </ul>
      {adding ? (
        <div className="rounded-lg border border-border bg-surface p-3">
          <AddItemForm
            key={adding}
            initialName={adding}
            onCancel={() => setAdding(null)}
            onAdded={() => {
              setAdding(null);
              onItemAdded();
            }}
          />
        </div>
      ) : null}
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

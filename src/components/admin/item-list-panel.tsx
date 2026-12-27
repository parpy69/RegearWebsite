"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { tierTagClassName } from "@/lib/item-chip-styles";
import type { CatalogItem } from "@/lib/item-catalog";
import { NEW_ITEM_GROUPS, STOCK_GROUPS } from "@/lib/stock-groups";
import { cn } from "@/lib/utils";

const TIERS = [7, 8, 9, 10, 11];
const GROUP_OPTIONS = STOCK_GROUPS.filter((g) => g.id in NEW_ITEM_GROUPS);
const GROUP_LABEL = new Map(STOCK_GROUPS.map((g) => [g.id, g.label]));

const INPUT =
  "h-9 w-full rounded-md border border-border bg-background px-3 text-sm font-normal";
const BUTTON =
  "inline-flex h-9 items-center rounded-md border border-border bg-surface/70 px-3 text-sm font-medium transition-colors hover:bg-surface-raised disabled:opacity-50";
const BUTTON_GREEN =
  "inline-flex h-9 items-center rounded-md border border-[#BFDDA0] bg-[#D3EBB8] px-3 text-sm font-medium text-[#27500A] transition-opacity hover:opacity-80 disabled:opacity-50 dark:border-[#3b6b4a] dark:bg-[#29523a] dark:text-[#c2ebc9]";

async function send(method: "POST" | "PATCH", body: unknown) {
  const res = await fetch("/api/admin/items", {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (res.ok) return;
  const data = (await res.json().catch(() => null)) as {
    error?: { message?: string };
  } | null;
  throw new Error(data?.error?.message ?? "Something went wrong.");
}

/** Ask, then take an item off the regear list. */
export function useRemoveItem() {
  const router = useRouter();
  const confirm = useConfirm();
  const ask = (item: { id: string; name: string }) =>
    confirm.ask({
      title: `Remove ${item.name}?`,
      message:
        "Members can't request it anymore and it leaves the inventory. Requests already made keep it, and you can put it back anytime.",
      confirmLabel: "Remove",
      tone: "danger",
      onConfirm: async () => {
        await send("PATCH", { id: item.id, removed: true });
        router.refresh();
      },
    });
  return { ask, dialog: confirm.dialog };
}

export function AddItemForm({
  initialName = "",
  onAdded,
  onCancel,
}: {
  initialName?: string;
  onAdded: (name: string) => void;
  onCancel?: () => void;
}) {
  const router = useRouter();
  const [name, setName] = useState(initialName);
  // Opened from a chest log: keep that name so renaming the item still matches.
  const [gameName, setGameName] = useState(initialName);
  const [group, setGroup] = useState("");
  const [tiers, setTiers] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      await send("POST", { name, group, tiers, gameName });
      router.refresh();
      onAdded(name.trim());
      setName("");
      setGameName("");
      setGroup("");
      setTiers([]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't add the item.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="space-y-1 text-sm font-semibold">
          <span>Item name</span>
          <input
            value={name}
            maxLength={60}
            onChange={(e) => setName(e.target.value)}
            className={INPUT}
          />
        </label>
        <label className="space-y-1 text-sm font-semibold">
          <span>Table</span>
          <select
            value={group}
            onChange={(e) => {
              setGroup(e.target.value);
              setTiers(NEW_ITEM_GROUPS[e.target.value]?.tiers ?? []);
            }}
            className={INPUT}
          >
            <option value="" disabled>
              Choose one
            </option>
            {GROUP_OPTIONS.map((g) => (
              <option key={g.id} value={g.id}>
                {g.label}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1 text-sm font-semibold">
          <span>
            Name in the chest log{" "}
            <span className="font-normal text-muted-foreground">
              (only if different)
            </span>
          </span>
          <input
            value={gameName}
            maxLength={60}
            placeholder="e.g. Hand of Justice"
            onChange={(e) => setGameName(e.target.value)}
            className={INPUT}
          />
        </label>
      </div>
      <fieldset className="flex flex-wrap items-center gap-2 text-sm">
        <legend className="mb-1 font-semibold">Tiers members can request</legend>
        {TIERS.map((t) => {
          const on = tiers.includes(t);
          return (
            <button
              key={t}
              type="button"
              aria-pressed={on}
              onClick={() =>
                setTiers(on ? tiers.filter((x) => x !== t) : [...tiers, t])
              }
              className={cn(
                "h-8 w-12 rounded-md text-xs font-semibold",
                on
                  ? tierTagClassName(t)
                  : "border border-border text-muted-foreground hover:text-foreground",
              )}
            >
              T{t}
            </button>
          );
        })}
        <span className="text-xs text-muted-foreground">
          T10 and T11 still need T10 access.
        </span>
      </fieldset>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      <div className="flex gap-2">
        <button
          type="submit"
          className={BUTTON_GREEN}
          disabled={busy || !name.trim() || !group || tiers.length === 0}
        >
          Add item
        </button>
        {onCancel ? (
          <button type="button" className={BUTTON} onClick={onCancel}>
            Cancel
          </button>
        ) : null}
      </div>
    </form>
  );
}

export function ItemListPanel({
  items,
  onClose,
}: {
  items: CatalogItem[];
  onClose: () => void;
}) {
  const router = useRouter();
  const remove = useRemoveItem();
  const [query, setQuery] = useState("");
  const [added, setAdded] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const q = query.trim().toLowerCase();
  const active = items.filter(
    (i) => !i.removed && (!q || i.name.toLowerCase().includes(q)),
  );
  const removed = items.filter((i) => i.removed);

  async function putBack(id: string) {
    setError(null);
    try {
      await send("PATCH", { id, removed: false });
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't put it back.");
    }
  }

  return (
    <section className="space-y-5 rounded-xl border border-border bg-surface p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-semibold">Add an item</h2>
          <p className="text-sm text-muted-foreground">
            Members can pick it in a regear request, and it shows in the
            inventory.
          </p>
        </div>
        <button type="button" className={BUTTON} onClick={onClose}>
          Close
        </button>
      </div>
      <AddItemForm onAdded={setAdded} />
      {added ? (
        <p role="status" className="text-sm text-[#27500A] dark:text-[#c2ebc9]">
          {added} added.
        </p>
      ) : null}

      <div className="space-y-2 border-t border-border pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-lg font-semibold">Remove an item</h2>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search item"
            aria-label="Search items to remove"
            className={cn(INPUT, "sm:w-56")}
          />
        </div>
        <ul className="grid max-h-72 gap-x-6 overflow-y-auto sm:grid-cols-2 xl:grid-cols-3">
          {active.map((i) => (
            <li
              key={i.id}
              className="flex items-center gap-2 border-b border-border/60 py-1.5 text-sm"
            >
              <span className="min-w-0 flex-1 truncate">{i.name}</span>
              <span className="text-xs text-muted-foreground">
                {GROUP_LABEL.get(i.group)}
              </span>
              <button
                type="button"
                aria-label={`Remove ${i.name}`}
                onClick={() => remove.ask(i)}
                className="rounded px-1.5 py-0.5 text-xs text-destructive hover:underline"
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
        {active.length === 0 ? (
          <p className="text-sm text-muted-foreground">No items found.</p>
        ) : null}
      </div>

      {removed.length > 0 ? (
        <div className="space-y-2 border-t border-border pt-4">
          <h2 className="font-display text-lg font-semibold">Removed items</h2>
          <ul className="flex flex-wrap gap-2">
            {removed.map((i) => (
              <li
                key={i.id}
                className="flex items-center gap-2 rounded-md border border-border px-2.5 py-1 text-sm"
              >
                {i.name}
                <button
                  type="button"
                  aria-label={`Put back ${i.name}`}
                  onClick={() => void putBack(i.id)}
                  className="text-xs font-semibold text-primary hover:underline"
                >
                  Put back
                </button>
              </li>
            ))}
          </ul>
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
        </div>
      ) : null}
      {remove.dialog}
    </section>
  );
}

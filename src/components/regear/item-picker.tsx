"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Search, Plus, X } from "lucide-react";
import { Input, Label } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { DEFAULT_ITEM_TIER } from "@/lib/item-tiers";
import {
  allowedTiersForItem,
  snapItemTier,
  type ItemTierLockOptions,
  type TierEligibilityGrants,
} from "@/lib/item-tier-locks";

export interface PickerItem {
  id: string;
  name: string;
  tier: number | null;
  enchantment: number | null;
  itemType: string | null;
  slot: string | null;
  allowedTiers?: number[];
}

export interface SelectedItem {
  itemId: string;
  name: string;
  tier: number;
  quantity: number;
  /** Tiers set for an item added on the site; built-in items leave it empty. */
  allowedTiers?: number[];
}

interface ItemPickerProps {
  value: SelectedItem[];
  onChange: (next: SelectedItem[]) => void;
  disabled?: boolean;
  /** Runho / Rookie BS — shoes can be T8 or T9 instead of T8-only. */
  allowBsShoeTiers?: boolean;
  /** Gucci Return — all items T7–T11. */
  unlockAllTiers?: boolean;
  /** Submitter has T10 regear roster flag — required to pick T10/T11. */
  hasT10Regear?: boolean;
  /** Akorthus BS — T11 Brimstone only. */
  hasBrimstoneT11?: boolean;
  /** ADMIN/OWNER edit — T10/T11 without the roster flag. */
  bypassT10Lock?: boolean;
  /** Admin-defined tier eligibility (tier ceiling / per-item tiers). */
  eligibility?: TierEligibilityGrants;
  /** Daily thread — hides items restricted to other categories. */
  threadSlug?: string;
}

function tiersFor(
  item: { name: string; allowedTiers?: number[] },
  opts: ItemTierLockOptions,
): readonly number[] {
  return allowedTiersForItem(item.name, {
    ...opts,
    itemTiers: item.allowedTiers,
  });
}

function keyFor(itemId: string, tier: number) {
  return `${itemId}#${tier}`;
}

/**
 * Search-driven item picker.
 *
 * Flow (matches the spec):
 *   1. User types → debounced request → suggestion list
 *   2. User clicks a suggestion → it becomes the pending selection
 *   3. User optionally adjusts quantity → clicks "+ Add Item"
 *   4. Item joins the list below with a remove button
 *
 * Duplicates are merged (same itemId → quantities summed) so the parent
 * always receives a clean list.
 */
export function ItemPicker({
  value,
  onChange,
  disabled,
  allowBsShoeTiers = false,
  unlockAllTiers = false,
  hasT10Regear = false,
  hasBrimstoneT11 = false,
  bypassT10Lock = false,
  eligibility,
  threadSlug,
}: ItemPickerProps) {
  const lockOpts = useMemo(
    () => ({
      allowBsShoeTiers,
      unlockAllTiers,
      hasT10Regear,
      hasBrimstoneT11,
      bypassT10Lock,
      eligibility,
      threadSlug,
    }),
    [
      allowBsShoeTiers,
      unlockAllTiers,
      hasT10Regear,
      hasBrimstoneT11,
      bypassT10Lock,
      eligibility,
      threadSlug,
    ],
  );
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<PickerItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [showDropdown, setShowDropdown] = useState(false);
  const [pending, setPending] = useState<PickerItem | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [tier, setTier] = useState<number>(DEFAULT_ITEM_TIER);
  const [highlight, setHighlight] = useState(0);
  const [mounted, setMounted] = useState(false);
  const [composing, setComposing] = useState(false);
  const [dropdownRect, setDropdownRect] = useState<{
    top: number;
    left: number;
    width: number;
  } | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLUListElement | null>(null);
  const dropdownRef = useRef<HTMLDivElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => setMounted(true), []);

  const syncDropdownRect = useCallback(() => {
    if (!inputRef.current) return;
    const r = inputRef.current.getBoundingClientRect();
    setDropdownRect({
      top: r.bottom + 4,
      left: r.left,
      width: r.width,
    });
  }, []);

  useEffect(() => {
    if (!showDropdown || pending) {
      setDropdownRect(null);
      return;
    }
    syncDropdownRect();
    window.addEventListener("resize", syncDropdownRect);
    window.addEventListener("scroll", syncDropdownRect, true);
    return () => {
      window.removeEventListener("resize", syncDropdownRect);
      window.removeEventListener("scroll", syncDropdownRect, true);
    };
  }, [showDropdown, pending, syncDropdownRect, query, results.length]);

  // Debounced search on query change. Skip while IME is composing (Chinese /
  // Japanese / Korean) — intermediate buffers can be unpaired surrogates.
  useEffect(() => {
    if (pending || composing) return;
    const q = query.trim();
    if (q.length < 1) {
      setResults([]);
      setShowDropdown(false);
      return;
    }
    setLoading(true);
    setShowDropdown(true);
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    const timer = setTimeout(async () => {
      try {
        const threadQs = threadSlug
          ? `&thread=${encodeURIComponent(threadSlug)}`
          : "";
        const res = await fetch(
          `/api/items/search?q=${encodeURIComponent(q)}&limit=8${threadQs}`,
          { signal: controller.signal, credentials: "include" },
        );
        if (!res.ok) throw new Error("Search failed");
        const data = (await res.json()) as { items: PickerItem[] };
        setResults(data.items);
        setHighlight(0);
      } catch (err) {
        if ((err as Error).name !== "AbortError") setResults([]);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 180);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, pending, composing, threadSlug]);

  // Keep keyboard-highlighted row visible inside the 3-row scroll window.
  useEffect(() => {
    if (!showDropdown || !listRef.current) return;
    const row = listRef.current.children[highlight] as HTMLElement | undefined;
    row?.scrollIntoView({ block: "nearest" });
  }, [highlight, showDropdown]);

  // Click outside → close dropdown.
  useEffect(() => {
    function onDoc(e: MouseEvent) {
      const t = e.target as Node;
      if (containerRef.current?.contains(t)) return;
      if (dropdownRef.current?.contains(t)) return;
      setShowDropdown(false);
    }
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  const pickResult = useCallback(
    (item: PickerItem) => {
      setPending(item);
      setQuery(item.name);
      setShowDropdown(false);
      setQuantity(1);
      const allowed = tiersFor(item, lockOpts);
      setTier((prev) => snapItemTier(allowed, prev));
    },
    [lockOpts],
  );

  const clearPending = useCallback(() => {
    setPending(null);
    setQuery("");
    setQuantity(1);
    setTier(DEFAULT_ITEM_TIER);
    inputRef.current?.focus();
  }, []);

  const addItem = useCallback(() => {
    if (!pending || quantity < 1) return;
    const q = Math.max(1, Math.min(999, Math.floor(quantity)));
    const allowed = tiersFor(pending, lockOpts);
    if (allowed.length === 0) return;
    const t = snapItemTier(allowed, Math.floor(tier));
    const existingIdx = value.findIndex(
      (v) => v.itemId === pending.id && v.tier === t,
    );
    let next: SelectedItem[];
    if (existingIdx >= 0) {
      next = value.map((v, i) =>
        i === existingIdx ? { ...v, quantity: Math.min(999, v.quantity + q) } : v,
      );
    } else {
      next = [
        ...value,
        {
          itemId: pending.id,
          name: pending.name,
          tier: t,
          quantity: q,
          allowedTiers: pending.allowedTiers,
        },
      ];
    }
    onChange(next);
    clearPending();
  }, [pending, quantity, tier, value, onChange, clearPending, lockOpts]);

  const removeItem = useCallback(
    (itemId: string, itemTier: number) => {
      onChange(value.filter((v) => !(v.itemId === itemId && v.tier === itemTier)));
    },
    [value, onChange],
  );

  const setItemQuantity = useCallback(
    (itemId: string, itemTier: number, qty: number) => {
      const q = Math.max(1, Math.min(999, Math.floor(qty || 1)));
      onChange(
        value.map((v) =>
          v.itemId === itemId && v.tier === itemTier ? { ...v, quantity: q } : v,
        ),
      );
    },
    [value, onChange],
  );

  const setItemTier = useCallback(
    (itemId: string, oldTier: number, newTier: number) => {
      const row = value.find((v) => v.itemId === itemId && v.tier === oldTier);
      const allowed = row ? tiersFor(row, lockOpts) : [];
      const t = snapItemTier(allowed, Math.floor(newTier));
      // Moving to a tier we already track for this item → merge quantities.
      const collisionIdx = value.findIndex(
        (v) => v.itemId === itemId && v.tier === t && !(v.itemId === itemId && v.tier === oldTier),
      );
      if (t === oldTier) return;
      if (collisionIdx >= 0) {
        const from = value.find((v) => v.itemId === itemId && v.tier === oldTier);
        const merged = value
          .filter((v) => !(v.itemId === itemId && v.tier === oldTier))
          .map((v) =>
            v.itemId === itemId && v.tier === t
              ? { ...v, quantity: Math.min(999, v.quantity + (from?.quantity ?? 0)) }
              : v,
          );
        onChange(merged);
        return;
      }
      onChange(
        value.map((v) =>
          v.itemId === itemId && v.tier === oldTier ? { ...v, tier: t } : v,
        ),
      );
    },
    [value, onChange, lockOpts],
  );

  const pendingTiers = pending
    ? tiersFor(pending, lockOpts)
    : [DEFAULT_ITEM_TIER];
  const pendingTierLocked = pendingTiers.length === 1;

  useEffect(() => {
    if (!pending) return;
    const allowed = tiersFor(pending, lockOpts);
    setTier((prev) => snapItemTier(allowed, prev));
  }, [pending, lockOpts]);

  useEffect(() => {
    let changed = false;
    const next = value.map((v) => {
      const allowed = tiersFor(v, lockOpts);
      if (allowed.includes(v.tier)) return v;
      changed = true;
      return { ...v, tier: snapItemTier(allowed, v.tier) };
    });
    if (changed) onChange(next);
  }, [lockOpts, value, onChange]);

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (pending) {
      if (e.key === "Enter") {
        e.preventDefault();
        addItem();
      } else if (e.key === "Escape") {
        clearPending();
      }
      return;
    }
    if (!showDropdown || results.length === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlight((h) => (h + 1) % results.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlight((h) => (h - 1 + results.length) % results.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      pickResult(results[highlight]);
    } else if (e.key === "Escape") {
      setShowDropdown(false);
    }
  };

  const totalUnits = useMemo(
    () => value.reduce((n, v) => n + v.quantity, 0),
    [value],
  );

  return (
    <div className="space-y-3">
      <div ref={containerRef} className="relative">
        <Label htmlFor="item-search" hint={pending ? "Set quantity, then click + Add Item" : "Start typing an item name"}>
          Lost items
        </Label>
        <div className="mt-1 flex gap-2">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <Input
              id="item-search"
              ref={inputRef}
              autoComplete="off"
              disabled={disabled}
              placeholder="e.g. Kingmaker, Merc Jacket..."
              className="pl-9 pr-10"
              value={query}
              onChange={(e) => {
                if (pending) setPending(null);
                setQuery(e.target.value);
              }}
              onCompositionStart={() => setComposing(true)}
              onCompositionEnd={(e) => {
                setComposing(false);
                // Ensure final composed value is committed (some browsers lag).
                if (pending) setPending(null);
                setQuery(e.currentTarget.value);
              }}
              onFocus={() => query.trim() && !pending && setShowDropdown(true)}
              onKeyDown={onKeyDown}
            />
            {pending ? (
              <button
                type="button"
                aria-label="Clear selection"
                onClick={clearPending}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-muted-foreground hover:bg-surface-raised/70 hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            ) : null}
            {mounted && showDropdown && !pending && dropdownRect
              ? createPortal(
                  <div
                    ref={dropdownRef}
                    role="listbox"
                    aria-label="Item suggestions"
                    style={{
                      position: "fixed",
                      top: dropdownRect.top,
                      left: dropdownRect.left,
                      width: dropdownRect.width,
                    }}
                    className="z-[100] overflow-hidden rounded-md border border-border bg-surface-raised shadow-xl"
                  >
                    {loading ? (
                      <div className="px-3 py-2 text-sm text-muted-foreground">
                        Searching…
                      </div>
                    ) : results.length === 0 ? (
                      <div className="px-3 py-2 text-sm text-muted-foreground">
                        No items match “{query}”. Ask an officer to add it.
                      </div>
                    ) : (
                      <>
                        <ul
                          ref={listRef}
                          className="max-h-[7.125rem] overflow-y-auto overscroll-contain py-0.5 [scrollbar-width:thin]"
                        >
                          {results.map((item, idx) => (
                            <li key={item.id}>
                              <button
                                type="button"
                                role="option"
                                aria-selected={idx === highlight}
                                onMouseEnter={() => setHighlight(idx)}
                                onClick={() => pickResult(item)}
                                className={cn(
                                  "block w-full truncate px-3 py-1.5 text-left text-sm transition-colors",
                                  idx === highlight
                                    ? "bg-primary/15 text-foreground"
                                    : "text-foreground/90 hover:bg-surface/70",
                                )}
                              >
                                <span className="font-medium">{item.name}</span>
                              </button>
                            </li>
                          ))}
                        </ul>
                        {results.length > 3 ? (
                          <div className="border-t border-border/60 px-3 py-1 text-[0.65rem] text-muted-foreground">
                            {results.length} matches — scroll for more
                          </div>
                        ) : null}
                      </>
                    )}
                  </div>,
                  document.body,
                )
              : null}
          </div>
          <TierSelect
            value={tier}
            onChange={setTier}
            options={pendingTiers}
            disabled={disabled || !pending || pendingTierLocked}
            className="w-20"
          />
          <div className="w-20">
            <Input
              type="number"
              min={1}
              max={999}
              step={1}
              disabled={disabled || !pending}
              value={pending ? quantity : ""}
              onChange={(e) => setQuantity(Number(e.target.value))}
              onKeyDown={onKeyDown}
              placeholder="Qty"
              className="text-center"
            />
          </div>
          <Button
            type="button"
            variant="outline"
            disabled={disabled || !pending}
            onClick={addItem}
          >
            <Plus className="h-4 w-4" />
            Add Item
          </Button>
        </div>
      </div>

      <div className="rounded-md border border-border/60 bg-surface/40">
        {value.length === 0 ? (
          <div className="px-4 py-6 text-center text-sm text-muted-foreground">
            No items yet. Search above and add every piece of gear you lost.
          </div>
        ) : (
          <ul className="divide-y divide-border/40">
            {value.map((v) => {
              const rowTiers = tiersFor(v, lockOpts);
              return (
              <li
                key={keyFor(v.itemId, v.tier)}
                className="flex items-center gap-3 px-4 py-2.5"
              >
                <div className="flex-1 min-w-0">
                  <div className="truncate text-sm font-medium text-foreground">{v.name}</div>
                </div>
                <div className="flex items-center gap-2">
                  <TierSelect
                    value={v.tier}
                    onChange={(t) => setItemTier(v.itemId, v.tier, t)}
                    options={rowTiers}
                    disabled={disabled || rowTiers.length === 1}
                    className="h-8 w-16"
                  />
                  <Input
                    type="number"
                    min={1}
                    max={999}
                    disabled={disabled}
                    value={v.quantity}
                    onChange={(e) =>
                      setItemQuantity(v.itemId, v.tier, Number(e.target.value))
                    }
                    className="h-8 w-16 text-center"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    disabled={disabled}
                    onClick={() => removeItem(v.itemId, v.tier)}
                    aria-label={`Remove ${v.name} T${v.tier}`}
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              </li>
              );
            })}
          </ul>
        )}
        {value.length > 0 ? (
          <div className="flex items-center justify-between border-t border-border/40 px-4 py-2 text-xs text-muted-foreground">
            <span>
              {value.length} item{value.length === 1 ? "" : "s"}
            </span>
            <span>{totalUnits} total unit{totalUnits === 1 ? "" : "s"}</span>
          </div>
        ) : null}
      </div>
    </div>
  );
}

interface TierSelectProps {
  value: number;
  onChange: (next: number) => void;
  options: readonly number[];
  disabled?: boolean;
  className?: string;
}

function TierSelect({ value, onChange, options, disabled, className }: TierSelectProps) {
  const shown = options.includes(value) ? options : [value, ...options];
  return (
    <select
      aria-label="Tier"
      disabled={disabled}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className={cn(
        "rounded-md border border-border bg-surface-raised px-2 text-sm font-mono text-foreground shadow-inner",
        "focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30",
        "disabled:cursor-not-allowed disabled:opacity-50",
        "h-9",
        className,
      )}
    >
      {shown.map((t) => (
        <option key={t} value={t}>
          T{t}
        </option>
      ))}
    </select>
  );
}

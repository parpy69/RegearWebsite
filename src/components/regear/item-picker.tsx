"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Search, Plus, X } from "lucide-react";
import { Input, Label } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface PickerItem {
  id: string;
  name: string;
  tier: number | null;
  enchantment: number | null;
  itemType: string | null;
  slot: string | null;
}

export interface SelectedItem {
  itemId: string;
  name: string;
  quantity: number;
}

interface ItemPickerProps {
  value: SelectedItem[];
  onChange: (next: SelectedItem[]) => void;
  disabled?: boolean;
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
export function ItemPicker({ value, onChange, disabled }: ItemPickerProps) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<PickerItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [showDropdown, setShowDropdown] = useState(false);
  const [pending, setPending] = useState<PickerItem | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [highlight, setHighlight] = useState(0);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  // Debounced search on query change.
  useEffect(() => {
    if (pending) return; // don't search while an item is pending add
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
        const res = await fetch(
          `/api/items/search?q=${encodeURIComponent(q)}&limit=12`,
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
  }, [query, pending]);

  // Click outside → close dropdown.
  useEffect(() => {
    function onDoc(e: MouseEvent) {
      if (!containerRef.current) return;
      if (!containerRef.current.contains(e.target as Node)) {
        setShowDropdown(false);
      }
    }
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  const pickResult = useCallback((item: PickerItem) => {
    setPending(item);
    setQuery(item.name);
    setShowDropdown(false);
    setQuantity(1);
  }, []);

  const clearPending = useCallback(() => {
    setPending(null);
    setQuery("");
    setQuantity(1);
    inputRef.current?.focus();
  }, []);

  const addItem = useCallback(() => {
    if (!pending || quantity < 1) return;
    const q = Math.max(1, Math.min(999, Math.floor(quantity)));
    const existingIdx = value.findIndex((v) => v.itemId === pending.id);
    let next: SelectedItem[];
    if (existingIdx >= 0) {
      next = value.map((v, i) =>
        i === existingIdx ? { ...v, quantity: Math.min(999, v.quantity + q) } : v,
      );
    } else {
      next = [...value, { itemId: pending.id, name: pending.name, quantity: q }];
    }
    onChange(next);
    clearPending();
  }, [pending, quantity, value, onChange, clearPending]);

  const removeItem = useCallback(
    (itemId: string) => {
      onChange(value.filter((v) => v.itemId !== itemId));
    },
    [value, onChange],
  );

  const setItemQuantity = useCallback(
    (itemId: string, qty: number) => {
      const q = Math.max(1, Math.min(999, Math.floor(qty || 1)));
      onChange(value.map((v) => (v.itemId === itemId ? { ...v, quantity: q } : v)));
    },
    [value, onChange],
  );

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
              placeholder="e.g. scy, royal jacket, cape..."
              className="pl-9 pr-10"
              value={query}
              onChange={(e) => {
                if (pending) setPending(null);
                setQuery(e.target.value);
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
            {showDropdown && !pending ? (
              <div className="absolute left-0 right-0 top-full z-20 mt-1 max-h-72 overflow-auto rounded-md border border-border bg-surface-raised shadow-xl">
                {loading ? (
                  <div className="px-3 py-2 text-sm text-muted-foreground">Searching…</div>
                ) : results.length === 0 ? (
                  <div className="px-3 py-2 text-sm text-muted-foreground">
                    No items match “{query}”. Ask an officer to add it.
                  </div>
                ) : (
                  <ul className="py-1">
                    {results.map((item, idx) => (
                      <li key={item.id}>
                        <button
                          type="button"
                          onMouseEnter={() => setHighlight(idx)}
                          onClick={() => pickResult(item)}
                          className={cn(
                            "flex w-full items-center justify-between px-3 py-2 text-left text-sm transition-colors",
                            idx === highlight
                              ? "bg-primary/15 text-foreground"
                              : "text-foreground/90 hover:bg-surface/70",
                          )}
                        >
                          <span className="font-medium">{item.name}</span>
                          <span className="text-xs uppercase tracking-widest text-muted-foreground">
                            {item.slot ?? item.itemType ?? ""}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ) : null}
          </div>
          <div className="w-24">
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
            {value.map((v) => (
              <li key={v.itemId} className="flex items-center gap-3 px-4 py-2.5">
                <div className="flex-1 min-w-0">
                  <div className="truncate text-sm font-medium text-foreground">{v.name}</div>
                </div>
                <div className="flex items-center gap-2">
                  <Input
                    type="number"
                    min={1}
                    max={999}
                    disabled={disabled}
                    value={v.quantity}
                    onChange={(e) => setItemQuantity(v.itemId, Number(e.target.value))}
                    className="h-8 w-20 text-center"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    disabled={disabled}
                    onClick={() => removeItem(v.itemId)}
                    aria-label={`Remove ${v.name}`}
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              </li>
            ))}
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

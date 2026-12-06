"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, Plus, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Highest first, same order as the regear tier dropdown. */
const TIER_CHOICES = [11, 10, 9, 8, 7] as const;

export type EligibilityScopeProps =
  | { categoryId: string; userId?: undefined }
  | { userId: string; categoryId?: undefined };

interface ItemRule {
  itemId: string;
  name: string;
  tiers: number[];
}

interface SearchHit {
  id: string;
  name: string;
}

function scopeQuery(scope: EligibilityScopeProps): string {
  return scope.categoryId
    ? `categoryId=${encodeURIComponent(scope.categoryId)}`
    : `userId=${encodeURIComponent(scope.userId ?? "")}`;
}

/**
 * Regear eligibility for one custom role or one player:
 *   - Tier ceiling  — lifts the T10/T11 cap (T11 = same as the "T10 regear" role)
 *   - Per-item tiers — extra tiers allowed for specific items
 * Loads its own data and saves the whole rule set with one button.
 */
export function EligibilityEditor({
  scope,
  subject,
}: {
  scope: EligibilityScopeProps;
  /** Shown in the helper text, e.g. a role or player name. */
  subject: string;
}) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [ceiling, setCeiling] = useState<number | null>(null);
  const [items, setItems] = useState<ItemRule[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [searching, setSearching] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const scopeKey = scopeQuery(scope);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetch(`/api/admin/eligibility?${scopeKey}`)
      .then(async (res) => {
        const body = await res.json().catch(() => null);
        if (!res.ok) {
          throw new Error(body?.error?.message ?? "Couldn't load eligibility.");
        }
        return body.rules as { ceiling: number | null; items: ItemRule[] };
      })
      .then((rules) => {
        if (cancelled) return;
        setCeiling(rules.ceiling);
        setItems(rules.items);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Couldn't load eligibility.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [scopeKey]);

  // Debounced item search.
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setHits([]);
      return;
    }
    const t = setTimeout(async () => {
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      setSearching(true);
      try {
        const res = await fetch(
          `/api/items/search?q=${encodeURIComponent(q)}&limit=8`,
          { signal: ctrl.signal },
        );
        const body = await res.json().catch(() => null);
        setHits(res.ok && body?.items ? (body.items as SearchHit[]) : []);
      } catch {
        // aborted / network — ignore
      } finally {
        setSearching(false);
      }
    }, 200);
    return () => clearTimeout(t);
  }, [query]);

  function addItem(hit: SearchHit) {
    setSaved(false);
    setItems((prev) =>
      prev.some((r) => r.itemId === hit.id)
        ? prev
        : [...prev, { itemId: hit.id, name: hit.name, tiers: [] }],
    );
    setQuery("");
    setHits([]);
  }

  function toggleTier(itemId: string, tier: number) {
    setSaved(false);
    setItems((prev) =>
      prev.map((r) =>
        r.itemId !== itemId
          ? r
          : {
              ...r,
              tiers: r.tiers.includes(tier)
                ? r.tiers.filter((t) => t !== tier)
                : [...r.tiers, tier].sort((a, b) => b - a),
            },
      ),
    );
  }

  async function save() {
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      const res = await fetch("/api/admin/eligibility", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          ...(scope.categoryId
            ? { categoryId: scope.categoryId }
            : { userId: scope.userId }),
          ceiling,
          items: items.map((r) => ({ itemId: r.itemId, tiers: r.tiers })),
        }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setError(body?.error?.message ?? "Couldn't save eligibility.");
        return;
      }
      const rules = body.rules as { ceiling: number | null; items: ItemRule[] };
      setCeiling(rules.ceiling);
      setItems(rules.items);
      setSaved(true);
    } catch {
      setError("Network error");
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center gap-2 py-2 text-xs text-muted-foreground">
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
        Loading eligibility…
      </div>
    );
  }

  return (
    <div className="space-y-4 rounded-md border border-border bg-surface/40 p-3">
      <div>
        <p className="text-[0.65rem] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
          Tier ceiling
        </p>
        <p className="mb-2 mt-1 text-xs text-muted-foreground">
          Lets {subject} regear above the normal T9 cap. T11 works like the
          “T10 regear” role.
        </p>
        <div className="flex flex-wrap gap-1.5">
          {[
            { value: null, label: "Normal" },
            { value: 10, label: "Up to T10" },
            { value: 11, label: "Up to T11" },
          ].map((opt) => {
            const on = ceiling === opt.value;
            return (
              <button
                key={opt.label}
                type="button"
                disabled={saving}
                aria-pressed={on}
                onClick={() => {
                  setCeiling(opt.value);
                  setSaved(false);
                }}
                className={cn(
                  "h-8 rounded-md border px-2.5 text-[0.7rem] font-semibold uppercase tracking-wider transition",
                  on
                    ? "border-primary/60 bg-primary/15 text-primary"
                    : "border-border bg-surface/50 text-muted-foreground hover:border-primary/40 hover:text-foreground",
                )}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <p className="text-[0.65rem] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
          Per-item tiers
        </p>
        <p className="mb-2 mt-1 text-xs text-muted-foreground">
          Extra tiers {subject} may pick for a specific item, on top of the
          guild’s normal limit for it.
        </p>

        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search an item to add…"
            disabled={saving}
            className="h-9 w-full rounded-md border border-border bg-surface px-8 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
          />
          {searching ? (
            <Loader2 className="absolute right-2.5 top-2.5 h-3.5 w-3.5 animate-spin text-muted-foreground" />
          ) : null}
          {hits.length > 0 ? (
            <ul className="absolute z-20 mt-1 max-h-56 w-full overflow-auto rounded-md border border-border bg-surface-raised shadow-lg">
              {hits.map((h) => (
                <li key={h.id}>
                  <button
                    type="button"
                    onClick={() => addItem(h)}
                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-foreground hover:bg-primary/10"
                  >
                    <Plus className="h-3.5 w-3.5 text-primary" />
                    {h.name}
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>

        {items.length === 0 ? (
          <p className="mt-2 text-xs text-muted-foreground">No items added.</p>
        ) : (
          <ul className="mt-2 space-y-1.5">
            {items.map((r) => (
              <li
                key={r.itemId}
                className="flex flex-wrap items-center gap-2 rounded-md border border-border bg-surface/50 px-2.5 py-1.5"
              >
                <span className="min-w-0 flex-1 truncate text-sm font-medium">
                  {r.name}
                  {r.tiers.length === 0 ? (
                    <span className="ml-2 text-xs font-normal text-warning">
                      Tick the tiers allowed — not saved until you do
                    </span>
                  ) : null}
                </span>
                <div className="flex gap-1">
                  {TIER_CHOICES.map((t) => {
                    const on = r.tiers.includes(t);
                    return (
                      <button
                        key={t}
                        type="button"
                        disabled={saving}
                        aria-pressed={on}
                        onClick={() => toggleTier(r.itemId, t)}
                        className={cn(
                          "h-7 min-w-[2.25rem] rounded border px-1.5 font-mono text-[0.7rem] transition",
                          on
                            ? "border-primary/60 bg-primary/15 text-primary"
                            : "border-border text-muted-foreground hover:border-primary/40 hover:text-foreground",
                        )}
                      >
                        T{t}
                      </button>
                    );
                  })}
                </div>
                <button
                  type="button"
                  disabled={saving}
                  aria-label={`Remove ${r.name}`}
                  onClick={() => {
                    setItems((prev) => prev.filter((x) => x.itemId !== r.itemId));
                    setSaved(false);
                  }}
                  className="text-muted-foreground transition-colors hover:text-destructive"
                >
                  <X className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {error ? <p className="text-xs text-destructive">{error}</p> : null}

      <div className="flex items-center gap-3">
        <Button size="sm" onClick={save} disabled={saving}>
          {saving ? (
            <>
              <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />
              Saving…
            </>
          ) : (
            "Save eligibility"
          )}
        </Button>
        {saved ? <span className="text-xs text-success">Saved</span> : null}
      </div>
    </div>
  );
}

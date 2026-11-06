"use client";

import { useEffect, useMemo, useState } from "react";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  CTA_ROLE_LABEL,
  albionItemImage,
  albionRenderImage,
  type CompItem,
  type CtaRole,
} from "@/lib/cta-comp";

export const ROLE_STYLE: Record<
  CtaRole,
  { chip: string; edge: string; dot: string }
> = {
  CALLER: {
    chip: "bg-orange-500/15 text-orange-400 border-orange-500/40",
    edge: "border-l-orange-500",
    dot: "bg-orange-500",
  },
  TANK: {
    chip: "bg-sky-500/15 text-sky-400 border-sky-500/40",
    edge: "border-l-sky-500",
    dot: "bg-sky-500",
  },
  HEALER: {
    chip: "bg-emerald-500/15 text-emerald-400 border-emerald-500/40",
    edge: "border-l-emerald-500",
    dot: "bg-emerald-500",
  },
  SUPPORT: {
    chip: "bg-yellow-400/15 text-yellow-400 border-yellow-400/40",
    edge: "border-l-yellow-400",
    dot: "bg-yellow-400",
  },
  DPS: {
    chip: "bg-rose-500/15 text-rose-400 border-rose-500/40",
    edge: "border-l-rose-500",
    dot: "bg-rose-500",
  },
  BATTLEMOUNT: {
    chip: "bg-violet-500/15 text-violet-400 border-violet-500/40",
    edge: "border-l-violet-500",
    dot: "bg-violet-500",
  },
};

export function RoleChip({
  role,
  className,
}: {
  role: CtaRole;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded border px-1.5 py-0.5 text-[0.65rem] font-semibold uppercase tracking-wider",
        ROLE_STYLE[role].chip,
        className,
      )}
    >
      {CTA_ROLE_LABEL[role]}
    </span>
  );
}

interface ItemIconProps {
  item: CompItem;
  size?: number;
  className?: string;
  /** Magnify on hover — for the small icons in sheet rows. */
  zoom?: boolean;
}

export function ItemIcon(props: ItemIconProps) {
  return <ItemIconImage key={props.item.id} {...props} />;
}

function ItemIconImage({ item, size = 40, className, zoom }: ItemIconProps) {
  const [source, setSource] = useState<"local" | "render" | "none">("local");

  if (source === "none") {
    return (
      <span
        title={item.name}
        style={{
          width: size,
          height: size,
          fontSize: Math.max(8, size * 0.32),
        }}
        className={cn(
          "inline-flex shrink-0 items-center justify-center rounded bg-surface-raised font-bold uppercase text-muted-foreground",
          className,
        )}
      >
        {item.name
          .split(/\s+/)
          .slice(0, 2)
          .map((w) => w[0])
          .join("")}
      </span>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      key={source}
      src={
        source === "local"
          ? albionItemImage(item.id)
          : albionRenderImage(item.id, 64)
      }
      alt={item.name}
      title={item.name}
      width={size}
      height={size}
      loading="lazy"
      onError={() => setSource((s) => (s === "local" ? "render" : "none"))}
      className={cn(
        "shrink-0 rounded bg-surface/60",
        zoom &&
          "relative transition-transform duration-150 hover:z-20 hover:scale-[2.5] hover:bg-surface-raised hover:shadow-xl hover:ring-1 hover:ring-border",
        className,
      )}
    />
  );
}

type CatalogItem = CompItem & { slot: string; aliases?: string[] };

let catalogPromise: Promise<CatalogItem[]> | null = null;

/** ~30KB of Albion item ids — only fetched when an admin opens the editor. */
function loadCatalog(): Promise<CatalogItem[]> {
  catalogPromise ??= import("@/lib/albion-items.json").then(
    (m) => m.default as CatalogItem[],
  );
  return catalogPromise;
}

const SLOT_LABEL: Record<string, string> = {
  mainhand: "Weapon",
  offhand: "Offhand",
  head: "Head",
  chest: "Chest",
  shoes: "Shoes",
  cape: "Cape",
  food: "Food",
  potion: "Potion",
  mount: "Mount",
};

export function ItemSearch({
  onPick,
  disabled,
}: {
  onPick: (item: CompItem) => void;
  disabled?: boolean;
}) {
  const [catalog, setCatalog] = useState<CatalogItem[] | null>(null);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (open && !catalog) void loadCatalog().then(setCatalog);
  }, [open, catalog]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!catalog || q.length < 2) return [];
    const starts: CatalogItem[] = [];
    const contains: CatalogItem[] = [];
    for (const item of catalog) {
      const names = [item.name, ...(item.aliases ?? [])].map((n) =>
        n.toLowerCase(),
      );
      if (names.some((n) => n.startsWith(q))) starts.push(item);
      else if (names.some((n) => n.includes(q))) contains.push(item);
    }
    return [...starts, ...contains].slice(0, 8);
  }, [catalog, query]);

  return (
    <div className="relative">
      <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
      <Input
        value={query}
        disabled={disabled}
        onChange={(e) => setQuery(e.target.value)}
        onFocus={() => setOpen(true)}
        onBlur={() => window.setTimeout(() => setOpen(false), 150)}
        placeholder="Add item picture…"
        className="h-8 pl-8 text-xs"
      />
      {open && query.trim().length >= 2 ? (
        <ul className="absolute z-20 mt-1 max-h-72 w-full overflow-y-auto rounded-md border border-border bg-surface-raised shadow-xl">
          {!catalog ? (
            <li className="px-3 py-2 text-xs text-muted-foreground">
              Loading…
            </li>
          ) : results.length === 0 ? (
            <li className="px-3 py-2 text-xs text-muted-foreground">
              No match
            </li>
          ) : (
            results.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    onPick({ id: item.id, name: item.name });
                    setQuery("");
                  }}
                  className="flex w-full items-center gap-2 px-2 py-1.5 text-left text-sm hover:bg-primary/10"
                >
                  <ItemIcon item={item} size={28} />
                  <span className="flex-1 truncate">{item.name}</span>
                  <span className="text-[0.65rem] uppercase tracking-wider text-muted-foreground">
                    {SLOT_LABEL[item.slot] ?? item.slot}
                  </span>
                </button>
              </li>
            ))
          )}
        </ul>
      ) : null}
    </div>
  );
}

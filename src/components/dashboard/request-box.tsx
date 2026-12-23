"use client";

import Link from "next/link";
import { useContext, useEffect, useState } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { tierTagClassName } from "@/lib/item-chip-styles";
import { NEUTRAL_PALETTE, PALETTES, paletteVars } from "@/lib/category-palette";
import { SectionOpenContext } from "@/components/dashboard/dashboard-section";

const STATUS_PILL: Record<string, string> = {
  PENDING:
    "bg-[#FAE0BB] text-[#633806] dark:bg-[#5e4220] dark:text-[#fad9a8]",
  APPROVED:
    "bg-[#BDE8DE] text-[#0B4F44] dark:bg-[#22504a] dark:text-[#b5ebdf]",
  REGEARED:
    "bg-[#D3EBB8] text-[#27500A] dark:bg-[#29523a] dark:text-[#c2ebc9]",
  REJECTED:
    "bg-[#F7CFCF] text-[#791F1F] dark:bg-[#5e2a31] dark:text-[#fbc4c4]",
};

const WHEN_FORMAT: Intl.DateTimeFormatOptions = {
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
};

/**
 * Date + time in the viewer's own time zone. The server can't know that zone,
 * so the first paint is UTC (labelled) and it switches to local once mounted.
 */
function useLocalWhen(iso: string | null): string | null {
  const utc = iso
    ? `${new Date(iso).toLocaleString("en-US", { ...WHEN_FORMAT, timeZone: "UTC" })} UTC`
    : null;
  const [text, setText] = useState(utc);
  useEffect(() => {
    if (iso) setText(new Date(iso).toLocaleString("en-US", WHEN_FORMAT));
  }, [iso]);
  return text;
}

export interface RequestBoxProps {
  href: string;
  categorySlug: string;
  categoryName: string;
  dateLabel: string;
  status: string;
  statusLabel: string;
  /** Roster chest, shown on Delivered requests. */
  chestNumber: string | null;
  /** "Ready for pickup…" line (Delivered only). */
  readyText: string | null;
  /** e.g. "4 items · 12 units". */
  summary: string;
  items: Array<{ key: string; tier: number; name: string; quantity: number }>;
  /** ISO timestamp the request was submitted. */
  submittedAt: string;
  /** Delivered: who and when (ISO). Other statuses leave these null. */
  deliveredBy: string | null;
  deliveredAt: string | null;
  /** "Approved by X" / "Denied by X" (not used for Delivered). */
  reviewLine: string | null;
  notes: Array<{ id: string; author: string; body: string }>;
  isNew: boolean;
}

/**
 * One request as a small box: collapsed it shows role, date, status and totals;
 * opening it lists the items. Opens in place so neighbouring boxes keep their size.
 */
export function RequestBox(p: RequestBoxProps) {
  const section = useContext(SectionOpenContext);
  const [open, setOpen] = useState(p.isNew);
  useEffect(() => {
    if (section.version > 0) setOpen(section.open);
  }, [section.version, section.open]);

  const palette = PALETTES[p.categorySlug] ?? NEUTRAL_PALETTE;
  const submittedWhen = useLocalWhen(p.submittedAt);
  const deliveredWhen = useLocalWhen(p.deliveredAt);

  return (
    <div
      style={paletteVars(palette)}
      className="overflow-hidden rounded-xl border border-t-[3px] border-border border-t-[var(--nm)] bg-surface dark:border-t-[var(--dnm)]"
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="block w-full px-3 py-2 text-left"
      >
        <span className="flex items-center gap-2">
          <span className="font-display text-base font-bold uppercase tracking-wide text-[var(--nm)] dark:text-[var(--dnm)]">
            {p.categoryName}
          </span>
          <span className="text-xs text-muted-foreground">{p.dateLabel}</span>
          {p.isNew ? (
            <span className="rounded-sm bg-primary px-1.5 py-px text-[0.55rem] font-bold uppercase tracking-widest text-primary-foreground">
              New
            </span>
          ) : null}
          <ChevronDown
            className={cn(
              "ml-auto h-4 w-4 shrink-0 text-muted-foreground transition-transform",
              open && "rotate-180",
            )}
          />
        </span>
        <span className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs">
          <span
            className={cn(
              "rounded-full px-2 py-px text-[0.65rem] font-semibold",
              STATUS_PILL[p.status] ?? "bg-muted text-muted-foreground",
            )}
          >
            {p.statusLabel}
          </span>
          {p.status === "REGEARED" && p.chestNumber ? (
            <span className="rounded-md border border-[#ED93B1] bg-[#F4C0D1] px-1.5 font-mono text-[0.65rem] font-bold text-[#4B1528] dark:border-rose-400 dark:bg-[#3d1b27] dark:text-rose-300">
              {p.chestNumber}
            </span>
          ) : null}
          <span className="text-muted-foreground">{p.summary}</span>
        </span>
        {p.deliveredBy ? (
          <span className="mt-1 block text-[0.7rem] text-muted-foreground">
            by{" "}
            <span className="font-semibold text-teal-700 dark:text-teal-300">
              {p.deliveredBy}
            </span>
            {deliveredWhen ? ` · ${deliveredWhen}` : ""}
          </span>
        ) : null}
      </button>

      {open ? (
        <div className="border-t border-border px-3 pb-2.5 pt-2">
          {p.readyText ? (
            <p className="mb-1.5 text-xs text-emerald-800 dark:text-emerald-300">
              {p.readyText}
            </p>
          ) : null}
          <ul className="space-y-0.5 text-[0.8rem]">
            {p.items.map((it) => (
              <li key={it.key} className="flex items-center gap-2">
                <span
                  className={cn(
                    "w-7 rounded px-1 text-center text-[0.6rem] font-bold leading-4",
                    tierTagClassName(it.tier),
                  )}
                >
                  T{it.tier}
                </span>
                <span className="flex-1">{it.name}</span>
                {it.quantity > 1 ? (
                  <span className="font-mono text-xs text-muted-foreground">
                    ×{it.quantity}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
          {p.notes.length > 0 ? (
            <div className="mt-1.5 space-y-0.5">
              {p.notes.map((n) => (
                <p key={n.id} className="line-clamp-3 text-xs text-primary/80">
                  Note by {n.author}: {n.body}
                </p>
              ))}
            </div>
          ) : null}
          <div className="mt-2 space-y-0.5 text-[0.7rem] text-muted-foreground">
            {p.deliveredBy ? (
              <>
                <p className="whitespace-nowrap">
                  Delivered by{" "}
                  <span className="font-semibold text-teal-700 dark:text-teal-300">
                    {p.deliveredBy}
                  </span>
                </p>
                {deliveredWhen ? (
                  <p className="whitespace-nowrap">{deliveredWhen}</p>
                ) : null}
              </>
            ) : p.reviewLine ? (
              <p className="whitespace-nowrap">{p.reviewLine}</p>
            ) : null}
            <p className="whitespace-nowrap">Submitted {submittedWhen}</p>
          </div>
          <Link
            href={p.href}
            className="mt-2 block rounded-md border border-border py-1 text-center text-[0.7rem] font-semibold text-foreground transition-colors hover:border-primary hover:text-primary"
          >
            Open request →
          </Link>
        </div>
      ) : null}
    </div>
  );
}

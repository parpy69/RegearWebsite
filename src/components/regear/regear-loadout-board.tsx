import { Leaf, Plus, Shield, Swords, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  REGEAR_LOADOUTS,
  type LoadoutAccent,
  type LoadoutRow,
  type RegearLoadout,
} from "@/lib/regear-loadout";

const ICONS: Record<LoadoutAccent, LucideIcon> = {
  healer: Leaf,
  dps: Swords,
  tank: Shield,
  support: Plus,
};

const THEME: Record<
  LoadoutAccent,
  {
    header: string;
    body: string;
    line: string;
    muted: string;
    highlight: string;
  }
> = {
  healer: {
    header: "bg-[#1f6b3a] text-white",
    body: "bg-[#e8f4ea] text-[#14331e] dark:bg-[#102418] dark:text-[#d5ecd8]",
    line: "border-[#b7d8bc] dark:border-[#1f4a2e]",
    muted: "text-[#2d6a40] dark:text-[#8fc99c]",
    highlight: "bg-[#8fd19a] font-bold text-[#14532d] dark:bg-[#2f7a48] dark:text-white",
  },
  dps: {
    header: "bg-[#7a1f32] text-white",
    body: "bg-[#f8e6ea] text-[#3a121c] dark:bg-[#241014] dark:text-[#f3d4da]",
    line: "border-[#e8c0c8] dark:border-[#5a2430]",
    muted: "text-[#8a3044] dark:text-[#e09aaa]",
    highlight: "bg-[#f0a8b8] font-bold text-[#5a1524] dark:bg-[#a33a52] dark:text-white",
  },
  tank: {
    header: "bg-[#1e4d8c] text-white",
    body: "bg-[#e4eef8] text-[#14273f] dark:bg-[#101a28] dark:text-[#d4e3f4]",
    line: "border-[#b5cce4] dark:border-[#243a58]",
    muted: "text-[#2a5080] dark:text-[#8fb0d4]",
    highlight: "bg-[#8eb8e8] font-bold text-[#14325a] dark:bg-[#2b6cb0] dark:text-white",
  },
  support: {
    header: "bg-[#8a6a12] text-white",
    body: "bg-[#f6edc8] text-[#3a3008] dark:bg-[#241e0c] dark:text-[#efe3b0]",
    line: "border-[#e0d08a] dark:border-[#4a4018]",
    muted: "text-[#7a6214] dark:text-[#d4c06a]",
    highlight: "bg-[#e8d56a] font-bold text-[#4a3c08] dark:bg-[#a88820] dark:text-white",
  },
};

function isTierValue(value: string): boolean {
  return /^T\d+$/i.test(value);
}

function t10Highlighted(row: LoadoutRow): boolean {
  return isTierValue(row.t10) && row.t10 !== row.normal;
}

export function RegearLoadoutBoard() {
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
      {REGEAR_LOADOUTS.map((card) => (
        <LoadoutCard key={card.id} card={card} />
      ))}
    </div>
  );
}

function LoadoutCard({ card }: { card: RegearLoadout }) {
  const theme = THEME[card.id];
  const Icon = ICONS[card.id];

  return (
    <article
      className={cn(
        "flex flex-col overflow-hidden rounded-md border shadow-panel",
        theme.line,
        theme.body,
      )}
    >
      <header
        className={cn(
          "flex items-center justify-center gap-2 px-3 py-2.5 font-display text-lg font-bold uppercase tracking-widest",
          theme.header,
        )}
      >
        <Icon className="h-5 w-5" aria-hidden />
        {card.name}
      </header>

      <LoadoutTable
        theme={theme}
        labelHeader="Item"
        rows={card.slots}
      />

      <div className={cn("px-3 py-1.5 text-center text-[0.7rem] font-bold uppercase tracking-[0.2em]", theme.header)}>
        Exceptions
      </div>

      {card.exceptions.map((group, i) => (
        <LoadoutTable
          key={`${card.id}-ex-${i}`}
          theme={theme}
          labelHeader={group.labelHeader ?? "Item"}
          rows={group.rows}
        />
      ))}

      {card.note ? (
        <p className={cn("px-3 py-2 text-[0.7rem] leading-snug", theme.muted)}>
          <span className="font-semibold">Note: </span>
          {card.note}
        </p>
      ) : null}
    </article>
  );
}

function LoadoutTable({
  theme,
  labelHeader,
  rows,
}: {
  theme: (typeof THEME)[LoadoutAccent];
  labelHeader: string;
  rows: LoadoutRow[];
}) {
  return (
    <table className="w-full table-fixed text-sm">
      <thead>
        <tr className={cn("border-b text-[0.65rem] uppercase tracking-widest", theme.line, theme.muted)}>
          <th className="px-3 py-1.5 text-left font-semibold">{labelHeader}</th>
          <th className="w-[22%] px-1 py-1.5 text-center font-semibold">Normal</th>
          <th className="w-[28%] px-1 py-1.5 text-center font-semibold">T10</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.label} className={cn("border-b last:border-b-0", theme.line)}>
            <td className="px-3 py-1.5 font-medium">{row.label}</td>
            <td
              className={cn(
                "px-1 py-1.5 text-center tabular-nums",
                row.highlightNormal && theme.highlight,
              )}
            >
              {row.normal}
            </td>
            <td
              className={cn(
                "px-1 py-1.5 text-center",
                isTierValue(row.t10) ? "tabular-nums" : "text-[0.7rem] font-semibold",
                t10Highlighted(row) && theme.highlight,
              )}
            >
              {row.t10 || "\u00a0"}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

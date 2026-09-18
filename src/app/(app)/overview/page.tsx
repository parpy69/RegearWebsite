import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/container";
import { RegearLoadoutBoard } from "@/components/regear/regear-loadout-board";

export const metadata: Metadata = { title: "Overview" };
export const dynamic = "force-dynamic";

const RULES = [
  "Wear at least 7.2 or 8.2 food. Below that = no regear.",
  "Wear the tiers on this list. Below the listed tier = denied.",
  "Higher tier is optional. We still only regear the tiers shown.",
] as const;

export default function OverviewPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Regear list"
        title="Overview"
        description="What we regear per role. Normal is the default. T10 is for members with the T10 regear flag."
      />

      <div className="surface-panel border-warning/40 bg-warning/5 px-5 py-4">
        <p className="text-[0.65rem] font-semibold uppercase tracking-[0.2em] text-warning">
          Regear rules
        </p>
        <ul className="mt-3 space-y-2 text-sm text-foreground">
          {RULES.map((rule) => (
            <li key={rule} className="flex gap-2">
              <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-warning" />
              <span>{rule}</span>
            </li>
          ))}
        </ul>
      </div>

      <RegearLoadoutBoard />
    </div>
  );
}

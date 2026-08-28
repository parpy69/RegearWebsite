import type { Metadata } from "next";
import { UserRole } from "@prisma/client";
import { requireMinRole } from "@/lib/auth";
import { PageHeader } from "@/components/ui/container";
import { TallyTable } from "@/components/regear/tally-table";
import { categoryTotals, globalTotals } from "@/lib/aggregation";
import { listCategories } from "@/lib/categories";

export const metadata: Metadata = { title: "Item totals" };
export const dynamic = "force-dynamic";

export default async function TotalsPage() {
  await requireMinRole(UserRole.OFFICER);

  const categories = await listCategories();
  const [everything, ...perCategory] = await Promise.all([
    globalTotals(),
    ...categories.map((c) => categoryTotals(c.slug)),
  ]);

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow="Officer • Totals"
        title="All-time item requirements"
        description="Every APPROVED and REGEARED submission across every category, ever. Use this to plan long-running crafting jobs."
      />

      <TallyTable
        title="Guild-wide totals"
        eyebrow="All categories · all time"
        aggregates={everything}
        emptyLabel="No approved submissions on record yet."
      />

      <section className="space-y-3">
        <div className="border-b border-border/60 pb-2">
          <h2 className="font-display text-lg font-semibold tracking-wide text-foreground">
            Per category
          </h2>
        </div>
        <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
          {categories.map((c, idx) => (
            <TallyTable
              key={c.id}
              title={c.name}
              eyebrow={c.slug}
              aggregates={perCategory[idx] ?? []}
              emptyLabel="No submissions in this category yet."
            />
          ))}
        </div>
      </section>
    </div>
  );
}

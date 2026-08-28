import type { Metadata } from "next";
import { UserRole } from "@prisma/client";
import { requireMinRole } from "@/lib/auth";
import { PageHeader } from "@/components/ui/container";
import { TallyTable } from "@/components/regear/tally-table";
import { categoryTotals } from "@/lib/aggregation";
import { listCategories } from "@/lib/categories";

export const metadata: Metadata = { title: "Tally" };
export const dynamic = "force-dynamic";

export default async function TallyPage() {
  await requireMinRole(UserRole.OFFICER);

  const categories = await listCategories();
  const perCategory = await Promise.all(
    categories.map((c) => categoryTotals(c.slug)),
  );

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow="Officer • Tally"
        title="All-time tally"
        description="Every APPROVED and REGEARED submission across every category."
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

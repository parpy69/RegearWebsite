import type { Metadata } from "next";
import { UserRole } from "@prisma/client";
import { requireMinRole } from "@/lib/auth";
import { listCatalogItems } from "@/lib/item-catalog";
import { loadStock } from "@/lib/stock";
import { PageHeader } from "@/components/ui/container";
import { StockPanel } from "@/components/admin/stock-panel";

export const metadata: Metadata = { title: "Guild Inventory" };
export const dynamic = "force-dynamic";

/** Admin-only: regear pieces left in the guild vault. */
export default async function GuildInventoryPage() {
  await requireMinRole(UserRole.ADMIN);
  const [stock, items] = await Promise.all([loadStock(), listCatalogItems()]);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Admin"
        title="Guild Inventory"
        description="Pieces left for regears. Ticking Dropped on a tally takes them out; unticking puts them back. Gucci Return is not included."
      />
      <StockPanel stock={stock} items={items} />
    </div>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { UserRole } from "@prisma/client";
import { requireMinRole } from "@/lib/auth";
import { loadStock } from "@/lib/stock";
import { PageHeader } from "@/components/ui/container";
import { StockPanel } from "@/components/admin/stock-panel";

export const metadata: Metadata = { title: "Guild Inventory" };
export const dynamic = "force-dynamic";

/** Admin-only: regear pieces left in the guild vault. */
export default async function GuildInventoryPage() {
  await requireMinRole(UserRole.ADMIN);
  const stock = await loadStock();

  return (
    <div className="space-y-6">
      <Link
        href="/officer/tally"
        className="inline-flex items-center gap-1.5 text-xs uppercase tracking-widest text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> Tally
      </Link>
      <PageHeader
        eyebrow="Admin • Tally"
        title="Guild Inventory"
        description="Pieces left for regears. Ticking Dropped on a tally takes them out; unticking puts them back. Gucci Return is not included."
      />
      <StockPanel stock={stock} />
    </div>
  );
}

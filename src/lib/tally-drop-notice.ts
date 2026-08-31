import { prisma } from "@/lib/prisma";
import { tallyRangeQuery } from "@/lib/tally-range";
import type { TallyDropNoticeCard } from "@/lib/tally-drop";

export async function listOpenDropNotices(): Promise<TallyDropNoticeCard[]> {
  const rows = await prisma.tallyDropNotice.findMany({
    where: { clearedAt: null },
    orderBy: { postedAt: "desc" },
    take: 20,
    select: {
      id: true,
      rangeKey: true,
      rangeLabel: true,
      fromIso: true,
      toIso: true,
      itemCount: true,
      postedAt: true,
      postedBy: { select: { albionName: true } },
      category: { select: { name: true, slug: true } },
    },
  });

  return rows.map((r) => ({
    id: r.id,
    categoryName: r.category.name,
    categorySlug: r.category.slug,
    rangeKey: r.rangeKey,
    rangeLabel: r.rangeLabel,
    itemCount: r.itemCount,
    postedAt: r.postedAt.toISOString(),
    postedByName: r.postedBy.albionName,
    href: `/officer/tally/${r.category.slug}${tallyRangeQuery(r.fromIso, r.toIso)}`,
  }));
}

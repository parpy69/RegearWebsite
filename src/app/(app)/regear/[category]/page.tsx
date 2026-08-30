import { notFound, redirect } from "next/navigation";
import { isThreadCategorySlug } from "@/lib/categories";
import { guildToday } from "@/lib/threads";
import { formatDateOnly } from "@/lib/date";

export const dynamic = "force-dynamic";

/**
 * `/regear/<category>` — bounce to today's thread. This keeps clean short
 * URLs like `/regear/dps` working while the canonical URL always includes
 * the date (`/regear/dps/2026-08-28`).
 */
export default async function CategoryRedirect({
  params,
}: {
  params: Promise<{ category: string }>;
}) {
  const { category } = await params;
  if (!isThreadCategorySlug(category)) notFound();
  const todayIso = formatDateOnly(guildToday());
  redirect(`/regear/${category}/${todayIso}`);
}

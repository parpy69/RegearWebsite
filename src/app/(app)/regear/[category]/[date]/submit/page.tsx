import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireActiveSession } from "@/lib/auth";
import { env } from "@/lib/env";
import { formatDateLong, formatDateOnly, parseDateOnly } from "@/lib/date";
import { getCategoryBySlug, isThreadCategorySlug } from "@/lib/categories";
import { getUserCategorySlugs, userCanAccessCategorySlug } from "@/lib/category-access";
import { getEligibilityForUser } from "@/lib/eligibility";
import { hasBsShoeTierException, unlocksAllItemTiers } from "@/lib/item-tier-locks";
import { findThread, getOrCreateThread, guildToday } from "@/lib/threads";
import { PageHeader } from "@/components/ui/container";
import { ThreadLockedBanner } from "@/components/regear/thread-locked-banner";
import { SubmissionForm } from "@/components/regear/submission-form";

export const dynamic = "force-dynamic";

interface Params {
  category: string;
  date: string;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<Params>;
}): Promise<Metadata> {
  const { category } = await params;
  return { title: `Submit regear · ${category.toUpperCase()}` };
}

export default async function SubmitPage({
  params,
}: {
  params: Promise<Params>;
}) {
  const session = await requireActiveSession();

  const { category: categorySlug, date: dateParam } = await params;
  if (!isThreadCategorySlug(categorySlug)) notFound();

  const allowed = await userCanAccessCategorySlug({
    userId: session.user.id,
    role: session.user.role,
    categorySlug,
  });
  if (!allowed) notFound();

  const [slugs, eligibility] = await Promise.all([
    getUserCategorySlugs(session.user.id),
    getEligibilityForUser(session.user.id),
  ]);
  const allowBsShoeTiers = hasBsShoeTierException(slugs, categorySlug);

  const date = parseDateOnly(dateParam);
  if (!date) notFound();

  const today = guildToday();
  if (date.getTime() > today.getTime()) {
    // No submitting for the future — bounce them back to the thread.
    redirect(`/regear/${categorySlug}/${formatDateOnly(today)}`);
  }

  const category = await getCategoryBySlug(categorySlug);
  if (!category) notFound();

  const dateIso = formatDateOnly(date);
  const threadHref = `/regear/${categorySlug}/${dateIso}`;

  const viewingToday = dateIso === formatDateOnly(today);
  const threadResult = viewingToday
    ? await getOrCreateThread(categorySlug, date)
    : await findThread(categorySlug, date);
  if (threadResult?.thread.isLocked) {
    redirect(threadHref);
  }

  return (
    <div className="space-y-8">
      <Link
        href={threadHref}
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to thread
      </Link>

      <PageHeader
        eyebrow={`${category.name} · ${dateIso}`}
        title="Submit a regear"
        description={`For the ${category.name} thread on ${formatDateLong(date)} (${env.GUILD_TIMEZONE}).`}
      />

      <SubmissionForm
        mode="create"
        categorySlug={categorySlug}
        categoryName={category.name}
        date={dateIso}
        threadHref={threadHref}
        allowBsShoeTiers={allowBsShoeTiers}
        unlockAllTiers={unlocksAllItemTiers(categorySlug)}
        submitterCategorySlugs={slugs}
        eligibility={eligibility}
      />
    </div>
  );
}

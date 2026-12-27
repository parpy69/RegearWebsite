import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireActiveSession } from "@/lib/auth";
import { formatDateLong, formatDateOnly, parseDateOnly } from "@/lib/date";
import {
  getCategoryBySlug,
  isThreadCategorySlug,
  listThreadCategories,
} from "@/lib/categories";
import { getEligibilityForUser } from "@/lib/eligibility";
import { userCanAccessCategorySlug, getUserCategorySlugs } from "@/lib/category-access";
import { hasBsShoeTierException, unlocksAllItemTiers, actorUnlocksAllItemTiers } from "@/lib/item-tier-locks";
import {
  formatSubmissionStatusLabel,
  getSubmissionById,
  ocBreakClipsForDisplay,
} from "@/lib/submissions";
import { canModifySubmission, hasAtLeastRole } from "@/lib/permissions";
import { PageHeader } from "@/components/ui/container";
import { SubmissionForm } from "@/components/regear/submission-form";
import { withSubmissionFocusHash } from "@/lib/submission-focus";

export const dynamic = "force-dynamic";

interface Params {
  category: string;
  date: string;
  id: string;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<Params>;
}): Promise<Metadata> {
  const { category } = await params;
  return { title: `Edit regear · ${category.toUpperCase()}` };
}

export default async function EditSubmissionPage({
  params,
}: {
  params: Promise<Params>;
}) {
  const session = await requireActiveSession();
  const { category: categorySlug, date: dateParam, id } = await params;

  if (!isThreadCategorySlug(categorySlug)) notFound();

  const allowed = await userCanAccessCategorySlug({
    userId: session.user.id,
    role: session.user.role,
    categorySlug,
  });
  if (!allowed) notFound();

  const date = parseDateOnly(dateParam);
  if (!date) notFound();

  const submission = await getSubmissionById(id);
  if (!submission) notFound();

  // Ensure the submission actually belongs to this URL's category+date pair.
  const belongs =
    submission.regearThread.category.slug === categorySlug &&
    formatDateOnly(submission.regearThread.date) === dateParam;
  if (!belongs) {
    redirect(
      `/regear/${submission.regearThread.category.slug}/${formatDateOnly(submission.regearThread.date)}/edit/${submission.id}`,
    );
  }

  if (
    submission.regearThread.isLocked &&
    !hasAtLeastRole(session.user.role, "OFFICER")
  ) {
    redirect(`/regear/${categorySlug}/${dateParam}`);
  }

  if (
    !canModifySubmission(
      { id: session.user.id, role: session.user.role },
      { submitterId: submission.submitterId, status: submission.status },
    )
  ) {
    // The user isn't allowed to edit anymore — send them back to the thread.
    redirect(`/regear/${categorySlug}/${dateParam}`);
  }

  const category = await getCategoryBySlug(categorySlug);
  if (!category) notFound();

  const dateIso = formatDateOnly(date);
  const isOfficer = hasAtLeastRole(session.user.role, "OFFICER");
  const threadBase = `/regear/${categorySlug}/${dateIso}`;
  const threadHref = isOfficer
    ? withSubmissionFocusHash(threadBase, submission.id)
    : threadBase;
  const [slugs, eligibility, threadCategories] = await Promise.all([
    getUserCategorySlugs(submission.submitterId),
    getEligibilityForUser(submission.submitterId),
    isOfficer ? listThreadCategories() : Promise.resolve([]),
  ]);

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
        title="Edit submission"
        description={`${formatDateLong(date)} · status ${formatSubmissionStatusLabel(submission.status)}. Officers can move this ticket to another thread or CTA day.`}
      />

      <SubmissionForm
        mode="edit"
        categorySlug={categorySlug}
        categoryName={category.name}
        date={dateIso}
        threadHref={threadHref}
        pinReturnToSubmission={isOfficer}
        submitterName={submission.submitter.albionName}
        canMoveThread={isOfficer}
        threadOptions={threadCategories.map((c) => ({
          slug: c.slug,
          name: c.name,
        }))}
        eligibility={eligibility}
        submitterCategorySlugs={slugs}
        actorUnlocksAllTiers={actorUnlocksAllItemTiers(session.user.role)}
        allowBsShoeTiers={hasBsShoeTierException(slugs, categorySlug)}
        unlockAllTiers={unlocksAllItemTiers(categorySlug)}
        initial={{
          id: submission.id,
          items: submission.items.map((si) => ({
            itemId: si.itemId,
            name: si.item.name,
            tier: si.tier,
            quantity: si.quantity,
            allowedTiers: si.item.allowedTiers,
          })),
          notes: submission.notes ?? undefined,
          location: submission.location ?? undefined,
          deathTime: submission.deathTime ?? undefined,
          existingScreenshots: submission.screenshots.map((s) => ({
            id: s.id,
            url: s.url,
          })),
          existingOcBreaks: ocBreakClipsForDisplay(submission),
        }}
      />
    </div>
  );
}

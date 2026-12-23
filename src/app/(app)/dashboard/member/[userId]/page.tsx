import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { UserRole } from "@prisma/client";
import { requireMinRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { listAssignableCategories } from "@/lib/categories";
import { isOwnerRole } from "@/lib/user-admin";
import { submissionInclude } from "@/lib/submissions";
import { MemberDashboardView } from "@/components/dashboard/member-dashboard-view";

export const dynamic = "force-dynamic";

interface Params {
  userId: string;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<Params>;
}): Promise<Metadata> {
  const { userId } = await params;
  const member = await prisma.user.findUnique({
    where: { id: userId },
    select: { albionName: true },
  });
  return {
    title: member ? `${member.albionName} · Dashboard` : "Member dashboard",
  };
}

/**
 * Officer/admin peek at another member's regear dashboard (same layout as
 * /dashboard, without touching that member's "seen" watermark).
 */
export default async function MemberDashboardPage({
  params,
}: {
  params: Promise<Params>;
}) {
  const { user: actor } = await requireMinRole(UserRole.OFFICER);
  const { userId } = await params;

  if (userId === actor.id) {
    redirect("/dashboard");
  }

  const member = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      albionName: true,
      chestNumber: true,
      status: true,
      role: true,
      categoryAccess: {
        select: {
          categoryId: true,
          category: { select: { slug: true, name: true, sortOrder: true } },
        },
      },
    },
  });
  if (!member) notFound();

  const assignable = await listAssignableCategories();

  const submissions = await prisma.regearSubmission.findMany({
    where: { submitterId: member.id },
    include: submissionInclude,
    orderBy: { createdAt: "desc" },
    take: 80,
  });

  return (
    <MemberDashboardView
      member={{
        albionName: member.albionName,
        chestNumber: member.chestNumber,
        combatRoles: member.categoryAccess
          .slice()
          .sort((a, b) => a.category.sortOrder - b.category.sortOrder)
          .map((a) => ({ slug: a.category.slug, name: a.category.name })),
      }}
      roleEditor={{
        userId: member.id,
        allCategories: assignable.map((c) => ({
          id: c.id,
          slug: c.slug,
          name: c.name,
        })),
        selectedIds: member.categoryAccess.map((a) => a.categoryId),
        disabled: isOwnerRole(member.role),
        disabledReason: "Owner combat roles are locked",
      }}
      submissions={submissions}
      previousSeenAt={null}
      trackUnseen={false}
      viewingAsOfficer
    />
  );
}

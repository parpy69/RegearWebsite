import type { Metadata } from "next";
import { requireActiveSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { markDashboardSeen } from "@/lib/dashboard-notifications";
import { submissionInclude } from "@/lib/submissions";
import { MemberDashboardView } from "@/components/dashboard/member-dashboard-view";

export const metadata: Metadata = { title: "Dashboard" };
export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const { user } = await requireActiveSession();

  const [submissions, me] = await Promise.all([
    prisma.regearSubmission.findMany({
      where: { submitterId: user.id },
      include: submissionInclude,
      orderBy: { createdAt: "desc" },
      take: 80,
    }),
    prisma.user.findUnique({
      where: { id: user.id },
      select: { chestNumber: true },
    }),
  ]);

  const previousSeenAt = await markDashboardSeen(user.id);

  return (
    <MemberDashboardView
      member={{
        albionName: user.albionName,
        chestNumber: me?.chestNumber ?? null,
      }}
      submissions={submissions}
      previousSeenAt={previousSeenAt}
      trackUnseen
    />
  );
}

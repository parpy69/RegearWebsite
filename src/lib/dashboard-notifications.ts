import { prisma } from "@/lib/prisma";

const NOTIFY_STATUSES = ["APPROVED", "REJECTED", "REGEARED"] as const;

/**
 * Unseen officer actions on the member's own submissions since they last
 * opened /dashboard. `dashboardSeenAt === null` → 0 (avoids dumping history
 * the first time the feature ships).
 */
export async function countUnseenDashboardReviews(userId: string): Promise<number> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { dashboardSeenAt: true },
  });
  if (!user) return 0;

  // First touch after the feature ships: seed the watermark so we don't
  // dump historical reviews as "new".
  if (!user.dashboardSeenAt) {
    await prisma.user.update({
      where: { id: userId },
      data: { dashboardSeenAt: new Date() },
    });
    return 0;
  }

  return prisma.regearSubmission.count({
    where: {
      submitterId: userId,
      status: { in: [...NOTIFY_STATUSES] },
      reviewedAt: { gt: user.dashboardSeenAt },
    },
  });
}

/** Call when the member opens /dashboard — clears the nav badge. */
export async function markDashboardSeen(userId: string): Promise<void> {
  await prisma.user.update({
    where: { id: userId },
    data: { dashboardSeenAt: new Date() },
  });
}

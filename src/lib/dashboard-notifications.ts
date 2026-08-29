import { prisma } from "@/lib/prisma";

export const DASHBOARD_NOTIFY_STATUSES = [
  "APPROVED",
  "REJECTED",
  "REGEARED",
] as const;

/**
 * Unseen officer actions on the member's own submissions since they last
 * opened /dashboard. `dashboardSeenAt === null` → seed watermark, return 0.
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
      status: { in: [...DASHBOARD_NOTIFY_STATUSES] },
      reviewedAt: { gt: user.dashboardSeenAt },
    },
  });
}

export function isUnseenDashboardReview(
  submission: {
    status: string;
    reviewedAt: Date | null;
  },
  seenAt: Date | null,
): boolean {
  if (!seenAt || !submission.reviewedAt) return false;
  if (
    !(DASHBOARD_NOTIFY_STATUSES as readonly string[]).includes(submission.status)
  ) {
    return false;
  }
  return submission.reviewedAt.getTime() > seenAt.getTime();
}

/**
 * Bumps the watermark and returns the *previous* value so the dashboard can
 * still highlight which rows triggered this visit's notifications.
 */
export async function markDashboardSeen(userId: string): Promise<Date | null> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { dashboardSeenAt: true },
  });
  const previous = user?.dashboardSeenAt ?? null;
  await prisma.user.update({
    where: { id: userId },
    data: { dashboardSeenAt: new Date() },
  });
  return previous;
}

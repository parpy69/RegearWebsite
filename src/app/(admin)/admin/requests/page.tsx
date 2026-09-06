import type { Metadata } from "next";
import { UserRole } from "@prisma/client";
import { requireMinRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { PageHeader } from "@/components/ui/container";
import { MembershipRequestCard } from "@/components/admin/membership-request-card";
import { listAssignableCategories } from "@/lib/categories";

export const metadata: Metadata = { title: "Requests" };
export const dynamic = "force-dynamic";

/**
 * Admin-only review queue for pending guild-membership requests.
 *
 * The list is server-rendered fresh on every navigation (no caching); after
 * each approve/reject the card issues `router.refresh()`, which re-runs this
 * query and drops the just-decided row out of the list.
 *
 * Historical (approved/rejected) requests are not shown here — audit log
 * covers that use case.
 */
export default async function RequestsPage() {
  await requireMinRole(UserRole.ADMIN);

  const [requests, categories] = await Promise.all([
    prisma.guildMembershipRequest.findMany({
      where: { status: "PENDING" },
      orderBy: { createdAt: "asc" },
      include: {
        user: {
          select: {
            id: true,
            albionName: true,
            role: true,
            status: true,
          },
        },
      },
    }),
    listAssignableCategories(),
  ]);

  const categoryOptions = categories.map((c) => ({
    id: c.id,
    slug: c.slug,
    name: c.name,
  }));

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Admin"
        title="Requests"
        description="Review character-select screenshots, assign combat roles, and approve verified guild members. Rejections keep the account in PENDING so the user can retry."
      />

      {requests.length === 0 ? (
        <div className="surface-panel p-10 text-center">
          <p className="font-display text-lg font-semibold">No pending requests</p>
          <p className="mt-2 text-sm text-muted-foreground">
            Everyone who has asked for access has been reviewed. New requests
            will appear here automatically.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {requests.map((r) => (
            <MembershipRequestCard
              key={r.id}
              categories={categoryOptions}
              request={{
                id: r.id,
                ignAtRequest: r.ignAtRequest,
                screenshotUrl: r.screenshotUrl,
                createdAt: r.createdAt,
                user: {
                  id: r.user.id,
                  albionName: r.user.albionName,
                  role: r.user.role,
                  status: r.user.status,
                },
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
}

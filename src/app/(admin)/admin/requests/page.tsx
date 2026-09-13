import type { Metadata } from "next";
import { UserRole } from "@prisma/client";
import { requireMinRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { PageHeader } from "@/components/ui/container";
import { MembershipRequestCard } from "@/components/admin/membership-request-card";
import { PasswordResetRequestCard } from "@/components/admin/password-reset-request-card";
import { listAssignableCategories } from "@/lib/categories";
import { hasAtLeastRole } from "@/lib/permissions";
import { canApprovePasswordReset } from "@/lib/password-reset";

export const metadata: Metadata = { title: "Requests" };
export const dynamic = "force-dynamic";

/**
 * Officer+ queue. Password resets are visible to officers.
 * Guild membership approvals stay ADMIN+.
 */
export default async function RequestsPage() {
  const { user: actor } = await requireMinRole(UserRole.OFFICER);
  const isAdmin = hasAtLeastRole(actor.role, "ADMIN");

  const [resetRequests, membershipRequests, categories] = await Promise.all([
    prisma.passwordResetRequest.findMany({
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
    isAdmin
      ? prisma.guildMembershipRequest.findMany({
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
        })
      : Promise.resolve([]),
    isAdmin ? listAssignableCategories() : Promise.resolve([]),
  ]);

  const categoryOptions = categories.map((c) => ({
    id: c.id,
    slug: c.slug,
    name: c.name,
  }));

  return (
    <div className="space-y-10">
      <PageHeader
        eyebrow={isAdmin ? "Admin" : "Officer"}
        title="Requests"
        description={
          isAdmin
            ? "Approve password resets (one-time code) and guild membership screenshots."
            : "Approve password resets. An officer DMs the one-time code — you never set their password."
        }
      />

      <section className="space-y-4">
        <div>
          <h2 className="font-display text-lg font-semibold">Password resets</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Confirm the character-select shot matches the IGN, then issue a
            code. They redeem it on /reset.
          </p>
        </div>
        {resetRequests.length === 0 ? (
          <div className="surface-panel p-8 text-center">
            <p className="font-display text-base font-semibold">
              No pending password resets
            </p>
            <p className="mt-2 text-sm text-muted-foreground">
              Forgot-password requests from the login page land here.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {resetRequests.map((r) => {
              const gate = canApprovePasswordReset({
                actorRole: actor.role,
                targetRole: r.user.role,
              });
              return (
                <PasswordResetRequestCard
                  key={r.id}
                  canAct={gate.ok}
                  blockedReason={gate.ok ? undefined : gate.message}
                  request={{
                    id: r.id,
                    ignAtRequest: r.ignAtRequest,
                    screenshotUrl: r.screenshotUrl,
                    note: r.note,
                    createdAt: r.createdAt,
                    user: {
                      id: r.user.id,
                      albionName: r.user.albionName,
                      role: r.user.role,
                      status: r.user.status,
                    },
                  }}
                />
              );
            })}
          </div>
        )}
      </section>

      {isAdmin ? (
        <section className="space-y-4">
          <div>
            <h2 className="font-display text-lg font-semibold">
              Guild membership
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Review character-select screenshots, assign combat roles, and
              approve verified members.
            </p>
          </div>
          {membershipRequests.length === 0 ? (
            <div className="surface-panel p-8 text-center">
              <p className="font-display text-base font-semibold">
                No pending membership requests
              </p>
              <p className="mt-2 text-sm text-muted-foreground">
                New verification requests appear here automatically.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {membershipRequests.map((r) => (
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
        </section>
      ) : null}
    </div>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { UserRole, UserStatus } from "@prisma/client";
import { requireMinRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { formatDateTime } from "@/lib/utils";
import {
  assignableRolesFor,
  canChangeUserStatus,
  canKickUser,
  isOwnerRole,
} from "@/lib/user-admin";
import { PageHeader } from "@/components/ui/container";
import { Badge } from "@/components/ui/badge";
import { UserRoleSelect } from "@/components/admin/user-role-select";
import { UserStatusSelect } from "@/components/admin/user-status-select";
import { UserIgnEdit } from "@/components/admin/user-ign-edit";
import { UserKickButton } from "@/components/admin/user-kick-button";

export const metadata: Metadata = { title: "Users" };
export const dynamic = "force-dynamic";

const toneByRole: Record<UserRole, "muted" | "primary" | "success" | "warning"> = {
  MEMBER: "muted",
  OFFICER: "primary",
  ADMIN: "success",
  OWNER: "warning",
};

const toneByStatus: Record<
  UserStatus,
  "muted" | "primary" | "success" | "warning" | "destructive"
> = {
  ACTIVE: "success",
  PENDING: "warning",
  SUSPENDED: "warning",
  REJECTED: "muted",
  REMOVED: "destructive",
};

/**
 * Roster management for the admin team.
 *
 * Guardrails (mirrored server-side):
 *   - OWNER cannot be kicked / role-changed / status-changed by anyone.
 *   - Only OWNER can promote/demote ADMINs or kick ADMINs.
 *   - ADMINs may only move MEMBER ↔ OFFICER.
 */
export default async function UsersPage() {
  const { user: actor } = await requireMinRole(UserRole.ADMIN);

  const users = await prisma.user.findMany({
    orderBy: [{ status: "asc" }, { role: "desc" }, { createdAt: "asc" }],
    select: {
      id: true,
      albionName: true,
      role: true,
      status: true,
      createdAt: true,
      updatedAt: true,
      lastLoginAt: true,
    },
  });

  const pendingRequestCount = await prisma.guildMembershipRequest.count({
    where: { status: "PENDING" },
  });

  const pendingCount = users.filter((u) => u.status === UserStatus.PENDING).length;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Admin"
        title="Users"
        description="Approve new signups, promote officers, and manage the guild roster."
      />

      {pendingRequestCount > 0 ? (
        <Link
          href="/admin/requests"
          className="surface-panel flex items-center justify-between gap-4 border-primary/40 bg-primary/5 px-6 py-4 transition hover:border-primary hover:bg-primary/10"
        >
          <div>
            <div className="text-sm font-medium text-primary">
              {pendingRequestCount} verification request
              {pendingRequestCount === 1 ? "" : "s"} awaiting review
            </div>
            <div className="text-xs text-muted-foreground">
              Open the Requests page to approve or reject with screenshots.
            </div>
          </div>
          <span className="text-xs uppercase tracking-widest text-primary">
            Review →
          </span>
        </Link>
      ) : pendingCount > 0 ? (
        <div className="surface-panel flex items-center justify-between gap-4 border-warning/40 bg-warning/5 px-6 py-4">
          <div>
            <div className="text-sm font-medium text-warning">
              {pendingCount} account{pendingCount === 1 ? "" : "s"} in PENDING status
            </div>
            <div className="text-xs text-muted-foreground">
              Waiting to submit a verification request, or a request has been
              rejected. Set their status to <span className="font-mono">ACTIVE</span>{" "}
              directly if you already know them.
            </div>
          </div>
        </div>
      ) : null}

      <div className="surface-panel overflow-hidden">
        <div className="hidden grid-cols-[minmax(0,2fr)_140px_140px_minmax(0,1.4fr)_minmax(0,1.4fr)_88px] gap-4 border-b border-border px-6 py-3 text-[0.65rem] font-semibold uppercase tracking-[0.2em] text-muted-foreground md:grid">
          <div>Albion IGN</div>
          <div>Role</div>
          <div>Status</div>
          <div>Joined</div>
          <div>Last login</div>
          <div>Actions</div>
        </div>

        <ul className="divide-y divide-border">
          {users.map((u) => {
            const isSelf = u.id === actor.id;
            const allowedRoles = assignableRolesFor(
              actor.role,
              { id: u.id, role: u.role },
              actor.id,
            );
            const roleLocked = allowedRoles.length === 0;
            const roleLockReason = isSelf
              ? "You can't change your own role"
              : isOwnerRole(u.role)
                ? "Owner role is locked"
                : u.role === UserRole.ADMIN
                  ? "Only the owner can change admin roles"
                  : "You can't change this role";

            const kickGate = canKickUser({
              actor: { id: actor.id, role: actor.role },
              target: { id: u.id, role: u.role },
            });
            const statusGate = canChangeUserStatus({
              actor: { id: actor.id, role: actor.role },
              target: { id: u.id, role: u.role },
              nextStatus: "SUSPENDED",
              selfId: actor.id,
            });

            return (
              <li
                key={u.id}
                className="grid grid-cols-1 gap-3 px-6 py-4 md:grid-cols-[minmax(0,2fr)_140px_140px_minmax(0,1.4fr)_minmax(0,1.4fr)_88px] md:items-center md:gap-4"
              >
                <div className="min-w-0">
                  <UserIgnEdit userId={u.id} currentIgn={u.albionName} />
                  {isSelf ? (
                    <span className="ml-2 font-sans text-[0.65rem] uppercase tracking-widest text-primary/80">
                      you
                    </span>
                  ) : null}
                  <div className="mt-1 flex items-center gap-1.5 md:hidden">
                    <Badge tone={toneByRole[u.role]}>{u.role}</Badge>
                    <Badge tone={toneByStatus[u.status]}>{u.status}</Badge>
                  </div>
                </div>
                <div>
                  <UserRoleSelect
                    userId={u.id}
                    currentRole={u.role}
                    allowedRoles={allowedRoles}
                    disabled={roleLocked}
                    disabledReason={roleLockReason}
                  />
                </div>
                <div>
                  <UserStatusSelect
                    userId={u.id}
                    currentStatus={u.status}
                    disabled={!statusGate.ok}
                    disabledReason={!statusGate.ok ? statusGate.message : undefined}
                  />
                </div>
                <div className="hidden text-xs text-muted-foreground md:block">
                  {formatDateTime(u.createdAt)}
                </div>
                <div className="hidden text-xs text-muted-foreground md:block">
                  {u.lastLoginAt ? formatDateTime(u.lastLoginAt) : "—"}
                </div>
                <div>
                  <UserKickButton
                    userId={u.id}
                    albionName={u.albionName}
                    disabled={!kickGate.ok}
                    disabledReason={!kickGate.ok ? kickGate.message : undefined}
                  />
                </div>
              </li>
            );
          })}
        </ul>

        {users.length === 0 ? (
          <div className="p-10 text-center text-sm text-muted-foreground">
            No users yet.
          </div>
        ) : null}
      </div>
    </div>
  );
}

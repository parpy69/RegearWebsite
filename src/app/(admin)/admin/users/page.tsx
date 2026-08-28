import type { Metadata } from "next";
import { UserRole, UserStatus } from "@prisma/client";
import { requireMinRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { formatDateTime } from "@/lib/utils";
import { PageHeader } from "@/components/ui/container";
import { Badge } from "@/components/ui/badge";
import { UserRoleSelect } from "@/components/admin/user-role-select";
import { UserStatusSelect } from "@/components/admin/user-status-select";

export const metadata: Metadata = { title: "Users" };
export const dynamic = "force-dynamic";

const toneByRole: Record<UserRole, "muted" | "primary" | "success"> = {
  MEMBER: "muted",
  OFFICER: "primary",
  ADMIN: "success",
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

export default async function UsersPage() {
  const { user: actor } = await requireMinRole(UserRole.ADMIN);

  const users = await prisma.user.findMany({
    orderBy: [{ status: "asc" }, { role: "asc" }, { createdAt: "asc" }],
    select: {
      id: true,
      albionName: true,
      role: true,
      status: true,
      createdAt: true,
      updatedAt: true,
    },
  });

  const activeAdminCount = users.filter(
    (u) => u.role === UserRole.ADMIN && u.status === UserStatus.ACTIVE,
  ).length;
  const pendingCount = users.filter((u) => u.status === UserStatus.PENDING).length;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Admin"
        title="Users"
        description="Approve new signups, promote officers, and manage the guild roster."
      />

      {pendingCount > 0 ? (
        <div className="surface-panel flex items-center justify-between gap-4 border-warning/40 bg-warning/5 px-6 py-4">
          <div>
            <div className="text-sm font-medium text-warning">
              {pendingCount} account{pendingCount === 1 ? "" : "s"} waiting for verification
            </div>
            <div className="text-xs text-muted-foreground">
              Set their status to <span className="font-mono">ACTIVE</span> to
              let them submit regears.
            </div>
          </div>
        </div>
      ) : null}

      <div className="surface-panel overflow-hidden">
        <div className="hidden grid-cols-[minmax(0,2fr)_140px_140px_minmax(0,1.5fr)] gap-4 border-b border-border px-6 py-3 text-[0.65rem] font-semibold uppercase tracking-[0.2em] text-muted-foreground md:grid">
          <div>Albion IGN</div>
          <div>Role</div>
          <div>Status</div>
          <div>Joined</div>
        </div>

        <ul className="divide-y divide-border">
          {users.map((u) => {
            const isSelf = u.id === actor.id;
            const isLastAdmin =
              u.role === UserRole.ADMIN &&
              u.status === UserStatus.ACTIVE &&
              activeAdminCount <= 1;
            return (
              <li
                key={u.id}
                className="grid grid-cols-1 gap-3 px-6 py-4 md:grid-cols-[minmax(0,2fr)_140px_140px_minmax(0,1.5fr)] md:items-center md:gap-4"
              >
                <div className="min-w-0">
                  <p className="truncate font-mono text-sm font-medium text-foreground">
                    {u.albionName}
                    {isSelf ? (
                      <span className="ml-2 font-sans text-[0.65rem] uppercase tracking-widest text-primary/80">
                        you
                      </span>
                    ) : null}
                  </p>
                  <div className="mt-1 flex items-center gap-1.5 md:hidden">
                    <Badge tone={toneByRole[u.role]}>{u.role}</Badge>
                    <Badge tone={toneByStatus[u.status]}>{u.status}</Badge>
                  </div>
                </div>
                <div>
                  <UserRoleSelect
                    userId={u.id}
                    currentRole={u.role}
                    disabled={isSelf || isLastAdmin}
                    disabledReason={
                      isSelf
                        ? "You can't change your own role"
                        : isLastAdmin
                          ? "There must be at least one active admin"
                          : undefined
                    }
                  />
                </div>
                <div>
                  <UserStatusSelect
                    userId={u.id}
                    currentStatus={u.status}
                    disabled={isSelf || isLastAdmin}
                    disabledReason={
                      isSelf
                        ? "You can't change your own status"
                        : isLastAdmin
                          ? "This is the only active admin"
                          : undefined
                    }
                  />
                </div>
                <div className="hidden items-center gap-2 text-xs text-muted-foreground md:flex">
                  <Badge tone={toneByRole[u.role]}>{u.role}</Badge>
                  <Badge tone={toneByStatus[u.status]}>{u.status}</Badge>
                  <span>{formatDateTime(u.createdAt)}</span>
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

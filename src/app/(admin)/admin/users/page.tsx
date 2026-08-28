import type { Metadata } from "next";
import { UserRole } from "@prisma/client";
import { requireMinRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { formatDateTime } from "@/lib/utils";
import { PageHeader } from "@/components/ui/container";
import { Badge } from "@/components/ui/badge";
import { UserRoleSelect } from "@/components/admin/user-role-select";

export const metadata: Metadata = { title: "Users" };
export const dynamic = "force-dynamic";

const toneByRole: Record<UserRole, "muted" | "primary" | "success"> = {
  MEMBER: "muted",
  OFFICER: "primary",
  ADMIN: "success",
};

export default async function UsersPage() {
  const { user: actor } = await requireMinRole(UserRole.ADMIN);

  const users = await prisma.user.findMany({
    orderBy: [{ role: "asc" }, { createdAt: "asc" }],
    select: {
      id: true,
      email: true,
      name: true,
      albionName: true,
      role: true,
      createdAt: true,
      updatedAt: true,
    },
  });

  const adminCount = users.filter((u) => u.role === UserRole.ADMIN).length;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Admin"
        title="Users"
        description="Promote officers, revoke access, and keep the guild roster tidy."
      />

      <div className="surface-panel overflow-hidden">
        <div className="hidden grid-cols-[minmax(0,2fr)_minmax(0,1.5fr)_minmax(0,2fr)_140px_minmax(0,1.5fr)] gap-4 border-b border-border px-6 py-3 text-[0.65rem] font-semibold uppercase tracking-[0.2em] text-muted-foreground md:grid">
          <div>User</div>
          <div>Albion</div>
          <div>Email</div>
          <div>Role</div>
          <div>Joined</div>
        </div>

        <ul className="divide-y divide-border">
          {users.map((u) => {
            const isSelf = u.id === actor.id;
            const isLastAdmin = u.role === UserRole.ADMIN && adminCount <= 1;
            return (
              <li
                key={u.id}
                className="grid grid-cols-1 gap-3 px-6 py-4 md:grid-cols-[minmax(0,2fr)_minmax(0,1.5fr)_minmax(0,2fr)_140px_minmax(0,1.5fr)] md:items-center md:gap-4"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-foreground">
                    {u.name}
                    {isSelf ? (
                      <span className="ml-2 text-[0.65rem] uppercase tracking-widest text-primary/80">
                        you
                      </span>
                    ) : null}
                  </p>
                  <p className="truncate text-xs text-muted-foreground md:hidden">
                    {u.email}
                  </p>
                </div>
                <div className="truncate font-mono text-xs text-foreground">
                  {u.albionName}
                </div>
                <div className="hidden truncate font-mono text-xs text-muted-foreground md:block">
                  {u.email}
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
                          ? "There must be at least one admin"
                          : undefined
                    }
                  />
                </div>
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Badge tone={toneByRole[u.role]}>{u.role}</Badge>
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

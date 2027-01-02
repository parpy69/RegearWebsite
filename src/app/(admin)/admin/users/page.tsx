import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { UserRole, UserStatus } from "@prisma/client";
import { requireMinRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { listAssignableCategories, listCustomRoles } from "@/lib/categories";
import { categoryHasThreads } from "@/lib/category-seeds";
import { hasAtLeastRole } from "@/lib/permissions";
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
import { UserCategoryRoles } from "@/components/admin/user-category-roles";
import { ChestSyncSection } from "@/components/admin/chest-sync-section";
import { AlbionSyncPanel } from "@/components/admin/albion-sync-panel";
import { RoleManager } from "@/components/admin/role-manager";
import { UserEligibilityButton } from "@/components/admin/user-eligibility-button";
import { UserChestEdit } from "@/components/admin/user-chest-edit";
import { DeactivatedList } from "@/components/admin/deactivated-list";
import { UsersFilterBar } from "@/components/admin/users-filter-bar";
import { UsersIgnSearch } from "@/components/admin/users-ign-search";
import {
  orderByForUserSort,
  resolveUserSort,
} from "@/lib/users-filter";
import { cn } from "@/lib/utils";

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

/** Short date for the roster ("Aug 29, 2026"). */
function shortDate(d: Date): string {
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

/** Accounts that can't use the site anymore; listed in their own tab. */
const DEACTIVATED: UserStatus[] = [
  UserStatus.REMOVED,
  UserStatus.SUSPENDED,
  UserStatus.REJECTED,
];
const MEMBERS: UserStatus[] = [UserStatus.ACTIVE, UserStatus.PENDING];

const STATUS_FILTERS = new Set<string>(Object.values(UserStatus));

/**
 * Roster + thread-role assignment.
 * OFFICER+ can set category (thread) roles.
 * ADMIN+ can also change guild role / status / kick.
 */
export default async function UsersPage({
  searchParams,
}: {
  searchParams: Promise<{
    status?: string;
    sort?: string;
    role?: string;
    tab?: string;
  }>;
}) {
  const { user: actor } = await requireMinRole(UserRole.OFFICER);
  const isAdminStaff = hasAtLeastRole(actor.role, "ADMIN");

  const raw = await searchParams;
  const rawStatus =
    raw.status && raw.status !== "all" && STATUS_FILTERS.has(raw.status)
      ? (raw.status as UserStatus)
      : null;
  const showDeactivated =
    raw.tab === "deactivated" ||
    (!raw.tab && rawStatus !== null && DEACTIVATED.includes(rawStatus));
  const tabStatuses = showDeactivated ? DEACTIVATED : MEMBERS;
  const statusFilter =
    rawStatus && tabStatuses.includes(rawStatus) ? rawStatus : null;
  const sort = resolveUserSort(raw.sort);

  const categories = await listAssignableCategories();

  // Role filter: a role slug, "none" (no roles at all) or all (default).
  const roleCategory =
    raw.role && raw.role !== "all" && raw.role !== "none"
      ? (categories.find((c) => c.slug === raw.role) ?? null)
      : null;
  const roleFilter: "all" | "none" | string =
    raw.role === "none" ? "none" : roleCategory ? roleCategory.slug : "all";
  const roleWhere =
    roleFilter === "none"
      ? { categoryAccess: { none: {} } }
      : roleCategory
        ? { categoryAccess: { some: { categoryId: roleCategory.id } } }
        : {};

  const users = await prisma.user.findMany({
    where: { status: statusFilter ?? { in: tabStatuses }, ...roleWhere },
    orderBy: orderByForUserSort(sort),
    select: {
      id: true,
      albionName: true,
      role: true,
      status: true,
      chestNumber: true,
      createdAt: true,
      updatedAt: true,
      lastLoginAt: true,
      categoryAccess: { select: { categoryId: true } },
    },
  });

  const [memberTotal, deactivatedTotal, regearCounts] = await Promise.all([
    prisma.user.count({ where: { status: { in: MEMBERS } } }),
    prisma.user.count({ where: { status: { in: DEACTIVATED } } }),
    showDeactivated
      ? prisma.regearSubmission.groupBy({
          by: ["submitterId", "status"],
          where: { submitterId: { in: users.map((u) => u.id) } },
          _count: { _all: true },
          _max: { createdAt: true },
        })
      : Promise.resolve([]),
  ]);

  const [pendingMembershipCount, pendingResetCount] = await Promise.all([
    isAdminStaff
      ? prisma.guildMembershipRequest.count({
          where: { status: "PENDING" },
        })
      : Promise.resolve(0),
    prisma.passwordResetRequest.count({
      where: { status: "PENDING" },
    }),
  ]);
  const pendingRequestCount = pendingMembershipCount + pendingResetCount;

  const pendingCount = statusFilter || roleFilter !== "all"
    ? 0
    : users.filter((u) => u.status === UserStatus.PENDING).length;

  // Admin-created roles + how many members hold each (admins manage these).
  const customRoles = isAdminStaff ? await listCustomRoles() : [];
  const customRoleCounts =
    customRoles.length > 0
      ? await prisma.userCategoryAccess.groupBy({
          by: ["categoryId"],
          where: { categoryId: { in: customRoles.map((r) => r.id) } },
          _count: { _all: true },
        })
      : [];
  const customRoleRows = customRoles.map((r) => ({
    id: r.id,
    name: r.name,
    hasThread: categoryHasThreads(r.slug),
    memberCount:
      customRoleCounts.find((c) => c.categoryId === r.id)?._count._all ?? 0,
  }));

  const categoryOptions = categories.map((c) => ({
    id: c.id,
    slug: c.slug,
    name: c.name,
  }));

  const filterValue = statusFilter ?? "all";
  const roleOptionsForFilter = [
    { value: "all", label: "All roles" },
    ...categories.map((c) => ({ value: c.slug, label: c.name })),
    { value: "none", label: "No role" },
  ];
  const roleLabel =
    roleFilter === "all"
      ? null
      : roleFilter === "none"
        ? "No role"
        : (roleCategory?.name ?? null);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={isAdminStaff ? "Admin" : "Officer"}
        title="Users"
        description={
          isAdminStaff
            ? "Assign combat roles, chest numbers, promote officers, and manage the guild roster."
            : "Assign combat roles and chest numbers for each member."
        }
      />

      {pendingRequestCount > 0 ? (
        <Link
          href="/admin/requests"
          className="surface-panel flex items-center justify-between gap-4 border-primary/40 bg-primary/5 px-6 py-4 transition hover:border-primary hover:bg-primary/10"
        >
          <div>
            <div className="text-sm font-medium text-primary">
              {pendingRequestCount} request
              {pendingRequestCount === 1 ? "" : "s"} awaiting review
            </div>
            <div className="text-xs text-muted-foreground">
              {pendingResetCount > 0
                ? `${pendingResetCount} password reset${pendingResetCount === 1 ? "" : "s"}`
                : null}
              {pendingResetCount > 0 && pendingMembershipCount > 0 ? " · " : null}
              {pendingMembershipCount > 0
                ? `${pendingMembershipCount} membership${pendingMembershipCount === 1 ? "" : "s"}`
                : null}
              {" — open Requests to review screenshots."}
            </div>
          </div>
          <span className="text-xs uppercase tracking-widest text-primary">
            Review →
          </span>
        </Link>
      ) : isAdminStaff && pendingCount > 0 ? (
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

      {showDeactivated ? null : (
        <>
          <ChestSyncSection />

          <AlbionSyncPanel />

          {isAdminStaff ? <RoleManager roles={customRoleRows} /> : null}
        </>
      )}

      <nav aria-label="User lists" className="flex flex-wrap gap-2">
        {[
          { href: "/admin/users", label: "Members", total: memberTotal, on: !showDeactivated },
          {
            href: "/admin/users?tab=deactivated",
            label: "Deactivated",
            total: deactivatedTotal,
            on: showDeactivated,
          },
        ].map((t) => (
          <Link
            key={t.label}
            href={t.href}
            aria-current={t.on ? "page" : undefined}
            className={cn(
              "rounded-md border px-3.5 py-1.5 text-sm font-medium transition-colors",
              t.on
                ? "border-amber-300/80 bg-amber-100/60 text-amber-900 dark:bg-amber-400/15 dark:text-amber-200"
                : "border-border/70 text-muted-foreground hover:text-foreground",
            )}
          >
            {t.label} <span className="ml-1 tabular-nums opacity-70">{t.total}</span>
          </Link>
        ))}
      </nav>

      <div className="surface-panel overflow-visible">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-6 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[0.65rem] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
              Filter
            </span>
            <Suspense fallback={null}>
              <UsersFilterBar
                status={filterValue}
                statuses={tabStatuses}
                sort={sort}
                role={roleFilter}
                roleOptions={roleOptionsForFilter}
              />
            </Suspense>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <UsersIgnSearch
              users={users.map((u) => ({
                id: u.id,
                albionName: u.albionName,
              }))}
              filtered={Boolean(statusFilter) || roleFilter !== "all"}
              otherTab={showDeactivated ? "Members" : "Deactivated"}
            />
            <span className="text-xs text-muted-foreground">
              {users.length} user{users.length === 1 ? "" : "s"}
              {statusFilter ? ` · ${statusFilter}` : ""}
              {roleLabel ? ` · ${roleLabel}` : ""}
            </span>
          </div>
        </div>

        {showDeactivated ? (
          <DeactivatedList
            canChangeStatus={isAdminStaff}
            users={users.map((u) => {
              const mine = regearCounts.filter((c) => c.submitterId === u.id);
              const count = (status: string) =>
                mine.find((c) => c.status === status)?._count._all ?? 0;
              const last = mine.reduce<Date | null>((d, c) => {
                const at = c._max.createdAt;
                return at && (!d || at > d) ? at : d;
              }, null);
              const kickGate = isAdminStaff
                ? canKickUser({
                    actor: { id: actor.id, role: actor.role },
                    target: { id: u.id, role: u.role },
                  })
                : { ok: false as const };
              return {
                id: u.id,
                albionName: u.albionName,
                status: u.status,
                chestNumber: u.chestNumber,
                joined: shortDate(u.createdAt),
                lastSeen: u.lastLoginAt ? shortDate(u.lastLoginAt) : null,
                pending: count("PENDING"),
                approved: count("APPROVED"),
                delivered: count("REGEARED"),
                denied: count("REJECTED"),
                lastRequest: last ? shortDate(last) : null,
                canDelete: kickGate.ok,
              };
            })}
          />
        ) : (
        <>
        <div className="hidden grid-cols-[minmax(0,1.3fr)_110px_110px_minmax(7.5rem,9rem)_minmax(0,2fr)_88px] gap-4 border-b border-border px-6 py-3 text-[0.65rem] font-semibold uppercase tracking-[0.2em] text-muted-foreground md:grid">
          <div>Albion IGN</div>
          <div>Guild role</div>
          <div>Status</div>
          <div>Chest</div>
          <div>Combat roles</div>
          <div>Actions</div>
        </div>

        <ul className="divide-y divide-border">
          {users.map((u) => {
            const isSelf = u.id === actor.id;
            const allowedRoles = isAdminStaff
              ? assignableRolesFor(
                  actor.role,
                  { id: u.id, role: u.role },
                  actor.id,
                )
              : [];
            const roleLocked = allowedRoles.length === 0;
            const roleLockReason = !isAdminStaff
              ? "Only admins can change guild roles"
              : isSelf
                ? "You can't change your own role"
                : isOwnerRole(u.role)
                  ? "Owner role is locked"
                  : "You can't change this role";

            const kickGate = isAdminStaff
              ? canKickUser({
                  actor: { id: actor.id, role: actor.role },
                  target: { id: u.id, role: u.role },
                })
              : { ok: false as const, message: "Only admins can kick users" };
            const statusGate = isAdminStaff
              ? canChangeUserStatus({
                  actor: { id: actor.id, role: actor.role },
                  target: { id: u.id, role: u.role },
                  nextStatus: "SUSPENDED",
                  selfId: actor.id,
                })
              : { ok: false, message: "Only admins can change status" };

            const selectedCategoryIds = u.categoryAccess.map((a) => a.categoryId);
            const categoriesLocked =
              isOwnerRole(u.role) && u.id !== actor.id;

            return (
              <li
                key={u.id}
                id={`user-row-${u.id}`}
                className={cn(
                  "grid grid-cols-1 gap-3 px-6 py-4 md:grid-cols-[minmax(0,1.3fr)_110px_110px_minmax(7.5rem,9rem)_minmax(0,2fr)_88px] md:items-start md:gap-4",
                  "scroll-mt-24 transition-[background-color,box-shadow] duration-300",
                  (u.status === UserStatus.REMOVED ||
                    u.status === UserStatus.REJECTED) &&
                    "opacity-70",
                  "data-[user-highlight]:bg-primary/15 data-[user-highlight]:shadow-[inset_0_0_0_1px_hsl(var(--primary)/0.55)]",
                  "data-[user-highlight]:[&_[data-user-ign]]:text-primary data-[user-highlight]:[&_[data-user-ign]]:font-semibold",
                )}
              >
                <div className="min-w-0">
                  {isAdminStaff ? (
                    <UserIgnEdit userId={u.id} currentIgn={u.albionName} />
                  ) : (
                    <span
                      data-user-ign
                      className="font-medium text-foreground"
                    >
                      {u.albionName}
                    </span>
                  )}
                  {isSelf ? (
                    <span className="ml-2 font-sans text-[0.65rem] uppercase tracking-widest text-primary/80">
                      you
                    </span>
                  ) : null}
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 md:hidden">
                    <Badge tone={toneByRole[u.role]}>{u.role}</Badge>
                    <Badge tone={toneByStatus[u.status]}>{u.status}</Badge>
                    {u.chestNumber != null ? (
                      <Badge tone="muted">Chest {u.chestNumber}</Badge>
                    ) : null}
                  </div>
                  <div className="mt-1 hidden text-[0.7rem] text-muted-foreground md:block">
                    Joined {shortDate(u.createdAt)}
                    {u.lastLoginAt ? ` · Last seen ${shortDate(u.lastLoginAt)}` : ""}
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
                <div className="min-w-0">
                  <div className="mb-1 text-[0.65rem] font-semibold uppercase tracking-[0.2em] text-muted-foreground md:hidden">
                    Chest
                  </div>
                  <UserChestEdit userId={u.id} currentChest={u.chestNumber} />
                </div>
                <div>
                  <UserCategoryRoles
                    userId={u.id}
                    albionName={u.albionName}
                    allCategories={categoryOptions}
                    selectedIds={selectedCategoryIds}
                    disabled={categoriesLocked}
                    disabledReason={
                      categoriesLocked
                        ? "Owner combat roles are locked"
                        : undefined
                    }
                  />
                  {isAdminStaff ? (
                    <UserEligibilityButton
                      userId={u.id}
                      albionName={u.albionName}
                    />
                  ) : null}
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
        </>
        )}

        {users.length === 0 ? (
          <div className="p-10 text-center text-sm text-muted-foreground">
            {statusFilter || roleLabel
              ? "No users match these filters."
              : showDeactivated
                ? "No deactivated accounts."
                : "No users yet."}
          </div>
        ) : null}
      </div>
    </div>
  );
}

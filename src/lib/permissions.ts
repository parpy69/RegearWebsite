import type { SubmissionStatus, UserRole } from "@prisma/client";

export type Role = UserRole;

export const ROLES = ["MEMBER", "OFFICER", "ADMIN", "OWNER"] as const satisfies readonly Role[];

/** Numeric ordering — useful for `hasAtLeastRole` comparisons. */
export const ROLE_LEVELS: Record<Role, number> = {
  MEMBER: 1,
  OFFICER: 2,
  ADMIN: 3,
  OWNER: 4,
};

/**
 * Discrete permissions. Adding a new permission = add to this union AND
 * `basePermissions`. Consumers only ever call `can(role, perm)`.
 */
export type Permission =
  // General member surfaces
  | "regear:categories:view"
  | "regear:threads:view"
  // Submissions
  | "submission:create"
  | "submission:view:own"
  | "submission:edit:own"
  | "submission:view:all"
  | "submission:edit:any"
  | "submission:approve"
  | "submission:reject"
  | "submission:mark_regeared"
  | "submission:view_screenshot"
  // Officer dashboards
  | "officer:dashboard"
  | "officer:item_totals"
  // Admin surfaces
  | "admin:dashboard"
  | "admin:users:manage"
  | "admin:users:change_role"
  | "admin:users:manage_admins"
  | "admin:categories:manage"
  | "admin:items:manage"
  | "admin:system:manage";

/** Permissions granted directly at each role. Roles inherit lower levels. */
const basePermissions: Record<Role, Permission[]> = {
  MEMBER: [
    "regear:categories:view",
    "regear:threads:view",
    "submission:create",
    "submission:view:own",
    "submission:edit:own",
  ],
  OFFICER: [
    "submission:view:all",
    "submission:edit:any",
    "submission:approve",
    "submission:reject",
    "submission:mark_regeared",
    "submission:view_screenshot",
    "officer:dashboard",
    "officer:item_totals",
  ],
  ADMIN: [
    "admin:dashboard",
    "admin:users:manage",
    "admin:users:change_role",
    "admin:categories:manage",
    "admin:items:manage",
    "admin:system:manage",
  ],
  OWNER: ["admin:users:manage_admins"],
};

const effective: Record<Role, ReadonlySet<Permission>> = {
  MEMBER: new Set(basePermissions.MEMBER),
  OFFICER: new Set([...basePermissions.MEMBER, ...basePermissions.OFFICER]),
  ADMIN: new Set([
    ...basePermissions.MEMBER,
    ...basePermissions.OFFICER,
    ...basePermissions.ADMIN,
  ]),
  OWNER: new Set([
    ...basePermissions.MEMBER,
    ...basePermissions.OFFICER,
    ...basePermissions.ADMIN,
    ...basePermissions.OWNER,
  ]),
};

/** Does the given role have this permission? */
export function can(role: Role, permission: Permission): boolean {
  return effective[role].has(permission);
}

/** `role >= min` in the MEMBER < OFFICER < ADMIN < OWNER ordering. */
export function hasAtLeastRole(role: Role, min: Role): boolean {
  const level = ROLE_LEVELS[role];
  const minLevel = ROLE_LEVELS[min];
  if (level == null || minLevel == null) return false;
  return level >= minLevel;
}

/** All permissions granted to the role (useful for debug/admin UI). */
export function permissionsFor(role: Role): Permission[] {
  return Array.from(effective[role]);
}

/**
 * Ownership-aware guard: can the actor modify this submission?
 *
 * - MEMBER: only their own submission, only while PENDING.
 * - OFFICER+: always.
 */
export function canModifySubmission(
  actor: { id: string; role: Role },
  submission: { submitterId: string; status: SubmissionStatus },
): boolean {
  if (hasAtLeastRole(actor.role, "OFFICER")) return true;
  return (
    submission.submitterId === actor.id && submission.status === "PENDING"
  );
}

/** Read-access guard: can the actor view this specific submission? */
export function canViewSubmission(
  actor: { id: string; role: Role },
  submission: { submitterId: string },
): boolean {
  if (hasAtLeastRole(actor.role, "OFFICER")) return true;
  return submission.submitterId === actor.id;
}

import type { UserRole } from "@prisma/client";
import { hasAtLeastRole, type Role } from "@/lib/permissions";

/** Roles an admin may assign (OWNER is never assignable from the UI). */
export const ADMIN_ASSIGNABLE_ROLES = [
  "MEMBER",
  "OFFICER",
  "ADMIN",
] as const satisfies readonly Role[];

/** Same set for owner — OWNER itself stays non-assignable. */
export const OWNER_ASSIGNABLE_ROLES = [
  "MEMBER",
  "OFFICER",
  "ADMIN",
] as const satisfies readonly Role[];

export function isOwnerRole(role: Role | UserRole): boolean {
  return role === "OWNER";
}

/** Privileged staff who can open /admin (ADMIN + OWNER). */
export function isAdminStaff(role: Role | UserRole): boolean {
  return hasAtLeastRole(role, "ADMIN");
}

/**
 * Roles the actor is allowed to put on the role dropdown for a given target.
 * Empty = role is locked (show read-only).
 */
export function assignableRolesFor(
  actorRole: Role,
  target: { id: string; role: Role },
  actorId: string,
): readonly Role[] {
  if (target.id === actorId) return [];
  if (isOwnerRole(target.role)) return [];

  if (isOwnerRole(actorRole) || actorRole === "ADMIN") {
    return isOwnerRole(actorRole) ? OWNER_ASSIGNABLE_ROLES : ADMIN_ASSIGNABLE_ROLES;
  }

  return [];
}

export function canChangeUserRole(args: {
  actor: { id: string; role: Role };
  target: { id: string; role: Role };
  nextRole: Role;
}): { ok: true } | { ok: false; message: string } {
  const { actor, target, nextRole } = args;

  if (!isAdminStaff(actor.role)) {
    return { ok: false, message: "Only admins can change guild roles" };
  }
  if (target.id === actor.id) {
    return { ok: false, message: "You cannot change your own role" };
  }
  if (isOwnerRole(target.role)) {
    return { ok: false, message: "The owner account cannot have its role changed" };
  }
  if (nextRole === "OWNER") {
    return { ok: false, message: "Owner role cannot be assigned this way" };
  }

  const allowed = assignableRolesFor(actor.role, target, actor.id);
  if (!allowed.includes(nextRole)) {
    return { ok: false, message: "You are not allowed to set that role" };
  }

  return { ok: true };
}

export function canKickUser(args: {
  actor: { id: string; role: Role };
  target: { id: string; role: Role };
}): { ok: true } | { ok: false; message: string } {
  const { actor, target } = args;

  if (target.id === actor.id) {
    return { ok: false, message: "You cannot kick yourself" };
  }
  if (isOwnerRole(target.role)) {
    return { ok: false, message: "The owner account cannot be kicked" };
  }
  if (!isAdminStaff(actor.role)) {
    return { ok: false, message: "Only admins can kick users" };
  }
  return { ok: true };
}

export function canChangeUserStatus(args: {
  actor: { id: string; role: Role };
  target: { id: string; role: Role };
  nextStatus: string;
  selfId: string;
}): { ok: true } | { ok: false; message: string } {
  const { actor, target, nextStatus, selfId } = args;

  if (!isAdminStaff(actor.role)) {
    return { ok: false, message: "Only admins can change status" };
  }
  if (target.id === selfId && nextStatus !== "ACTIVE") {
    return { ok: false, message: "You cannot change your own status away from ACTIVE" };
  }
  if (isOwnerRole(target.role) && target.id !== selfId) {
    return { ok: false, message: "The owner account status cannot be changed" };
  }
  return { ok: true };
}

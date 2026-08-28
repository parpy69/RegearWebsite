import { describe, expect, it } from "vitest";
import {
  ROLES,
  ROLE_LEVELS,
  can,
  canModifySubmission,
  canViewSubmission,
  hasAtLeastRole,
  permissionsFor,
  type Permission,
  type Role,
} from "@/lib/permissions";
import {
  assignableRolesFor,
  canChangeUserRole,
  canKickUser,
} from "@/lib/user-admin";

/**
 * Exhaustive permission matrix. Each row is:
 *   [permission, [rolesAllowedToUseIt]]
 *
 * Any change to `basePermissions` in `src/lib/permissions.ts` must be
 * mirrored here — that way we catch accidental privilege leaks between
 * roles at test time.
 */
const MATRIX: [Permission, Role[]][] = [
  ["regear:categories:view", ["MEMBER", "OFFICER", "ADMIN", "OWNER"]],
  ["regear:threads:view", ["MEMBER", "OFFICER", "ADMIN", "OWNER"]],
  ["submission:create", ["MEMBER", "OFFICER", "ADMIN", "OWNER"]],
  ["submission:view:own", ["MEMBER", "OFFICER", "ADMIN", "OWNER"]],
  ["submission:edit:own", ["MEMBER", "OFFICER", "ADMIN", "OWNER"]],
  ["submission:view:all", ["OFFICER", "ADMIN", "OWNER"]],
  ["submission:edit:any", ["OFFICER", "ADMIN", "OWNER"]],
  ["submission:approve", ["OFFICER", "ADMIN", "OWNER"]],
  ["submission:reject", ["OFFICER", "ADMIN", "OWNER"]],
  ["submission:mark_regeared", ["OFFICER", "ADMIN", "OWNER"]],
  ["submission:view_screenshot", ["OFFICER", "ADMIN", "OWNER"]],
  ["officer:dashboard", ["OFFICER", "ADMIN", "OWNER"]],
  ["officer:item_totals", ["OFFICER", "ADMIN", "OWNER"]],
  ["admin:dashboard", ["ADMIN", "OWNER"]],
  ["admin:users:manage", ["ADMIN", "OWNER"]],
  ["admin:users:change_role", ["ADMIN", "OWNER"]],
  ["admin:users:manage_admins", ["OWNER"]],
  ["admin:categories:manage", ["ADMIN", "OWNER"]],
  ["admin:items:manage", ["ADMIN", "OWNER"]],
  ["admin:system:manage", ["ADMIN", "OWNER"]],
];

describe("permission matrix", () => {
  for (const [permission, allowed] of MATRIX) {
    for (const role of ROLES) {
      const shouldHave = allowed.includes(role);
      it(`${role} ${shouldHave ? "has" : "does NOT have"} ${permission}`, () => {
        expect(can(role, permission)).toBe(shouldHave);
      });
    }
  }
});

describe("role inheritance", () => {
  it("OFFICER inherits every MEMBER permission", () => {
    for (const p of permissionsFor("MEMBER")) {
      expect(can("OFFICER", p)).toBe(true);
    }
  });

  it("ADMIN inherits every OFFICER permission", () => {
    for (const p of permissionsFor("OFFICER")) {
      expect(can("ADMIN", p)).toBe(true);
    }
  });

  it("OWNER inherits every ADMIN permission", () => {
    for (const p of permissionsFor("ADMIN")) {
      expect(can("OWNER", p)).toBe(true);
    }
  });

  it("MEMBER has NO admin-only permission", () => {
    const adminOnly = permissionsFor("ADMIN").filter(
      (p) => !permissionsFor("OFFICER").includes(p),
    );
    for (const p of adminOnly) {
      expect(can("MEMBER", p)).toBe(false);
    }
  });

  it("MEMBER has NO officer-only permission", () => {
    const officerOnly = permissionsFor("OFFICER").filter(
      (p) => !permissionsFor("MEMBER").includes(p),
    );
    for (const p of officerOnly) {
      expect(can("MEMBER", p)).toBe(false);
    }
  });
});

describe("hasAtLeastRole", () => {
  it("respects the MEMBER < OFFICER < ADMIN < OWNER ordering", () => {
    expect(hasAtLeastRole("MEMBER", "MEMBER")).toBe(true);
    expect(hasAtLeastRole("MEMBER", "OFFICER")).toBe(false);
    expect(hasAtLeastRole("MEMBER", "ADMIN")).toBe(false);

    expect(hasAtLeastRole("OFFICER", "MEMBER")).toBe(true);
    expect(hasAtLeastRole("OFFICER", "OFFICER")).toBe(true);
    expect(hasAtLeastRole("OFFICER", "ADMIN")).toBe(false);

    expect(hasAtLeastRole("ADMIN", "MEMBER")).toBe(true);
    expect(hasAtLeastRole("ADMIN", "OFFICER")).toBe(true);
    expect(hasAtLeastRole("ADMIN", "ADMIN")).toBe(true);
    expect(hasAtLeastRole("ADMIN", "OWNER")).toBe(false);

    expect(hasAtLeastRole("OWNER", "ADMIN")).toBe(true);
    expect(hasAtLeastRole("OWNER", "OWNER")).toBe(true);
  });

  it("ROLE_LEVELS assign unique ordinals", () => {
    const values = Object.values(ROLE_LEVELS);
    expect(new Set(values).size).toBe(values.length);
  });
});

describe("canModifySubmission", () => {
  const owner = { id: "u1", role: "MEMBER" as Role };
  const other = { id: "u2", role: "MEMBER" as Role };
  const officer = { id: "u3", role: "OFFICER" as Role };
  const admin = { id: "u4", role: "ADMIN" as Role };
  const pending = { submitterId: "u1", status: "PENDING" as const };
  const approved = { submitterId: "u1", status: "APPROVED" as const };
  const rejected = { submitterId: "u1", status: "REJECTED" as const };
  const fulfilled = { submitterId: "u1", status: "REGEARED" as const };

  it("owner can edit their own PENDING submission", () => {
    expect(canModifySubmission(owner, pending)).toBe(true);
  });

  it("owner CANNOT edit their own non-pending submission", () => {
    expect(canModifySubmission(owner, approved)).toBe(false);
    expect(canModifySubmission(owner, rejected)).toBe(false);
    expect(canModifySubmission(owner, fulfilled)).toBe(false);
  });

  it("another member CANNOT edit someone else's submission", () => {
    expect(canModifySubmission(other, pending)).toBe(false);
    expect(canModifySubmission(other, approved)).toBe(false);
  });

  it("OFFICER and ADMIN can edit any submission regardless of status", () => {
    for (const s of [pending, approved, rejected, fulfilled]) {
      expect(canModifySubmission(officer, s)).toBe(true);
      expect(canModifySubmission(admin, s)).toBe(true);
    }
  });
});

describe("canViewSubmission", () => {
  const owner = { id: "u1", role: "MEMBER" as Role };
  const other = { id: "u2", role: "MEMBER" as Role };
  const officer = { id: "u3", role: "OFFICER" as Role };
  const submission = { submitterId: "u1" };

  it("owners can view their own submissions", () => {
    expect(canViewSubmission(owner, submission)).toBe(true);
  });

  it("other members CANNOT view someone else's submission", () => {
    expect(canViewSubmission(other, submission)).toBe(false);
  });

  it("OFFICER+ can view all submissions", () => {
    expect(canViewSubmission(officer, submission)).toBe(true);
  });
});

describe("user-admin role gates", () => {
  const owner = { id: "owner", role: "OWNER" as Role };
  const adminA = { id: "admin-a", role: "ADMIN" as Role };
  const adminB = { id: "admin-b", role: "ADMIN" as Role };
  const officer = { id: "off", role: "OFFICER" as Role };
  const member = { id: "mem", role: "MEMBER" as Role };

  it("admin can assign member, officer, and admin", () => {
    expect(assignableRolesFor("ADMIN", member, adminA.id)).toEqual([
      "MEMBER",
      "OFFICER",
      "ADMIN",
    ]);
    expect(
      canChangeUserRole({ actor: adminA, target: member, nextRole: "OFFICER" }).ok,
    ).toBe(true);
    expect(
      canChangeUserRole({ actor: adminA, target: officer, nextRole: "MEMBER" }).ok,
    ).toBe(true);
    expect(
      canChangeUserRole({ actor: adminA, target: member, nextRole: "ADMIN" }).ok,
    ).toBe(true);
  });

  it("admin can demote or kick another admin", () => {
    expect(
      canChangeUserRole({ actor: adminA, target: adminB, nextRole: "OFFICER" }).ok,
    ).toBe(true);
    expect(canKickUser({ actor: adminA, target: adminB }).ok).toBe(true);
  });

  it("owner can change admin roles and kick admins", () => {
    expect(
      canChangeUserRole({ actor: owner, target: adminB, nextRole: "OFFICER" }).ok,
    ).toBe(true);
    expect(canKickUser({ actor: owner, target: adminB }).ok).toBe(true);
  });

  it("officer cannot change guild roles (including demoting admins)", () => {
    const officerActor = { id: "off-actor", role: "OFFICER" as Role };
    expect(assignableRolesFor("OFFICER", member, officerActor.id)).toEqual([]);
    expect(assignableRolesFor("OFFICER", adminB, officerActor.id)).toEqual([]);
    expect(
      canChangeUserRole({
        actor: officerActor,
        target: adminB,
        nextRole: "OFFICER",
      }).ok,
    ).toBe(false);
    expect(
      canChangeUserRole({
        actor: officerActor,
        target: member,
        nextRole: "OFFICER",
      }).ok,
    ).toBe(false);
    expect(canKickUser({ actor: officerActor, target: adminB }).ok).toBe(false);
  });

  it("nobody can kick or demote the owner", () => {
    expect(canKickUser({ actor: adminA, target: owner }).ok).toBe(false);
    expect(canKickUser({ actor: owner, target: owner }).ok).toBe(false);
    expect(
      canChangeUserRole({ actor: adminA, target: owner, nextRole: "ADMIN" }).ok,
    ).toBe(false);
  });
});

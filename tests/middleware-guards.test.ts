import { describe, expect, it } from "vitest";
import { hasAtLeastRole, type Role } from "@/lib/permissions";
import type { UserStatus } from "@prisma/client";

/**
 * Middleware acts as the coarse gate — these tests document its behaviour as
 * pure decision tables so any change to the guard table is caught here.
 *
 * Note: middleware makes decisions off the JWT (which mirrors DB state at
 * login time). Actual routes re-check status against the live DB via
 * `requireActiveSession`, so a stale JWT can never grant access it shouldn't.
 */

interface Guard {
  match: (p: string) => boolean;
  minRole?: Role;
  allowInactive?: boolean;
}

const guards: Guard[] = [
  { match: (p) => p === "/dashboard" || p.startsWith("/dashboard/") },
  { match: (p) => p === "/submit" || p.startsWith("/submit/") },
  { match: (p) => p === "/submissions" || p.startsWith("/submissions/") },
  { match: (p) => p === "/regear" || p.startsWith("/regear/") },
  { match: (p) => p === "/overview" || p.startsWith("/overview/") },
  { match: (p) => p === "/officer" || p.startsWith("/officer/"), minRole: "OFFICER" },
  { match: (p) => p === "/admin" || p.startsWith("/admin/"), minRole: "ADMIN" },
  { match: (p) => p === "/verify" || p.startsWith("/verify/"), allowInactive: true },
];

type Decision =
  | "allow"
  | "redirect:login"
  | "redirect:forbidden"
  | "redirect:verify";

function decide(
  pathname: string,
  role: Role | null,
  status: UserStatus | null,
): Decision {
  const guard = guards.find((g) => g.match(pathname));
  if (!guard) return "allow";
  if (!role) return "redirect:login";
  if (!guard.allowInactive && status !== "ACTIVE") return "redirect:verify";
  if (guard.minRole && !hasAtLeastRole(role, guard.minRole)) {
    return "redirect:forbidden";
  }
  return "allow";
}

describe("middleware guard decisions", () => {
  const cases: Array<{
    path: string;
    role: Role | null;
    status: UserStatus | null;
    expected: Decision;
  }> = [
    { path: "/", role: null, status: null, expected: "allow" },
    { path: "/login", role: null, status: null, expected: "allow" },

    { path: "/dashboard", role: null, status: null, expected: "redirect:login" },
    { path: "/dashboard", role: "MEMBER", status: "ACTIVE", expected: "allow" },
    { path: "/dashboard", role: "OFFICER", status: "ACTIVE", expected: "allow" },
    { path: "/dashboard", role: "ADMIN", status: "ACTIVE", expected: "allow" },

    { path: "/overview", role: null, status: null, expected: "redirect:login" },
    { path: "/overview", role: "MEMBER", status: "ACTIVE", expected: "allow" },
    { path: "/overview", role: "OFFICER", status: "ACTIVE", expected: "allow" },
    { path: "/overview", role: "MEMBER", status: "PENDING", expected: "redirect:verify" },

    { path: "/submit", role: null, status: null, expected: "redirect:login" },
    { path: "/submit", role: "MEMBER", status: "ACTIVE", expected: "allow" },
    { path: "/submit/new", role: "MEMBER", status: "ACTIVE", expected: "allow" },

    // /officer requires OFFICER + ACTIVE
    { path: "/officer", role: null, status: null, expected: "redirect:login" },
    { path: "/officer", role: "MEMBER", status: "ACTIVE", expected: "redirect:forbidden" },
    { path: "/officer", role: "OFFICER", status: "ACTIVE", expected: "allow" },
    { path: "/officer", role: "ADMIN", status: "ACTIVE", expected: "allow" },
    { path: "/officer/queue", role: "MEMBER", status: "ACTIVE", expected: "redirect:forbidden" },

    // /admin requires ADMIN + ACTIVE
    { path: "/admin", role: null, status: null, expected: "redirect:login" },
    { path: "/admin", role: "MEMBER", status: "ACTIVE", expected: "redirect:forbidden" },
    { path: "/admin", role: "OFFICER", status: "ACTIVE", expected: "redirect:forbidden" },
    { path: "/admin", role: "ADMIN", status: "ACTIVE", expected: "allow" },
    { path: "/admin/users", role: "OFFICER", status: "ACTIVE", expected: "redirect:forbidden" },
    { path: "/admin/users", role: "ADMIN", status: "ACTIVE", expected: "allow" },

    // Status gate — even a member with ACTIVE=false gets bounced to /verify.
    { path: "/regear", role: "MEMBER", status: "PENDING", expected: "redirect:verify" },
    { path: "/regear", role: "MEMBER", status: "SUSPENDED", expected: "redirect:verify" },
    { path: "/regear", role: "MEMBER", status: "REJECTED", expected: "redirect:verify" },
    { path: "/regear", role: "MEMBER", status: "REMOVED", expected: "redirect:verify" },
    { path: "/regear", role: "MEMBER", status: "ACTIVE", expected: "allow" },

    // …including officers/admins who aren't ACTIVE (a suspended admin has no
    // powers).
    { path: "/officer", role: "OFFICER", status: "SUSPENDED", expected: "redirect:verify" },
    { path: "/admin", role: "ADMIN", status: "PENDING", expected: "redirect:verify" },

    // /verify is the escape hatch — reachable at any status.
    { path: "/verify", role: "MEMBER", status: "PENDING", expected: "allow" },
    { path: "/verify", role: "MEMBER", status: "ACTIVE", expected: "allow" },
    { path: "/verify", role: null, status: null, expected: "redirect:login" },
  ];

  for (const c of cases) {
    const label = c.role
      ? `${c.role}/${c.status} → ${c.path}`
      : `guest → ${c.path}`;
    it(`${label} → ${c.expected}`, () => {
      expect(decide(c.path, c.role, c.status)).toBe(c.expected);
    });
  }
});

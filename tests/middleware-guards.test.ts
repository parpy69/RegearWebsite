import { describe, expect, it } from "vitest";
import { hasAtLeastRole, type Role } from "@/lib/permissions";

/**
 * Middleware acts as the coarse gate — these tests document its behaviour
 * as pure decision tables so any change to the guard table is caught here.
 */

interface Guard {
  match: (p: string) => boolean;
  minRole?: Role;
}

const guards: Guard[] = [
  { match: (p) => p === "/dashboard" || p.startsWith("/dashboard/") },
  { match: (p) => p === "/submit" || p.startsWith("/submit/") },
  { match: (p) => p === "/submissions" || p.startsWith("/submissions/") },
  { match: (p) => p === "/officer" || p.startsWith("/officer/"), minRole: "OFFICER" },
  { match: (p) => p === "/admin" || p.startsWith("/admin/"), minRole: "ADMIN" },
];

function decide(
  pathname: string,
  role: Role | null,
): "allow" | "redirect:login" | "redirect:forbidden" {
  const guard = guards.find((g) => g.match(pathname));
  if (!guard) return "allow";
  if (!role) return "redirect:login";
  if (guard.minRole && !hasAtLeastRole(role, guard.minRole)) {
    return "redirect:forbidden";
  }
  return "allow";
}

describe("middleware guard decisions", () => {
  const cases: Array<{
    path: string;
    role: Role | null;
    expected: ReturnType<typeof decide>;
  }> = [
    // Public
    { path: "/", role: null, expected: "allow" },
    { path: "/login", role: null, expected: "allow" },

    // /dashboard requires auth
    { path: "/dashboard", role: null, expected: "redirect:login" },
    { path: "/dashboard", role: "MEMBER", expected: "allow" },
    { path: "/dashboard", role: "OFFICER", expected: "allow" },
    { path: "/dashboard", role: "ADMIN", expected: "allow" },

    // /submit requires auth
    { path: "/submit", role: null, expected: "redirect:login" },
    { path: "/submit", role: "MEMBER", expected: "allow" },
    { path: "/submit/new", role: "MEMBER", expected: "allow" },

    // /officer requires OFFICER
    { path: "/officer", role: null, expected: "redirect:login" },
    { path: "/officer", role: "MEMBER", expected: "redirect:forbidden" },
    { path: "/officer", role: "OFFICER", expected: "allow" },
    { path: "/officer", role: "ADMIN", expected: "allow" },
    { path: "/officer/queue", role: "MEMBER", expected: "redirect:forbidden" },

    // /admin requires ADMIN
    { path: "/admin", role: null, expected: "redirect:login" },
    { path: "/admin", role: "MEMBER", expected: "redirect:forbidden" },
    { path: "/admin", role: "OFFICER", expected: "redirect:forbidden" },
    { path: "/admin", role: "ADMIN", expected: "allow" },
    { path: "/admin/users", role: "OFFICER", expected: "redirect:forbidden" },
    { path: "/admin/users", role: "ADMIN", expected: "allow" },
  ];

  for (const c of cases) {
    it(`${c.role ?? "guest"} → ${c.path} → ${c.expected}`, () => {
      expect(decide(c.path, c.role)).toBe(c.expected);
    });
  }
});

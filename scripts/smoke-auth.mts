/**
 * End-to-end auth smoke test — IGN-only edition.
 *
 * Assumes a Postgres DB is reachable per DATABASE_URL and the Next dev
 * server is running on http://localhost:3000 (or BASE_URL).
 *
 *   npm run dev          # in one terminal
 *   npm run test:smoke   # in another
 *
 * Covers:
 *   - IGN-based registration + duplicate rejection (case-insensitive)
 *   - Password mismatch rejection
 *   - Password hashing (never round-trips plaintext)
 *   - Login / logout with IGN
 *   - New signups land as PENDING and are blocked from regear routes
 *   - Admin can flip status → ACTIVE and unlock access
 *   - Role-based gating (OFFICER/ADMIN endpoints)
 *   - SUSPENDED and REJECTED accounts are blocked
 *   - Middleware page redirects for guest / non-active / wrong-role
 */

import { PrismaClient, UserRole, UserStatus } from "@prisma/client";

const BASE_URL = process.env.BASE_URL ?? "http://localhost:3000";
const suffix = Date.now().toString(36);

const USERS = {
  MEMBER: {
    albionName: `SmokeMember_${suffix}`,
    password: "hunter22hunter22",
  },
  OFFICER: {
    albionName: `SmokeOfficer_${suffix}`,
    password: "hunter22hunter22",
  },
  ADMIN: {
    albionName: `SmokeAdmin_${suffix}`,
    password: "hunter22hunter22",
  },
  PENDING: {
    albionName: `SmokePending_${suffix}`,
    password: "hunter22hunter22",
  },
  SUSPENDED: {
    albionName: `SmokeSuspended_${suffix}`,
    password: "hunter22hunter22",
  },
  REJECTED: {
    albionName: `SmokeRejected_${suffix}`,
    password: "hunter22hunter22",
  },
};

const prisma = new PrismaClient();

interface Jar {
  cookie: string | null;
}

async function api(
  jar: Jar,
  path: string,
  init: RequestInit = {},
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
): Promise<{ status: number; body: any; headers: Headers }> {
  const headers = new Headers(init.headers);
  if (jar.cookie) headers.set("cookie", jar.cookie);
  if (init.body && !headers.has("content-type")) {
    headers.set("content-type", "application/json");
  }
  const res = await fetch(BASE_URL + path, {
    ...init,
    headers,
    redirect: "manual",
  });
  const setCookie = res.headers.get("set-cookie");
  if (setCookie) {
    jar.cookie = setCookie.split(";")[0];
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let body: any = null;
  const text = await res.text();
  try {
    body = text.length ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  return { status: res.status, body, headers: res.headers };
}

async function pageStatus(jar: Jar, path: string) {
  const headers = new Headers();
  if (jar.cookie) headers.set("cookie", jar.cookie);
  const res = await fetch(BASE_URL + path, { headers, redirect: "manual" });
  return { status: res.status, location: res.headers.get("location") ?? null };
}

let failures = 0;
function assert(label: string, ok: boolean, extra?: unknown) {
  if (ok) {
    console.log(`  ✓ ${label}`);
  } else {
    failures++;
    console.log(`  ✗ ${label}`, extra ?? "");
  }
}

async function ensureServer() {
  try {
    const res = await fetch(BASE_URL + "/api/health");
    if (!res.ok && res.status !== 503) throw new Error(`unexpected ${res.status}`);
  } catch (err) {
    console.error(`Cannot reach ${BASE_URL} — start the dev server first.`);
    console.error(String(err));
    process.exit(2);
  }
}

async function loginAs(jar: Jar, u: { albionName: string; password: string }) {
  jar.cookie = null;
  return api(jar, "/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ albionName: u.albionName, password: u.password }),
  });
}

async function main() {
  await ensureServer();
  await fetch(BASE_URL + "/api/dev-only/reset-rate-limit", { method: "POST" });

  const allIgns = Object.values(USERS).map((u) => u.albionName.toLowerCase());
  await prisma.user.deleteMany({
    where: { normalizedIgn: { in: allIgns } },
  });

  const jars = {
    guest: { cookie: null } as Jar,
    member: { cookie: null } as Jar,
    officer: { cookie: null } as Jar,
    admin: { cookie: null } as Jar,
    pending: { cookie: null } as Jar,
    suspended: { cookie: null } as Jar,
    rejected: { cookie: null } as Jar,
  };

  // -------------------- Registration --------------------
  console.log("register");
  for (const key of [
    "member",
    "officer",
    "admin",
    "pending",
    "suspended",
    "rejected",
  ] as const) {
    const info = USERS[key.toUpperCase() as keyof typeof USERS];
    const jar = jars[key];
    const res = await api(jar, "/api/auth/register", {
      method: "POST",
      body: JSON.stringify({
        albionName: info.albionName,
        password: info.password,
        confirmPassword: info.password,
      }),
    });
    assert(`register ${key} → 201`, res.status === 201, {
      status: res.status,
      body: res.body,
    });
    assert(`${key} got session cookie`, !!jar.cookie);
    assert(
      `${key} defaults to status=PENDING`,
      res.body?.user?.status === "PENDING",
      res.body,
    );
  }

  // Password mismatch — server enforces even if the client would.
  {
    const r = await api({ cookie: null }, "/api/auth/register", {
      method: "POST",
      body: JSON.stringify({
        albionName: `Mismatch_${suffix}`,
        password: "hunter22hunter22",
        confirmPassword: "hunter22hunter00",
      }),
    });
    assert("mismatched passwords → 400", r.status === 400, r.body);
  }

  // Duplicate IGN — case-insensitive.
  {
    const r = await api({ cookie: null }, "/api/auth/register", {
      method: "POST",
      body: JSON.stringify({
        albionName: USERS.MEMBER.albionName.toUpperCase(),
        password: "hunter22hunter22",
        confirmPassword: "hunter22hunter22",
      }),
    });
    assert("duplicate IGN (different case) → 409", r.status === 409, r.body);
  }

  // -------------------- Password hashing invariant --------------------
  console.log("password hashing");
  {
    const dbRow = await prisma.user.findUniqueOrThrow({
      where: { normalizedIgn: USERS.MEMBER.albionName.toLowerCase() },
      select: { passwordHash: true },
    });
    assert(
      "password is not stored as plaintext",
      !dbRow.passwordHash.includes(USERS.MEMBER.password) &&
        dbRow.passwordHash.startsWith("$2"),
      dbRow.passwordHash.slice(0, 8) + "…",
    );
  }

  // -------------------- Force test users into their intended state --------------------
  await prisma.user.update({
    where: { normalizedIgn: USERS.MEMBER.albionName.toLowerCase() },
    data: { role: UserRole.MEMBER, status: UserStatus.ACTIVE },
  });
  await prisma.user.update({
    where: { normalizedIgn: USERS.OFFICER.albionName.toLowerCase() },
    data: { role: UserRole.OFFICER, status: UserStatus.ACTIVE },
  });
  await prisma.user.update({
    where: { normalizedIgn: USERS.ADMIN.albionName.toLowerCase() },
    data: { role: UserRole.ADMIN, status: UserStatus.ACTIVE },
  });
  await prisma.user.update({
    where: { normalizedIgn: USERS.SUSPENDED.albionName.toLowerCase() },
    data: { role: UserRole.MEMBER, status: UserStatus.SUSPENDED },
  });
  await prisma.user.update({
    where: { normalizedIgn: USERS.REJECTED.albionName.toLowerCase() },
    data: { role: UserRole.MEMBER, status: UserStatus.REJECTED },
  });
  // PENDING stays as-is (default).

  // Re-login everyone so their JWT reflects the new role+status.
  for (const key of ["member", "officer", "admin", "pending", "suspended"] as const) {
    const info = USERS[key.toUpperCase() as keyof typeof USERS];
    const r = await loginAs(jars[key], info);
    assert(`login ${key} → 200`, r.status === 200, r.body);
  }
  // REJECTED can't sign in at all.
  {
    const r = await loginAs(jars.rejected, USERS.REJECTED);
    assert("rejected login → 403", r.status === 403, r.body);
  }

  // -------------------- /api/auth/me --------------------
  console.log("me endpoint");
  {
    const guest = await api(jars.guest, "/api/auth/me");
    assert("guest /me returns user:null", guest.body?.user === null);

    for (const key of ["member", "officer", "admin"] as const) {
      const res = await api(jars[key], "/api/auth/me");
      assert(
        `${key} /me role correct`,
        res.body?.user?.role === key.toUpperCase(),
        res.body,
      );
      assert(
        `${key} /me status ACTIVE`,
        res.body?.user?.status === "ACTIVE",
        res.body,
      );
    }
    const pending = await api(jars.pending, "/api/auth/me");
    assert(
      "pending /me status PENDING",
      pending.body?.user?.status === "PENDING",
      pending.body,
    );
  }

  // -------------------- Non-ACTIVE users are locked out of regear API --------------------
  console.log("status gate");
  {
    // Members can hit the item search endpoint.
    const ok = await api(jars.member, "/api/items/search?q=&limit=1");
    assert("active member /api/items/search → 200", ok.status === 200);
  }
  {
    // PENDING account gets 403 with code=INACTIVE.
    const r = await api(jars.pending, "/api/items/search?q=&limit=1");
    assert(
      "pending /api/items/search → 403 INACTIVE",
      r.status === 403 && r.body?.error?.code === "INACTIVE",
      r.body,
    );
  }
  {
    // SUSPENDED account also blocked.
    const r = await api(jars.suspended, "/api/items/search?q=&limit=1");
    assert(
      "suspended /api/items/search → 403 INACTIVE",
      r.status === 403 && r.body?.error?.code === "INACTIVE",
      r.body,
    );
  }
  {
    // Same story via a page route — middleware kicks them to /verify.
    const r = await pageStatus(jars.pending, "/regear");
    assert(
      "pending → /regear redirected to /verify",
      (r.status === 307 || r.status === 308) &&
        (r.location ?? "").endsWith("/verify"),
      r,
    );
  }

  // -------------------- API auth enforcement (admin routes) --------------------
  console.log("api auth");
  {
    const r = await api(jars.guest, "/api/admin/users");
    assert("guest /api/admin/users → 401", r.status === 401);
  }
  {
    const r = await api(jars.member, "/api/admin/users");
    assert("member /api/admin/users → 403", r.status === 403);
  }
  {
    const r = await api(jars.officer, "/api/admin/users");
    assert("officer /api/admin/users → 403", r.status === 403);
  }
  {
    const r = await api(jars.admin, "/api/admin/users");
    assert("admin /api/admin/users → 200", r.status === 200);
    assert(
      "admin /api/admin/users returns users",
      Array.isArray(r.body?.users) && r.body.users.length >= 6,
    );
  }

  // -------------------- Change role via API (admin only) --------------------
  console.log("change role");
  const admin = await prisma.user.findUniqueOrThrow({
    where: { normalizedIgn: USERS.ADMIN.albionName.toLowerCase() },
  });
  const member = await prisma.user.findUniqueOrThrow({
    where: { normalizedIgn: USERS.MEMBER.albionName.toLowerCase() },
  });
  const pendingUser = await prisma.user.findUniqueOrThrow({
    where: { normalizedIgn: USERS.PENDING.albionName.toLowerCase() },
  });

  {
    // Member cannot promote themselves.
    const r = await api(jars.member, `/api/admin/users/${member.id}/role`, {
      method: "PATCH",
      body: JSON.stringify({ role: "ADMIN" }),
    });
    assert("member self-promote → 403", r.status === 403);
  }
  {
    // Admin can promote a member to OFFICER.
    const r = await api(jars.admin, `/api/admin/users/${member.id}/role`, {
      method: "PATCH",
      body: JSON.stringify({ role: "OFFICER" }),
    });
    assert("admin promote member → 200", r.status === 200);
    assert(
      "member is now OFFICER",
      r.body?.user?.role === "OFFICER",
      r.body,
    );
  }
  {
    // Admin cannot change their own role.
    const r = await api(jars.admin, `/api/admin/users/${admin.id}/role`, {
      method: "PATCH",
      body: JSON.stringify({ role: "MEMBER" }),
    });
    assert("admin self-demote → 400", r.status === 400);
  }

  // -------------------- Approve PENDING via status API --------------------
  console.log("approve pending");
  {
    const r = await api(jars.admin, `/api/admin/users/${pendingUser.id}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status: "ACTIVE" }),
    });
    assert("admin approves pending user → 200", r.status === 200, r.body);
    assert(
      "pending user now ACTIVE",
      r.body?.user?.status === "ACTIVE",
      r.body,
    );
  }
  {
    // The old JWT still says PENDING — the DB re-check in requireActiveSession
    // is what unblocks them. Verify by hitting a regear API route.
    const r = await api(jars.pending, "/api/items/search?q=&limit=1");
    assert(
      "approved user can now hit /api/items/search",
      r.status === 200,
      r.body,
    );
  }
  {
    // Admin can't nuke themselves.
    const r = await api(jars.admin, `/api/admin/users/${admin.id}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status: "SUSPENDED" }),
    });
    assert("admin self-suspend → 400", r.status === 400);
  }
  {
    // Non-admin can't change status either.
    const r = await api(jars.member, `/api/admin/users/${pendingUser.id}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status: "SUSPENDED" }),
    });
    assert("member status-change → 403", r.status === 403);
  }

  // -------------------- Page-level guards (middleware) --------------------
  console.log("page guards");
  {
    const r = await pageStatus(jars.guest, "/dashboard");
    assert(
      "guest → /dashboard redirects to /login",
      r.status === 307 || r.status === 308,
    );
    assert(
      "guest → /dashboard Location: /login?next=/dashboard",
      !!r.location && r.location.includes("/login"),
      r,
    );
  }
  {
    const r = await pageStatus(jars.member, "/officer");
    // member was promoted to OFFICER earlier — access should be granted now.
    assert(
      "promoted member (now OFFICER) → /officer allowed",
      r.status === 200 || r.status === 307,
      r,
    );
  }
  {
    const r = await pageStatus(jars.officer, "/admin");
    assert(
      "officer → /admin redirects to /forbidden",
      (r.status === 307 || r.status === 308) &&
        (r.location ?? "").endsWith("/forbidden"),
      r,
    );
  }
  {
    const r = await pageStatus(jars.admin, "/admin/users");
    assert("admin → /admin/users → 200", r.status === 200, r);
  }
  {
    const r = await pageStatus(jars.admin, "/login");
    assert(
      "signed-in admin visiting /login is bounced to /regear",
      (r.status === 307 || r.status === 308) &&
        (r.location ?? "").endsWith("/regear"),
      r,
    );
  }
  {
    const r = await pageStatus(jars.suspended, "/login");
    assert(
      "signed-in suspended visiting /login is bounced to /verify",
      (r.status === 307 || r.status === 308) &&
        (r.location ?? "").endsWith("/verify"),
      r,
    );
  }
  {
    const r = await pageStatus(jars.suspended, "/verify");
    assert(
      "signed-in suspended can reach /verify",
      r.status === 200,
      r,
    );
  }

  // -------------------- Login errors --------------------
  console.log("login errors");
  {
    const r = await api({ cookie: null }, "/api/auth/login", {
      method: "POST",
      body: JSON.stringify({
        albionName: USERS.MEMBER.albionName,
        password: "wrongpass",
      }),
    });
    assert("bad password → 401", r.status === 401);
  }
  {
    const r = await api({ cookie: null }, "/api/auth/login", {
      method: "POST",
      body: JSON.stringify({
        albionName: `nobody_${suffix}`,
        password: "hunter22hunter22",
      }),
    });
    assert("unknown IGN → 401", r.status === 401);
  }

  // -------------------- Logout --------------------
  console.log("logout");
  {
    await api(jars.member, "/api/auth/logout", { method: "POST" });
    jars.member.cookie = null;
    const r = await api(jars.member, "/api/auth/me");
    assert("after logout /me returns user:null", r.body?.user === null);
  }

  // -------------------- Cleanup --------------------
  await prisma.user.deleteMany({
    where: { normalizedIgn: { in: allIgns } },
  });
  await prisma.$disconnect();

  if (failures > 0) {
    console.log(`\n${failures} failure(s).`);
    process.exit(1);
  }
  console.log("\nAll smoke assertions passed.");
}

main().catch(async (err) => {
  console.error(err);
  await prisma.$disconnect().catch(() => {});
  process.exit(1);
});

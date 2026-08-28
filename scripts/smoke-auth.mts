/**
 * End-to-end auth smoke test.
 *
 * Assumes a Postgres DB is reachable per DATABASE_URL and the Next dev
 * server is running on http://localhost:3000 (or BASE_URL).
 *
 * Run with:
 *
 *   npm run dev                 # in one terminal
 *   npm run test:smoke          # in another
 *
 * The script:
 *   - Wipes any prior users used by this smoke run (by email).
 *   - Registers a MEMBER, OFFICER, and ADMIN user.
 *   - Exercises every guarded endpoint with each role.
 *   - Exits 0 on success, non-zero on any assertion failure.
 */

import { PrismaClient, UserRole } from "@prisma/client";

const BASE_URL = process.env.BASE_URL ?? "http://localhost:3000";
const suffix = Date.now().toString(36);
const USERS = {
  MEMBER: {
    name: "Member One",
    albionName: `SmokeMember_${suffix}`,
    email: `member_${suffix}@smoke.local`,
    password: "hunter22hunter22",
  },
  OFFICER: {
    name: "Officer One",
    albionName: `SmokeOfficer_${suffix}`,
    email: `officer_${suffix}@smoke.local`,
    password: "hunter22hunter22",
  },
  ADMIN: {
    name: "Admin One",
    albionName: `SmokeAdmin_${suffix}`,
    email: `admin_${suffix}@smoke.local`,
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
    const cookie = setCookie.split(";")[0];
    jar.cookie = cookie;
  }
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
  const res = await fetch(BASE_URL + path, {
    headers,
    redirect: "manual",
  });
  const location = res.headers.get("location") ?? null;
  return { status: res.status, location };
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

async function main() {
  await ensureServer();

  // Ensure a clean slate for our smoke users.
  await prisma.user.deleteMany({
    where: { email: { in: Object.values(USERS).map((u) => u.email) } },
  });

  const jars = {
    guest: { cookie: null } as Jar,
    member: { cookie: null } as Jar,
    officer: { cookie: null } as Jar,
    admin: { cookie: null } as Jar,
  };

  // -------------------- Registration --------------------
  console.log("register");
  for (const key of ["member", "officer", "admin"] as const) {
    const info = USERS[key.toUpperCase() as keyof typeof USERS];
    const jar = jars[key];
    const res = await api(jar, "/api/auth/register", {
      method: "POST",
      body: JSON.stringify(info),
    });
    assert(
      `register ${key} → 201`,
      res.status === 201,
      { status: res.status, body: res.body },
    );
    assert(
      `${key} got session cookie`,
      !!jar.cookie,
    );
  }

  // The first-registered user is auto-promoted to ADMIN (bootstrap). Force
  // every user into their intended role so the smoke assertions are stable
  // regardless of pre-existing DB state.
  await prisma.user.update({
    where: { email: USERS.MEMBER.email },
    data: { role: UserRole.MEMBER },
  });
  await prisma.user.update({
    where: { email: USERS.OFFICER.email },
    data: { role: UserRole.OFFICER },
  });
  await prisma.user.update({
    where: { email: USERS.ADMIN.email },
    data: { role: UserRole.ADMIN },
  });

  // Re-login all three so their JWTs have the correct role (middleware uses
  // JWT role for coarse gating, server helpers use fresh DB role).
  for (const key of ["member", "officer", "admin"] as const) {
    const info = USERS[key.toUpperCase() as keyof typeof USERS];
    jars[key].cookie = null;
    const res = await api(jars[key], "/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email: info.email, password: info.password }),
    });
    assert(`login ${key} → 200`, res.status === 200);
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
    }
  }

  // -------------------- API auth enforcement --------------------
  console.log("api auth");
  {
    // Guest → admin API = 401
    const r = await api(jars.guest, "/api/admin/users");
    assert("guest /api/admin/users → 401", r.status === 401);
  }
  {
    // Member → admin API = 403
    const r = await api(jars.member, "/api/admin/users");
    assert("member /api/admin/users → 403", r.status === 403);
  }
  {
    // Officer → admin API = 403
    const r = await api(jars.officer, "/api/admin/users");
    assert("officer /api/admin/users → 403", r.status === 403);
  }
  {
    // Admin → admin API = 200
    const r = await api(jars.admin, "/api/admin/users");
    assert("admin /api/admin/users → 200", r.status === 200);
    assert(
      "admin /api/admin/users returns users",
      Array.isArray(r.body?.users) && r.body.users.length >= 3,
    );
  }

  // -------------------- Change role via API (admin only) --------------------
  console.log("change role");
  const admin = await prisma.user.findUniqueOrThrow({
    where: { email: USERS.ADMIN.email },
  });
  const member = await prisma.user.findUniqueOrThrow({
    where: { email: USERS.MEMBER.email },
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
  {
    // Admin cannot demote the last remaining admin (there is exactly one).
    // Bump officer to admin then demote self is fine, but we don't do that here.
    // Just verify demoting the single admin fails.
    const r = await api(jars.admin, `/api/admin/users/${admin.id}/role`, {
      method: "PATCH",
      body: JSON.stringify({ role: "OFFICER" }),
    });
    assert("last admin demote (self) → 400", r.status === 400);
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
    assert(
      "member → /officer redirects to /forbidden",
      (r.status === 307 || r.status === 308) &&
        (r.location ?? "").endsWith("/forbidden"),
      r,
    );
  }
  {
    const r = await pageStatus(jars.member, "/admin");
    assert(
      "member → /admin redirects to /forbidden",
      (r.status === 307 || r.status === 308) &&
        (r.location ?? "").endsWith("/forbidden"),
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

  // -------------------- Login form errors --------------------
  console.log("login errors");
  {
    const r = await api({ cookie: null }, "/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email: USERS.MEMBER.email, password: "wrongpass" }),
    });
    assert("bad password → 401", r.status === 401);
  }
  {
    const r = await api({ cookie: null }, "/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email: "nope@nope.local", password: "hunter22hunter22" }),
    });
    assert("unknown user → 401", r.status === 401);
  }
  {
    const r = await api({ cookie: null }, "/api/auth/register", {
      method: "POST",
      body: JSON.stringify({
        name: "Dup User",
        albionName: USERS.MEMBER.albionName,
        email: `dup_${suffix}@smoke.local`,
        password: "hunter22hunter22",
      }),
    });
    assert("duplicate albionName → 409", r.status === 409, {
      status: r.status,
      body: r.body,
    });
  }

  // -------------------- Logout --------------------
  console.log("logout");
  {
    await api(jars.member, "/api/auth/logout", { method: "POST" });
    // The set-cookie now empties the cookie — reset our jar copy explicitly.
    jars.member.cookie = null;
    const r = await api(jars.member, "/api/auth/me");
    assert("after logout /me returns user:null", r.body?.user === null);
  }

  // -------------------- Cleanup --------------------
  await prisma.user.deleteMany({
    where: { email: { in: Object.values(USERS).map((u) => u.email) } },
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

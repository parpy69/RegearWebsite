/**
 * End-to-end admin membership + user management smoke test.
 *
 *   npm run dev            # in one terminal
 *   npm run test:admin     # in another
 *
 * Exercises the full guild-verification lifecycle and admin roster tools:
 *
 *   1. Register → PENDING → submit verification → admin approves as MEMBER
 *      → user becomes ACTIVE → can reach /regear.
 *   2. Register → PENDING → submit verification → admin rejects
 *      → user cannot access regear; can resubmit.
 *   3. Register → PENDING → submit verification → admin approves as OFFICER
 *      → user gains officer nav.
 *   4. ACTIVE member → admin removes → user cannot access regear.
 *   5. Admin IGN edit (rename, uniqueness collision).
 *   6. Audit rows written for every admin action.
 *   7. Non-admin cannot hit any of the admin APIs.
 *   8. Rate limiting exists (registration bucket eventually 429s).
 *
 * The test does NOT depend on database cleanliness — every action is asserted
 * against a delta captured at the start of the run.
 */

import { PrismaClient, UserRole, UserStatus } from "@prisma/client";
import { normalizeIgn } from "../src/lib/ign";

const BASE_URL = process.env.BASE_URL ?? "http://localhost:3000";
const prisma = new PrismaClient();

let failures = 0;
function ok(label: string, cond: boolean, extra?: unknown) {
  if (cond) console.log(`  ✓ ${label}`);
  else {
    failures++;
    console.log(`  ✗ ${label}`, extra ?? "");
  }
}

interface Jar {
  cookie: string | null;
}

const TINY_PNG_B64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";
function tinyPngBlob(): Blob {
  const bytes = Uint8Array.from(atob(TINY_PNG_B64), (c) => c.charCodeAt(0));
  return new Blob([bytes], { type: "image/png" });
}

async function ensureServer() {
  try {
    const res = await fetch(BASE_URL + "/api/auth/me");
    if (!res.ok && res.status !== 200) throw new Error(`status ${res.status}`);
  } catch (err) {
    console.error(`Cannot reach ${BASE_URL} — start the dev server first.`);
    console.error(String(err));
    process.exit(2);
  }
}

function withCookies(jar: Jar, headers: Record<string, string> = {}) {
  const h = new Headers(headers);
  if (jar.cookie) h.set("cookie", jar.cookie);
  return h;
}

async function register(prefix: string): Promise<{
  jar: Jar;
  albionName: string;
  userId: string;
}> {
  const suffix = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const albionName = `${prefix}_${suffix}`;
  const password = "regear22regear22";
  const res = await fetch(BASE_URL + "/api/auth/register", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ albionName, password, confirmPassword: password }),
  });
  const setCookie = res.headers.get("set-cookie");
  const jar: Jar = { cookie: setCookie ? setCookie.split(";")[0] : null };
  const body = (await res.json()) as { user?: { id: string } };
  if (!body.user?.id) {
    throw new Error(`register failed (${res.status}): ${JSON.stringify(body)}`);
  }
  return { jar, albionName, userId: body.user.id };
}

async function login(albionName: string, password: string): Promise<Jar> {
  const res = await fetch(BASE_URL + "/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ albionName, password }),
  });
  const setCookie = res.headers.get("set-cookie");
  return { cookie: setCookie ? setCookie.split(";")[0] : null };
}

async function submitVerification(jar: Jar): Promise<Response> {
  const form = new FormData();
  form.append("screenshot", tinyPngBlob(), "chars.png");
  return fetch(BASE_URL + "/api/verification", {
    method: "POST",
    headers: withCookies(jar),
    body: form,
  });
}

async function pageStatus(jar: Jar, path: string) {
  const res = await fetch(BASE_URL + path, {
    method: "GET",
    headers: withCookies(jar),
    redirect: "manual",
  });
  return { status: res.status, location: res.headers.get("location") };
}

async function api(jar: Jar, path: string, init: RequestInit = {}) {
  const res = await fetch(BASE_URL + path, {
    ...init,
    headers: withCookies(jar, {
      "content-type": "application/json",
      ...(init.headers as Record<string, string> | undefined),
    }),
  });
  const text = await res.text();
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  // Small helper so callers can .body?.foo without narrowing everywhere.
  return { status: res.status, body: body as any };
}

async function seedAdmin(): Promise<{ jar: Jar; albionName: string; userId: string }> {
  // Register a fresh account then hoist it straight to ADMIN + ACTIVE via
  // Prisma (bypassing the flow so we have an actor for every subsequent
  // admin API call regardless of what state the rest of the DB is in).
  const user = await register("SmokeAdmin");
  await prisma.user.update({
    where: { id: user.userId },
    data: { role: UserRole.ADMIN, status: UserStatus.ACTIVE },
  });
  const jar = await login(user.albionName, "regear22regear22");
  return { jar, albionName: user.albionName, userId: user.userId };
}

async function main() {
  await ensureServer();
  // Reset in-memory rate-limit buckets so this run starts from a known state
  // regardless of what previous smoke suites already consumed.
  await fetch(BASE_URL + "/api/dev-only/reset-rate-limit", { method: "POST" });

  console.log("bootstrap admin");
  const admin = await seedAdmin();
  ok("admin authenticated", !!admin.jar.cookie);

  const baselineAudit = await prisma.auditLog.count();

  // ============================================================================
  //  1. Approve-as-MEMBER happy path
  // ============================================================================
  console.log("\napprove as member");
  const member = await register("SmokeMember");
  ok("member registered PENDING", !!member.userId);
  {
    const r = await pageStatus(member.jar, "/regear");
    ok(
      "PENDING blocked from /regear",
      (r.status === 307 || r.status === 308) &&
        (r.location ?? "").endsWith("/verify"),
      r,
    );
  }
  {
    const res = await submitVerification(member.jar);
    ok("verification submitted → 201", res.status === 201, { status: res.status });
  }

  // Find the pending request via admin list.
  const listResBefore = await api(admin.jar, "/api/admin/membership-requests");
  ok(
    "admin can list PENDING requests",
    listResBefore.status === 200 && Array.isArray(listResBefore.body?.requests),
    listResBefore.body,
  );
  const memberRequest = (listResBefore.body?.requests as any[]).find(
    (r) => r.userId === member.userId,
  );
  ok("new request appears in admin list", !!memberRequest, memberRequest);

  {
    const r = await api(
      admin.jar,
      `/api/admin/membership-requests/${memberRequest.id}/approve`,
      {
        method: "PATCH",
        body: JSON.stringify({ role: "MEMBER" }),
      },
    );
    ok(
      "admin approves as MEMBER → 200",
      r.status === 200 &&
        r.body?.user?.role === "MEMBER" &&
        r.body?.user?.status === "ACTIVE",
      r.body,
    );
  }
  {
    // Refresh JWT so middleware sees the new status.
    const freshJar = await login(member.albionName, "regear22regear22");
    const r = await pageStatus(freshJar, "/regear");
    ok(
      "approved member reaches /regear",
      r.status === 200 ||
        (r.status === 307 && (r.location ?? "").includes("/regear/")),
      r,
    );
  }
  {
    const r = await api(
      admin.jar,
      `/api/admin/membership-requests/${memberRequest.id}/approve`,
      {
        method: "PATCH",
        body: JSON.stringify({ role: "MEMBER" }),
      },
    );
    ok(
      "double-approve blocked → 409",
      r.status === 409,
      { status: r.status, body: r.body },
    );
  }

  // ============================================================================
  //  2. Reject flow
  // ============================================================================
  console.log("\nreject");
  const rejected = await register("SmokeRejected");
  await submitVerification(rejected.jar);
  const listRejBefore = await api(admin.jar, "/api/admin/membership-requests");
  const rejectedRequest = (listRejBefore.body?.requests as any[]).find(
    (r) => r.userId === rejected.userId,
  );
  ok("rejected user's request is queued", !!rejectedRequest, rejectedRequest);
  {
    const r = await api(
      admin.jar,
      `/api/admin/membership-requests/${rejectedRequest.id}/reject`,
      { method: "PATCH" },
    );
    ok(
      "admin rejects request → 200",
      r.status === 200 && r.body?.request?.status === "REJECTED",
      r.body,
    );
  }
  {
    const freshJar = await login(rejected.albionName, "regear22regear22");
    const r = await pageStatus(freshJar, "/regear");
    ok(
      "rejected user still blocked from /regear",
      (r.status === 307 || r.status === 308) &&
        (r.location ?? "").endsWith("/verify"),
      r,
    );
  }
  {
    // Rejected user can resubmit verification.
    const freshJar = await login(rejected.albionName, "regear22regear22");
    const res = await submitVerification(freshJar);
    ok(
      "rejected user can resubmit verification → 201",
      res.status === 201,
      { status: res.status },
    );
  }

  // ============================================================================
  //  3. Approve-as-OFFICER
  // ============================================================================
  console.log("\napprove as officer");
  const officer = await register("SmokeOfficer");
  await submitVerification(officer.jar);
  const listOff = await api(admin.jar, "/api/admin/membership-requests");
  const officerRequest = (listOff.body?.requests as any[]).find(
    (r) => r.userId === officer.userId,
  );
  {
    const r = await api(
      admin.jar,
      `/api/admin/membership-requests/${officerRequest.id}/approve`,
      {
        method: "PATCH",
        body: JSON.stringify({ role: "OFFICER" }),
      },
    );
    ok(
      "admin approves as OFFICER → 200 + role=OFFICER",
      r.status === 200 &&
        r.body?.user?.role === "OFFICER" &&
        r.body?.user?.status === "ACTIVE",
      r.body,
    );
  }
  {
    const freshJar = await login(officer.albionName, "regear22regear22");
    const r = await pageStatus(freshJar, "/officer");
    ok(
      "new officer reaches /officer",
      r.status === 200,
      r,
    );
  }
  {
    // ADMIN role can't be granted via approve endpoint.
    const bogus = await register("SmokeBogus");
    await submitVerification(bogus.jar);
    const listBogus = await api(admin.jar, "/api/admin/membership-requests");
    const bogusReq = (listBogus.body?.requests as any[]).find(
      (r) => r.userId === bogus.userId,
    );
    const r = await api(
      admin.jar,
      `/api/admin/membership-requests/${bogusReq.id}/approve`,
      {
        method: "PATCH",
        body: JSON.stringify({ role: "ADMIN" }),
      },
    );
    ok(
      "approve as ADMIN rejected → 400",
      r.status === 400,
      { status: r.status, body: r.body },
    );
    // Clean up so the leftover request doesn't clutter subsequent runs.
    await prisma.guildMembershipRequest
      .deleteMany({ where: { userId: bogus.userId } })
      .catch(() => {});
    await prisma.user.delete({ where: { id: bogus.userId } }).catch(() => {});
  }

  // ============================================================================
  //  4. Remove ACTIVE member → locked out
  // ============================================================================
  console.log("\nremove active user");
  {
    const r = await api(
      admin.jar,
      `/api/admin/users/${member.userId}/status`,
      {
        method: "PATCH",
        body: JSON.stringify({ status: "REMOVED" }),
      },
    );
    ok(
      "admin sets member to REMOVED → 200",
      r.status === 200 && r.body?.user?.status === "REMOVED",
      r.body,
    );
  }
  {
    // REMOVED users can't even log back in (login refuses 403).
    const res = await fetch(BASE_URL + "/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        albionName: member.albionName,
        password: "regear22regear22",
      }),
    });
    ok(
      "REMOVED user login → 403",
      res.status === 403,
      { status: res.status },
    );
  }

  // ============================================================================
  //  5. IGN rename
  // ============================================================================
  console.log("\nign rename");
  const rename = await register("SmokeRename");
  await prisma.user.update({
    where: { id: rename.userId },
    data: { status: UserStatus.ACTIVE },
  });
  const targetIgn = `Renamed_${Date.now().toString(36)}`;
  {
    const r = await api(admin.jar, `/api/admin/users/${rename.userId}/ign`, {
      method: "PATCH",
      body: JSON.stringify({ albionName: targetIgn }),
    });
    ok(
      "admin renames user → 200",
      r.status === 200 && r.body?.user?.albionName === targetIgn,
      r.body,
    );
    const db = await prisma.user.findUnique({ where: { id: rename.userId } });
    ok(
      "normalizedIgn updated in DB",
      db?.normalizedIgn === normalizeIgn(targetIgn),
      { normalizedIgn: db?.normalizedIgn, expected: normalizeIgn(targetIgn) },
    );
  }
  {
    // Rename to an existing IGN → 409.
    const r = await api(admin.jar, `/api/admin/users/${rename.userId}/ign`, {
      method: "PATCH",
      body: JSON.stringify({ albionName: admin.albionName }),
    });
    ok("rename collision → 409", r.status === 409, r.body);
  }

  // ============================================================================
  //  6. Audit log rows written
  // ============================================================================
  console.log("\naudit log");
  const finalAudit = await prisma.auditLog.count();
  ok(
    "audit rows increased",
    finalAudit > baselineAudit,
    { before: baselineAudit, after: finalAudit },
  );
  const recent = await prisma.auditLog.findMany({
    where: { createdAt: { gt: new Date(Date.now() - 5 * 60_000) } },
    orderBy: { createdAt: "desc" },
    take: 20,
  });
  const actions = new Set(recent.map((r) => r.action));
  ok("MEMBERSHIP_APPROVED audit present", actions.has("MEMBERSHIP_APPROVED"));
  ok("MEMBERSHIP_REJECTED audit present", actions.has("MEMBERSHIP_REJECTED"));
  ok("USER_STATUS_CHANGED audit present", actions.has("USER_STATUS_CHANGED"));
  ok("USER_IGN_CHANGED audit present", actions.has("USER_IGN_CHANGED"));

  // ============================================================================
  //  7. Non-admin blocked from admin APIs
  // ============================================================================
  console.log("\nadmin route protection");
  {
    // Fresh MEMBER user.
    const stranger = await register("SmokeStranger");
    await prisma.user.update({
      where: { id: stranger.userId },
      data: { status: UserStatus.ACTIVE },
    });
    const strangerJar = await login(stranger.albionName, "regear22regear22");
    // GET (listing) endpoint.
    {
      const r = await api(strangerJar, "/api/admin/membership-requests");
      ok(
        "member cannot list membership requests → 401/403",
        r.status === 401 || r.status === 403,
        r,
      );
    }
    // PATCH endpoints. Route method must match otherwise Next returns 405
    // before the auth guard runs, giving a false pass.
    {
      const r = await api(strangerJar, `/api/admin/users/${stranger.userId}/ign`, {
        method: "PATCH",
        body: JSON.stringify({ albionName: "Doesnt_Matter" }),
      });
      ok(
        "member cannot PATCH /users/[id]/ign → 401/403",
        r.status === 401 || r.status === 403,
        r,
      );
    }
    {
      const r = await api(strangerJar, `/api/admin/users/${stranger.userId}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status: "REMOVED" }),
      });
      ok(
        "member cannot PATCH /users/[id]/status → 401/403",
        r.status === 401 || r.status === 403,
        r,
      );
    }
    {
      const r = await api(strangerJar, `/api/admin/users/${stranger.userId}/role`, {
        method: "PATCH",
        body: JSON.stringify({ role: "ADMIN" }),
      });
      ok(
        "member cannot PATCH /users/[id]/role → 401/403",
        r.status === 401 || r.status === 403,
        r,
      );
    }
    {
      // Fake ID is fine — the auth check happens first.
      const r = await api(strangerJar, "/api/admin/membership-requests/bogus/approve", {
        method: "PATCH",
        body: JSON.stringify({ role: "MEMBER" }),
      });
      ok(
        "member cannot PATCH .../approve → 401/403",
        r.status === 401 || r.status === 403,
        r,
      );
    }
    // Guest cookieless calls too.
    {
      const r = await api({ cookie: null }, "/api/admin/membership-requests");
      ok("guest → GET /api/admin/membership-requests → 401", r.status === 401, r);
    }
    // Cleanup.
    await prisma.user.delete({ where: { id: stranger.userId } }).catch(() => {});
  }

  // ============================================================================
  //  8. Rate limiting fires eventually
  // ============================================================================
  console.log("\nrate limiting");
  {
    // Fire 25 login attempts with a bogus password from this process. Limit is
    // 30/15min per IP, but the earlier smoke_admin flow also chewed through a
    // dozen or so. Whichever hits 30 first wins; we just need to see a 429
    // before we give up.
    let seen429 = false;
    for (let i = 0; i < 40; i++) {
      const r = await fetch(BASE_URL + "/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          albionName: `nobody_${i}`,
          password: "wrong",
        }),
      });
      if (r.status === 429) {
        seen429 = true;
        break;
      }
    }
    ok("login endpoint eventually rate-limits (429)", seen429);
  }

  // ============================================================================
  //  Cleanup
  // ============================================================================
  console.log("\ncleanup");
  const emails = [
    admin.userId,
    member.userId,
    rejected.userId,
    officer.userId,
    rename.userId,
  ];
  await prisma.auditLog
    .deleteMany({
      where: {
        OR: [
          { actorId: { in: emails } },
          { targetId: { in: emails } },
        ],
      },
    })
    .catch(() => {});
  await prisma.guildMembershipRequest
    .deleteMany({ where: { userId: { in: emails } } })
    .catch(() => {});
  await prisma.user
    .deleteMany({ where: { id: { in: emails } } })
    .catch(() => {});

  console.log(
    failures === 0
      ? "\nAdmin smoke: all checks passed."
      : `\nAdmin smoke: ${failures} FAILURE(s).`,
  );
  await prisma.$disconnect();
  process.exit(failures === 0 ? 0 : 1);
}

main().catch(async (err) => {
  console.error(err);
  await prisma.$disconnect().catch(() => {});
  process.exit(1);
});

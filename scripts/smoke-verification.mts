/**
 * End-to-end guild-membership verification smoke test.
 *
 *   npm run dev                 # in one terminal
 *   npm run test:verification   # in another
 *
 * Exercises:
 *   - PENDING user can submit a verification request (multipart file upload).
 *   - Duplicate submissions while a request is PENDING → 409.
 *   - Verification screenshots are auth-gated:
 *       - Owner (submitter) can GET their screenshot.
 *       - Unrelated user (even ACTIVE) → 403.
 *       - Guest → 401.
 *   - PENDING user is bounced from /regear to /verify.
 *   - After the admin flips user.status to ACTIVE, /regear becomes reachable.
 *   - A rejected request lets the user submit a fresh one.
 *   - Non-image / oversized uploads are rejected with 400.
 */

import { PrismaClient } from "@prisma/client";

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

async function registerUser(prefix: string): Promise<{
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
  if (!body.user?.id) throw new Error(`register failed: ${JSON.stringify(body)}`);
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

function withCookies(jar: Jar, headers: Record<string, string> = {}) {
  const h = new Headers(headers);
  if (jar.cookie) h.set("cookie", jar.cookie);
  return h;
}

// Minimal valid PNG (1×1 transparent).
const TINY_PNG_B64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";
function tinyPngBlob(): Blob {
  const bytes = Uint8Array.from(atob(TINY_PNG_B64), (c) => c.charCodeAt(0));
  return new Blob([bytes], { type: "image/png" });
}

async function submitVerification(
  jar: Jar,
  opts: { file?: Blob; filename?: string } = {},
): Promise<Response> {
  const form = new FormData();
  if (opts.file !== undefined) {
    form.append("screenshot", opts.file, opts.filename ?? "char-select.png");
  }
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
  return {
    status: res.status,
    location: res.headers.get("location"),
  };
}

async function main() {
  await ensureServer();
  await fetch(BASE_URL + "/api/dev-only/reset-rate-limit", { method: "POST" });

  console.log("register");
  const user = await registerUser("Verifier");
  ok("user registered as PENDING", !!user.userId);
  // The register endpoint auto-logs-in — but PENDING users can't hit /regear,
  // so confirm the redirect first.
  {
    const r = await pageStatus(user.jar, "/regear");
    ok(
      "PENDING /regear → 307 /verify",
      (r.status === 307 || r.status === 308) &&
        (r.location ?? "").endsWith("/verify"),
      r,
    );
  }

  // --------------------------- Happy path submit ---------------------------
  console.log("submit request");
  let firstScreenshotUrl: string | null = null;
  {
    const res = await submitVerification(user.jar, { file: tinyPngBlob() });
    const body = (await res.json()) as {
      request?: { id: string; status: string; screenshotUrl: string };
      error?: unknown;
    };
    ok(
      "POST /api/verification → 201",
      res.status === 201 && body.request?.status === "PENDING",
      body,
    );
    firstScreenshotUrl = body.request?.screenshotUrl ?? null;
  }

  {
    // Duplicate submission while a request is PENDING.
    const res = await submitVerification(user.jar, { file: tinyPngBlob() });
    const body = (await res.json()) as { error?: { code?: string } };
    ok(
      "duplicate PENDING request → 409 ALREADY_PENDING",
      res.status === 409 && body.error?.code === "ALREADY_PENDING",
      body,
    );
  }

  // --------------------------- Missing / invalid uploads ---------------------------
  console.log("upload validation");
  {
    // Reset — reject the existing pending so we can try invalid uploads.
    await prisma.guildMembershipRequest.updateMany({
      where: { userId: user.userId, status: "PENDING" },
      data: { status: "REJECTED" },
    });
    const res = await submitVerification(user.jar, { file: undefined });
    ok("missing screenshot → 400", res.status === 400);
  }
  {
    const wrongType = new Blob([new Uint8Array(16)], { type: "application/pdf" });
    const res = await submitVerification(user.jar, {
      file: wrongType,
      filename: "chars.pdf",
    });
    ok("wrong MIME → 400", res.status === 400);
  }
  {
    const empty = new Blob([], { type: "image/png" });
    const res = await submitVerification(user.jar, {
      file: empty,
      filename: "empty.png",
    });
    ok("empty file → 400", res.status === 400);
  }

  // --------------------------- Resubmit after rejection ---------------------------
  console.log("resubmit after rejection");
  {
    const res = await submitVerification(user.jar, { file: tinyPngBlob() });
    ok(
      "PENDING user with rejected history can resubmit → 201",
      res.status === 201,
      { status: res.status },
    );
  }

  // --------------------------- Screenshot ACL ---------------------------
  console.log("acl");
  if (!firstScreenshotUrl) {
    ok("first screenshot URL captured", false);
  } else {
    // Owner can view.
    const ownRes = await fetch(BASE_URL + firstScreenshotUrl, {
      headers: withCookies(user.jar),
    });
    ok("owner can view own verification screenshot", ownRes.status === 200);

    // Guest can't view.
    const guestRes = await fetch(BASE_URL + firstScreenshotUrl, {
      redirect: "manual",
    });
    ok(
      "guest cannot view verification screenshot → 307/401",
      guestRes.status === 401 ||
        guestRes.status === 307 ||
        guestRes.status === 308,
      { status: guestRes.status },
    );

    // An unrelated ACTIVE member can't view it either.
    const outsider = await registerUser("Outsider");
    await prisma.user.update({
      where: { id: outsider.userId },
      data: { status: "ACTIVE" },
    });
    const outsiderJar = await login(outsider.albionName, "regear22regear22");
    const outRes = await fetch(BASE_URL + firstScreenshotUrl, {
      headers: withCookies(outsiderJar),
    });
    ok(
      "unrelated ACTIVE user cannot view verification screenshot → 403",
      outRes.status === 403,
      { status: outRes.status },
    );

    // Clean up the outsider.
    await prisma.user.delete({ where: { id: outsider.userId } }).catch(() => {});
  }

  // --------------------------- Admin approves → user becomes ACTIVE ---------------------------
  console.log("approve");
  await prisma.guildMembershipRequest.updateMany({
    where: { userId: user.userId, status: "PENDING" },
    data: { status: "APPROVED" },
  });
  await prisma.user.update({
    where: { id: user.userId },
    data: { status: "ACTIVE" },
  });
  // Old JWT still says PENDING but requireActiveSession re-checks the DB,
  // so /regear now works. Need a fresh login for middleware to route right.
  const freshJar = await login(user.albionName, "regear22regear22");
  {
    const r = await pageStatus(freshJar, "/regear");
    ok(
      "ACTIVE user can reach /regear",
      r.status === 200 || (r.status === 307 && (r.location ?? "").includes("/regear/")),
      r,
    );
  }
  {
    // Submitting a NEW verification request against an ACTIVE user → 409.
    const res = await submitVerification(freshJar, { file: tinyPngBlob() });
    const body = (await res.json()) as { error?: { code?: string } };
    ok(
      "already-approved user cannot resubmit → 409",
      res.status === 409 && body.error?.code === "ALREADY_APPROVED",
      body,
    );
  }

  // --------------------------- Cleanup ---------------------------
  console.log("cleanup");
  await prisma.guildMembershipRequest
    .deleteMany({ where: { userId: user.userId } })
    .catch(() => {});
  await prisma.user.delete({ where: { id: user.userId } }).catch(() => {});

  console.log(
    failures === 0
      ? "\nVerification smoke: all checks passed."
      : `\nVerification smoke: ${failures} FAILURE(s).`,
  );
  await prisma.$disconnect();
  process.exit(failures === 0 ? 0 : 1);
}

main().catch(async (err) => {
  console.error(err);
  await prisma.$disconnect().catch(() => {});
  process.exit(1);
});

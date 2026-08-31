/**
 * End-to-end regear thread smoke test.
 *
 *   npm run dev            # in one terminal
 *   npm run test:regear    # in another
 *
 * Verifies:
 *   - Lazy seeding creates the catalog exactly once (idempotent).
 *   - `getOrCreateThread` never produces duplicates for the same (cat, day).
 *   - Threads created on different days remain distinct.
 *   - `/regear/<slug>` redirects to today's canonical URL.
 *   - `/regear/<slug>/<date>` renders 200 for known dates and 404 for bogus ones.
 *   - Only ADMIN can browse without a session? No — every signed-in role can view.
 */

import { PrismaClient, UserStatus } from "@prisma/client";
import {
  CATEGORY_SEEDS,
  ensureCategoriesSeeded,
  resetCategorySeedCache,
} from "../src/lib/categories";
import {
  addDays,
  formatDateOnly,
  todayInTimezone,
} from "../src/lib/date";
import { getOrCreateThread } from "../src/lib/threads";

const BASE_URL = process.env.BASE_URL ?? "http://localhost:3000";
const TZ = process.env.GUILD_TIMEZONE ?? "UTC";

const prisma = new PrismaClient();

let failures = 0;
function ok(label: string, cond: boolean, extra?: unknown) {
  if (cond) console.log(`  ✓ ${label}`);
  else {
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

async function registerAndLogin(cookieJar: { cookie: string | null }) {
  const suffix = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const info = {
    albionName: `RegSmoker_${suffix}`,
    password: "regear22regear22",
    confirmPassword: "regear22regear22",
  };
  const res = await fetch(BASE_URL + "/api/auth/register", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(info),
  });
  const status = res.status;

  // Flip to ACTIVE directly in the DB so we don't depend on an admin approver.
  // Middleware uses the JWT `status` claim for its fast-path, so we must
  // re-login afterwards to mint a new token that says ACTIVE.
  await prisma.user.update({
    where: { normalizedIgn: info.albionName.toLowerCase() },
    data: { status: UserStatus.ACTIVE },
  });

  const login = await fetch(BASE_URL + "/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      albionName: info.albionName,
      password: info.password,
    }),
  });
  const setCookie = login.headers.get("set-cookie");
  if (setCookie) cookieJar.cookie = setCookie.split(";")[0];

  return { albionName: info.albionName, status };
}

async function pageResult(jar: { cookie: string | null }, path: string) {
  const headers = new Headers();
  if (jar.cookie) headers.set("cookie", jar.cookie);
  const res = await fetch(BASE_URL + path, { headers, redirect: "manual" });
  return {
    status: res.status,
    location: res.headers.get("location"),
    body: res.status === 200 ? await res.text() : "",
  };
}

async function main() {
  await ensureServer();
  await fetch(BASE_URL + "/api/dev-only/reset-rate-limit", { method: "POST" });

  // 1. Wipe pre-existing regear data so seeding + upsert behaviours are
  //    exercised from a clean baseline. Order matters: submissions →
  //    screenshots → threads → categories, otherwise RESTRICT FKs bite.
  await prisma.submissionScreenshot.deleteMany({});
  await prisma.submissionItem.deleteMany({});
  await prisma.regearSubmission.deleteMany({});
  await prisma.regearThread.deleteMany({});
  await prisma.category.deleteMany({});
  resetCategorySeedCache();

  console.log("seeding");
  await ensureCategoriesSeeded();
  {
    const rows = await prisma.category.findMany({ orderBy: { sortOrder: "asc" } });
    ok(
      `exactly ${CATEGORY_SEEDS.length} categories seeded`,
      rows.length === CATEGORY_SEEDS.length,
      rows.map((r) => r.slug),
    );
    ok(
      "seed order preserves expected slugs",
      rows.map((r) => r.slug).join(",") ===
        CATEGORY_SEEDS.map((s) => s.slug).join(","),
      rows.map((r) => r.slug),
    );
  }

  // 2. Re-seed = still the same catalog.
  console.log("idempotent re-seed");
  resetCategorySeedCache();
  await ensureCategoriesSeeded();
  await ensureCategoriesSeeded();
  {
    const count = await prisma.category.count();
    ok("re-seed does not duplicate", count === CATEGORY_SEEDS.length, count);
  }

  // 3. `getOrCreateThread` — first call creates, second call returns the same row.
  console.log("thread creation");
  const today = todayInTimezone(TZ);
  const yesterday = addDays(today, -1);
  const twoDaysAgo = addDays(today, -2);

  const t1a = await getOrCreateThread("dps", today);
  const t1b = await getOrCreateThread("dps", today);
  const t1c = await getOrCreateThread("dps", today);
  ok("dps+today creates a row", !!t1a?.thread.id);
  ok("dps+today is idempotent", t1a?.thread.id === t1b?.thread.id);
  ok("dps+today stays idempotent under repeat", t1b?.thread.id === t1c?.thread.id);

  const t2 = await getOrCreateThread("dps", yesterday);
  ok("dps+yesterday is a distinct thread", t2?.thread.id !== t1a?.thread.id);

  const t3 = await getOrCreateThread("tank", today);
  ok("tank+today is a distinct thread from dps+today", t3?.thread.id !== t1a?.thread.id);

  const t4 = await getOrCreateThread("dps", twoDaysAgo);
  ok("dps+two-days-ago is yet another distinct thread", t4?.thread.id !== t2?.thread.id);

  {
    const count = await prisma.regearThread.count();
    ok("exactly 4 threads exist so far", count === 4, count);
  }

  // 4. Unknown category slug → null (no thread created).
  {
    const bogus = await getOrCreateThread("wizard", today);
    ok("unknown slug → null", bogus === null);
    const count = await prisma.regearThread.count();
    ok("unknown slug did not create a row", count === 4, count);
  }

  // 5. HTTP surface — a signed-in member can browse.
  console.log("http surface");
  const jar = { cookie: null as string | null };
  const reg = await registerAndLogin(jar);
  ok("smoke user registered", reg.status === 201);

  {
    const r = await pageResult(jar, "/regear");
    ok("/regear returns 200", r.status === 200);
    ok(
      "homepage renders open thread Gucci Regears",
      r.body.includes("Gucci Regears"),
    );
    ok(
      "homepage does not list T10 regear as a thread card",
      !r.body.includes("T10 regear"),
    );
  }

  {
    const r = await pageResult(jar, "/regear/gucci-regears");
    ok(
      "/regear/gucci-regears redirects",
      r.status === 307 || r.status === 308,
      r,
    );
  }

  {
    const path = `/regear/gucci-regears/${formatDateOnly(today)}`;
    const r = await pageResult(jar, path);
    ok(`${path} → 200 without combat role`, r.status === 200);
    ok(
      "gucci thread shows the category name",
      r.body.toUpperCase().includes("GUCCI"),
    );
  }

  {
    const dps = await prisma.category.findUniqueOrThrow({ where: { slug: "dps" } });
    const smoker = await prisma.user.findUniqueOrThrow({
      where: { normalizedIgn: reg.albionName.toLowerCase() },
    });
    await prisma.userCategoryAccess.create({
      data: { userId: smoker.id, categoryId: dps.id },
    });
  }

  {
    const r = await pageResult(jar, "/regear/dps");
    ok(
      "/regear/dps redirects",
      r.status === 307 || r.status === 308,
      r,
    );
    ok(
      "/regear/dps → today's canonical URL",
      (r.location ?? "").endsWith(`/regear/dps/${formatDateOnly(today)}`),
      r,
    );
  }

  {
    const path = `/regear/dps/${formatDateOnly(today)}`;
    const r = await pageResult(jar, path);
    ok(`${path} → 200`, r.status === 200);
    ok(
      "thread page shows the category name",
      r.body.toUpperCase().includes("DPS"),
    );
    ok(
      "thread page shows empty state copy",
      // Members see the personal variant; officers see the guild-wide one.
      // The smoke user is a fresh MEMBER, so we match the member copy.
      r.body.includes("haven&#x27;t submitted a regear yet") ||
        r.body.includes("haven't submitted a regear yet") ||
        r.body.includes("No regear submissions yet"),
    );
    ok("thread page marks today with 'Today' badge", r.body.includes("Today"));
  }

  {
    const path = `/regear/dps/${formatDateOnly(yesterday)}`;
    const r = await pageResult(jar, path);
    ok(`${path} → 200 (historical)`, r.status === 200);
    ok(
      "historical thread page shows 'Archive' badge",
      r.body.includes("Archive"),
    );
  }

  // For invalid slug/date the page renders our not-found UI. Because the
  // async (app) layout has already started streaming by the time the page
  // calls `notFound()`, Next serves it as 200 with the not-found body
  // inline. We assert on the body to catch the "renders as if it's real"
  // regression.
  {
    const r = await pageResult(jar, "/regear/wizard/2026-08-28");
    ok(
      "/regear/wizard/... renders not-found UI",
      r.body.includes("Off the map"),
      { status: r.status },
    );
    ok(
      "/regear/wizard/... does NOT render 'WIZARD' as a category",
      !/font-display[^>]*>WIZARD/i.test(r.body),
    );
  }

  {
    const r = await pageResult(jar, "/regear/dps/not-a-date");
    ok(
      "/regear/dps/not-a-date renders not-found UI",
      r.body.includes("Off the map"),
      { status: r.status },
    );
  }

  {
    const r = await pageResult(jar, "/regear/dps/2026-02-30");
    ok(
      "/regear/dps/2026-02-30 renders not-found UI",
      r.body.includes("Off the map"),
      { status: r.status },
    );
  }

  // 6. Direct duplicate creation attempt via Prisma (bypassing our helper) is
  //    rejected by the unique index — protects against races.
  console.log("db constraint");
  {
    const category = await prisma.category.findUniqueOrThrow({
      where: { slug: "dps" },
    });
    try {
      await prisma.regearThread.create({
        data: { categoryId: category.id, date: today },
      });
      ok("DB unique index rejects duplicate (categoryId,date)", false);
    } catch {
      ok("DB unique index rejects duplicate (categoryId,date)", true);
    }
  }

  // -------------------- Cleanup --------------------
  await prisma.regearThread.deleteMany({});
  await prisma.user.deleteMany({
    where: { normalizedIgn: { startsWith: "regsmoker_" } },
  });
  // Categories stay — they're static app data.
  await prisma.$disconnect();

  if (failures > 0) {
    console.log(`\n${failures} failure(s).`);
    process.exit(1);
  }
  console.log("\nAll regear smoke assertions passed.");
}

main().catch(async (err) => {
  console.error(err);
  await prisma.$disconnect().catch(() => {});
  process.exit(1);
});

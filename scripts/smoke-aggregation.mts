/**
 * End-to-end aggregation / tally smoke test.
 *
 *   npm run dev              # in one terminal
 *   npm run test:aggregation # in another
 *
 * Drives real HTTP requests through the create → edit → review → delete
 * lifecycle and asserts that the DB-backed `threadTotals` / `categoryTotals`
 * / `globalTotals` produce the expected Requested / Approved / Regeared /
 * Remaining numbers after every mutation. This is the counterpart to the
 * pure unit tests in `tests/aggregation.test.ts` — pure fold logic there,
 * live status transitions here.
 */

import { PrismaClient, UserRole } from "@prisma/client";
import { formatDateOnly, parseDateOnly, todayInTimezone } from "../src/lib/date";
import { ensureItemsSeeded, normalizeItemName } from "../src/lib/items";
import { findThread } from "../src/lib/threads";
import {
  threadTotals,
  categoryTotals,
  globalTotals,
  submissionStatusCounts,
  type ItemAggregateWithItem,
} from "../src/lib/aggregation";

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
  const info = {
    albionName: `${prefix}_${suffix}`,
    password: "regear22regear22",
    confirmPassword: "regear22regear22",
  };
  const res = await fetch(BASE_URL + "/api/auth/register", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(info),
  });
  const setCookie = res.headers.get("set-cookie");
  const jar: Jar = { cookie: setCookie ? setCookie.split(";")[0] : null };
  const body = (await res.json()) as { user?: { id: string } };
  if (!body.user?.id) throw new Error(`register failed: ${JSON.stringify(body)}`);
  await prisma.user.update({
    where: { id: body.user.id },
    data: { status: "ACTIVE" },
  });
  return { jar, albionName: info.albionName, userId: body.user.id };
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

const TINY_PNG_B64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";
function tinyPngBlob(): Blob {
  const bytes = Uint8Array.from(atob(TINY_PNG_B64), (c) => c.charCodeAt(0));
  return new Blob([bytes], { type: "image/png" });
}

async function createSubmission(
  jar: Jar,
  categorySlug: string,
  date: string,
  items: { itemId: string; tier?: number; quantity: number }[],
): Promise<string> {
  const form = new FormData();
  const payload = {
    categorySlug,
    date,
    items: items.map((i) => ({ tier: 8, ...i })),
  };
  form.append("metadata", JSON.stringify(payload));
  form.append("screenshot", tinyPngBlob(), "death.png");
  const res = await fetch(BASE_URL + "/api/regear/submissions", {
    method: "POST",
    headers: withCookies(jar),
    body: form,
  });
  if (res.status !== 201) {
    const body = await res.text().catch(() => "");
    throw new Error(`create failed ${res.status}: ${body}`);
  }
  const data = (await res.json()) as { submission: { id: string } };
  return data.submission.id;
}

async function reviewSubmission(
  jar: Jar,
  id: string,
  status: "APPROVED" | "REJECTED" | "REGEARED" | "PENDING",
): Promise<Response> {
  return fetch(BASE_URL + `/api/regear/submissions/${id}/review`, {
    method: "POST",
    headers: withCookies(jar, { "content-type": "application/json" }),
    body: JSON.stringify({ status }),
  });
}

async function patchSubmission(
  jar: Jar,
  id: string,
  body: Record<string, unknown>,
): Promise<Response> {
  return fetch(BASE_URL + "/api/regear/submissions/" + id, {
    method: "PATCH",
    headers: withCookies(jar, { "content-type": "application/json" }),
    body: JSON.stringify(body),
  });
}

async function deleteSubmission(jar: Jar, id: string): Promise<Response> {
  return fetch(BASE_URL + "/api/regear/submissions/" + id, {
    method: "DELETE",
    headers: withCookies(jar),
  });
}

interface Tally {
  requested: number;
  approved: number;
  regeared: number;
  remaining: number;
}

/**
 * Sum every aggregate row for a specific item id across tiers. Returns a
 * zeroed placeholder if the item is absent — makes assertions read
 * naturally and stays tier-agnostic.
 */
function pick(rows: ItemAggregateWithItem[], itemId: string): Tally {
  const acc: Tally = { requested: 0, approved: 0, regeared: 0, remaining: 0 };
  for (const row of rows) {
    if (row.itemId !== itemId) continue;
    acc.requested += row.requested;
    acc.approved += row.approved;
    acc.regeared += row.regeared;
    acc.remaining += row.remaining;
  }
  return acc;
}

/**
 * Snapshot the current state of a (categorySlug, dateIso) thread so the
 * smoke test can assert deltas against it. This keeps the smoke robust to
 * any pre-existing real user data in the same thread.
 */
async function baselineFor(
  categorySlug: string,
  dateIso: string,
): Promise<Map<string, Tally>> {
  const date = parseDateOnly(dateIso);
  if (!date) throw new Error(`bad date ${dateIso}`);
  const found = await findThread(categorySlug, date);
  const m = new Map<string, Tally>();
  if (!found) return m;
  const rows = await threadTotals(found.thread.id);
  for (const r of rows) {
    const cur = m.get(r.itemId) ?? {
      requested: 0,
      approved: 0,
      regeared: 0,
      remaining: 0,
    };
    cur.requested += r.requested;
    cur.approved += r.approved;
    cur.regeared += r.regeared;
    cur.remaining += r.remaining;
    m.set(r.itemId, cur);
  }
  return m;
}

function baseline(m: Map<string, Tally>, itemId: string): Tally {
  return m.get(itemId) ?? { requested: 0, approved: 0, regeared: 0, remaining: 0 };
}

function delta(cur: Tally, base: Tally): Tally {
  return {
    requested: cur.requested - base.requested,
    approved: cur.approved - base.approved,
    regeared: cur.regeared - base.regeared,
    remaining: Math.max(0, cur.remaining - base.remaining),
  };
}

function tallyEq(
  actual: Tally,
  expected: { req: number; app: number; reg: number; rem: number },
): boolean {
  return (
    actual.requested === expected.req &&
    actual.approved === expected.app &&
    actual.regeared === expected.reg &&
    actual.remaining === expected.rem
  );
}

async function main() {
  await ensureServer();
  await fetch(BASE_URL + "/api/dev-only/reset-rate-limit", { method: "POST" });

  console.log("prepare");
  await ensureItemsSeeded();

  const scythe = await prisma.item.findUnique({
    where: { normalizedName: normalizeItemName("Soulscythe") },
  });
  const jacket = await prisma.item.findUnique({
    where: { normalizedName: normalizeItemName("Merc Jacket") },
  });
  const boots = await prisma.item.findUnique({
    where: { normalizedName: normalizeItemName("Judicator Boots") },
  });
  if (!scythe || !jacket || !boots) {
    throw new Error("Expected seed items missing — run `npm run db:seed`.");
  }

  const today = formatDateOnly(todayInTimezone(TZ));

  // -------------------- Set up players + officer --------------------
  console.log("users");
  const playerA = await registerUser("PlayerA");
  const playerB = await registerUser("PlayerB");
  const playerC = await registerUser("PlayerC");
  const officer = await registerUser("Officer");

  await prisma.user.updateMany({
    where: { id: { in: [playerA.userId, playerB.userId, playerC.userId] } },
    data: { role: UserRole.MEMBER },
  });
  await prisma.user.update({
    where: { id: officer.userId },
    data: { role: UserRole.OFFICER },
  });

  const jarA = await login(playerA.albionName, "regear22regear22");
  const jarB = await login(playerB.albionName, "regear22regear22");
  const jarC = await login(playerC.albionName, "regear22regear22");
  const jarOfficer = await login(officer.albionName, "regear22regear22");
  ok(
    "all cookies established",
    !!(jarA.cookie && jarB.cookie && jarC.cookie && jarOfficer.cookie),
  );

  // -------------------- Scenario: spec's Player A/B/C example --------------------
  //
  //   Player A: scythe x1, jacket x1
  //   Player B: scythe x1, jacket x1
  //   Player C: scythe x1, boots x1
  //
  // Approving all three should yield: scythe 3, jacket 2, boots 1.
  //
  console.log("scenario: 3 players, mixed items");

  // Baseline before any smoke submissions land in DPS today — the user may
  // have real data there.
  const dpsBase = await baselineFor("dps", today);

  const idA = await createSubmission(jarA, "dps", today, [
    { itemId: scythe.id, quantity: 1 },
    { itemId: jacket.id, tier: 9, quantity: 1 },
  ]);
  const idB = await createSubmission(jarB, "dps", today, [
    { itemId: scythe.id, quantity: 1 },
    { itemId: jacket.id, tier: 9, quantity: 1 },
  ]);
  const idC = await createSubmission(jarC, "dps", today, [
    { itemId: scythe.id, quantity: 1 },
    { itemId: boots.id, quantity: 1 },
  ]);

  const submissionA = await prisma.regearSubmission.findUniqueOrThrow({ where: { id: idA } });
  const threadId = submissionA.regearThreadId;

  // All PENDING — Requested should be 3/2/1, Approved 0, Remaining 0.
  {
    const tally = await threadTotals(threadId);
    const d = (id: string) => delta(pick(tally, id), baseline(dpsBase, id));
    ok(
      "3× PENDING → Requested=3/2/1, Approved=0, Remaining=0 (scythe)",
      tallyEq(d(scythe.id), { req: 3, app: 0, reg: 0, rem: 0 }),
      d(scythe.id),
    );
    ok(
      "3× PENDING → jacket Requested=2",
      tallyEq(d(jacket.id), { req: 2, app: 0, reg: 0, rem: 0 }),
    );
    ok(
      "3× PENDING → boots Requested=1",
      tallyEq(d(boots.id), { req: 1, app: 0, reg: 0, rem: 0 }),
    );
  }

  // Approve all three via the officer endpoint.
  ok(
    "officer approves A",
    (await reviewSubmission(jarOfficer, idA, "APPROVED")).status === 200,
  );
  ok(
    "officer approves B",
    (await reviewSubmission(jarOfficer, idB, "APPROVED")).status === 200,
  );
  ok(
    "officer approves C",
    (await reviewSubmission(jarOfficer, idC, "APPROVED")).status === 200,
  );

  {
    const tally = await threadTotals(threadId);
    const d = (id: string) => delta(pick(tally, id), baseline(dpsBase, id));
    ok(
      "APPROVED × 3 → scythe req=3 app=3 reg=0 rem=3",
      tallyEq(d(scythe.id), { req: 3, app: 3, reg: 0, rem: 3 }),
      d(scythe.id),
    );
    ok(
      "APPROVED × 3 → jacket req=2 app=2 reg=0 rem=2",
      tallyEq(d(jacket.id), { req: 2, app: 2, reg: 0, rem: 2 }),
    );
    ok(
      "APPROVED × 3 → boots req=1 app=1 reg=0 rem=1",
      tallyEq(d(boots.id), { req: 1, app: 1, reg: 0, rem: 1 }),
    );
  }

  // Mark A as REGEARED — should stay in Approved & Requested but move to Regeared, drop Remaining.
  ok(
    "officer marks A as REGEARED",
    (await reviewSubmission(jarOfficer, idA, "REGEARED")).status === 200,
  );
  {
    const tally = await threadTotals(threadId);
    const d = (id: string) => delta(pick(tally, id), baseline(dpsBase, id));
    ok(
      "REGEARED counted in Approved but not Remaining (scythe)",
      tallyEq(d(scythe.id), { req: 3, app: 3, reg: 1, rem: 2 }),
      d(scythe.id),
    );
    ok(
      "REGEARED counted in Approved but not Remaining (jacket)",
      tallyEq(d(jacket.id), { req: 2, app: 2, reg: 1, rem: 1 }),
    );
  }

  // Reject B — should disappear from every bucket.
  ok(
    "officer rejects B",
    (await reviewSubmission(jarOfficer, idB, "REJECTED")).status === 200,
  );
  {
    const tally = await threadTotals(threadId);
    const d = (id: string) => delta(pick(tally, id), baseline(dpsBase, id));
    ok(
      "REJECTED B removed from tally (scythe)",
      tallyEq(d(scythe.id), { req: 2, app: 2, reg: 1, rem: 1 }),
      d(scythe.id),
    );
    ok(
      "REJECTED B removed from tally (jacket)",
      tallyEq(d(jacket.id), { req: 1, app: 1, reg: 1, rem: 0 }),
    );
    ok(
      "boots unchanged after B rejection",
      tallyEq(d(boots.id), { req: 1, app: 1, reg: 0, rem: 1 }),
    );
  }

  // -------------------- Scenario: spec's 15/14/10/4 example --------------------
  //
  //   15 requested = 1 PENDING + 4 APPROVED + 10 REGEARED
  //   → Requested 15, Approved 14, Regeared 10, Remaining 4
  //
  console.log("scenario: spec 15/14/10/4");

  // Use a fresh category+date so this thread is isolated from the previous one.
  // Yesterday's healer thread will be a nice isolated bucket.
  const yesterday = formatDateOnly(
    new Date(Date.parse(today) - 24 * 60 * 60 * 1000),
  );
  // Baseline for the healer yesterday thread — real user data may live there.
  const healerYestBase = await baselineFor("healer", yesterday);
  // Make submissions in the healer category yesterday. Every submission goes
  // through PENDING and then straight to its target status via the officer
  // endpoint.
  const specIds: string[] = [];
  for (let i = 0; i < 15; i++) {
    const jar = [jarA, jarB, jarC][i % 3];
    const id = await createSubmission(jar, "healer", yesterday, [
      { itemId: scythe.id, quantity: 1 },
    ]);
    specIds.push(id);
  }
  // First 4 → APPROVED, next 10 → REGEARED, last 1 stays PENDING.
  for (let i = 0; i < 4; i++) {
    await reviewSubmission(jarOfficer, specIds[i], "APPROVED");
  }
  for (let i = 4; i < 14; i++) {
    await reviewSubmission(jarOfficer, specIds[i], "REGEARED");
  }
  // specIds[14] stays PENDING.

  const specThread = await prisma.regearSubmission.findUniqueOrThrow({
    where: { id: specIds[0] },
  });
  {
    const tally = await threadTotals(specThread.regearThreadId);
    const d = delta(pick(tally, scythe.id), baseline(healerYestBase, scythe.id));
    ok(
      "spec example: req 15, app 14, reg 10, rem 4",
      tallyEq(d, { req: 15, app: 14, reg: 10, rem: 4 }),
      d,
    );
  }

  // -------------------- Scenario 8: edited submissions --------------------
  console.log("scenario: edit changes tally");
  // Return C to PENDING so its owner can edit.
  await reviewSubmission(jarOfficer, idC, "PENDING");
  const patch = await patchSubmission(jarC, idC, {
    items: [
      { itemId: scythe.id, tier: 8, quantity: 3 },
      { itemId: boots.id, tier: 8, quantity: 2 },
    ],
  });
  ok("member edits own PENDING (200)", patch.status === 200, patch.status);
  await reviewSubmission(jarOfficer, idC, "APPROVED");

  {
    const tally = await threadTotals(threadId);
    const d = (id: string) => delta(pick(tally, id), baseline(dpsBase, id));
    ok(
      "edit reflected: scythe req=4 app=4 reg=1 rem=3",
      tallyEq(d(scythe.id), { req: 4, app: 4, reg: 1, rem: 3 }),
      d(scythe.id),
    );
    ok(
      "edit reflected: boots req=2 app=2 reg=0 rem=2",
      tallyEq(d(boots.id), { req: 2, app: 2, reg: 0, rem: 2 }),
    );
    ok(
      "edit reflected: jacket unchanged req=1 app=1 reg=1 rem=0",
      tallyEq(d(jacket.id), { req: 1, app: 1, reg: 1, rem: 0 }),
    );
  }

  // -------------------- Scenario 9: deleted submissions --------------------
  console.log("scenario: delete removes from tally");
  //
  // 1. Owner deletes their own submission → should require it be PENDING.
  //
  //   idB is REJECTED (from earlier). PlayerB should not be able to delete it
  //   because it's no longer PENDING.
  //
  {
    const del = await deleteSubmission(jarB, idB);
    ok("member cannot delete non-PENDING submission (403)", del.status === 403, del.status);
  }
  //
  // 2. Officer can delete any submission at any time. Delete A (regeared).
  //
  {
    const del = await deleteSubmission(jarOfficer, idA);
    ok("officer deletes any submission (200)", del.status === 200, del.status);
    const tally = await threadTotals(threadId);
    const d = (id: string) => delta(pick(tally, id), baseline(dpsBase, id));
    ok(
      "after A deleted: scythe req=3 app=3 reg=0 rem=3",
      tallyEq(d(scythe.id), { req: 3, app: 3, reg: 0, rem: 3 }),
      d(scythe.id),
    );
    ok(
      "after A deleted: jacket gone from tally",
      tallyEq(d(jacket.id), { req: 0, app: 0, reg: 0, rem: 0 }),
    );
  }
  //
  // 3. Member deletes their own PENDING. Take specIds[14] (still PENDING).
  //
  {
    const owner = specIds[14];
    // specIds[14] was made round-robin across players — find whose it is.
    const sub = await prisma.regearSubmission.findUniqueOrThrow({
      where: { id: owner },
    });
    const jar =
      sub.submitterId === playerA.userId
        ? jarA
        : sub.submitterId === playerB.userId
          ? jarB
          : jarC;
    const del = await deleteSubmission(jar, owner);
    ok("member deletes own PENDING (200)", del.status === 200, del.status);
    const tally = await threadTotals(sub.regearThreadId);
    const d = delta(pick(tally, scythe.id), baseline(healerYestBase, scythe.id));
    // Was scythe 15/14/10/4 → now 14/14/10/4 (the last PENDING is gone).
    ok(
      "after PENDING deleted: req drops by 1, app/reg unchanged",
      tallyEq(d, { req: 14, app: 14, reg: 10, rem: 4 }),
      d,
    );
  }

  // -------------------- Reusability: category + global aggregations --------------------
  console.log("reusability: category & global rollups");
  {
    const dpsTotals = await categoryTotals("dps");
    // Just spot-check: the DPS category has data now (scythe > 0).
    ok(
      "categoryTotals('dps') returns scythe rows",
      pick(dpsTotals, scythe.id).requested >= 3,
      pick(dpsTotals, scythe.id),
    );
    const healerTotals = await categoryTotals("healer");
    ok(
      "categoryTotals('healer') returns scythe rows",
      pick(healerTotals, scythe.id).requested >= 14,
      pick(healerTotals, scythe.id),
    );
    // Category scoping actually scopes — healer totals ≠ dps totals.
    ok(
      "category filter is honoured (dps vs healer differ)",
      pick(dpsTotals, scythe.id).requested !== pick(healerTotals, scythe.id).requested,
    );
    const g = await globalTotals();
    ok(
      "globalTotals sums across categories",
      pick(g, scythe.id).requested >=
        pick(dpsTotals, scythe.id).requested +
          pick(healerTotals, scythe.id).requested,
      {
        global: pick(g, scythe.id),
        dps: pick(dpsTotals, scythe.id),
        healer: pick(healerTotals, scythe.id),
      },
    );

    // Date range scoping.
    const onlyToday = await globalTotals({
      from: new Date(today),
      to: new Date(today),
    });
    const onlyYesterday = await globalTotals({
      from: new Date(yesterday),
      to: new Date(yesterday),
    });
    ok(
      "date-range filter isolates today from yesterday",
      pick(onlyToday, scythe.id).requested +
        pick(onlyYesterday, scythe.id).requested <=
        pick(g, scythe.id).requested + 1, // ±1 for concurrent test data
    );
  }

  // -------------------- Submission counts --------------------
  console.log("submissionStatusCounts");
  {
    const c = await submissionStatusCounts({
      regearThread: { date: new Date(yesterday), category: { slug: "healer" } },
    });
    // From the spec scenario: 4 APPROVED + 10 REGEARED = 14 approved+regeared,
    // 1 PENDING was deleted → total 14 remaining rows.
    ok("healer yesterday: 14 total rows", c.total === 14, c);
    ok("healer yesterday: 10 regeared", c.regeared === 10, c);
    ok("healer yesterday: 4 approved", c.approved === 4, c);
    ok("healer yesterday: 0 pending", c.pending === 0, c);
  }

  // -------------------- Cleanup --------------------
  const smokePrefixes = ["playera_", "playerb_", "playerc_", "officer_"];
  await prisma.regearSubmission.deleteMany({
    where: {
      submitter: {
        OR: smokePrefixes.map((p) => ({ normalizedIgn: { startsWith: p } })),
      },
    },
  });
  await prisma.user.deleteMany({
    where: {
      OR: smokePrefixes.map((p) => ({ normalizedIgn: { startsWith: p } })),
    },
  });
  await prisma.$disconnect();

  if (failures > 0) {
    console.log(`\n${failures} failure(s).`);
    process.exit(1);
  }
  console.log("\nAll aggregation smoke assertions passed.");
}

main().catch(async (err) => {
  console.error(err);
  await prisma.$disconnect().catch(() => {});
  process.exit(1);
});

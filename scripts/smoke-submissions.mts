/**
 * End-to-end regear submission smoke test.
 *
 *   npm run dev                # in one terminal
 *   npm run test:submissions   # in another
 *
 * Verifies:
 *   - Item search API works and normalises the query.
 *   - Members can create a submission (multipart with screenshot).
 *   - Members can edit their own PENDING submission.
 *   - Empty item lists are rejected.
 *   - Unknown item ids are rejected.
 *   - Once status ≠ PENDING, members can no longer edit.
 *   - Officers can edit any submission regardless of status.
 *   - Screenshot serving requires authentication.
 */

import { PrismaClient, UserRole } from "@prisma/client";
import { formatDateOnly, todayInTimezone } from "../src/lib/date";
import { ensureItemsSeeded, normalizeItemName } from "../src/lib/items";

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
  email: string;
  albionName: string;
  userId: string;
}> {
  const suffix = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const info = {
    name: `${prefix} User`,
    albionName: `${prefix}_${suffix}`,
    email: `${prefix.toLowerCase()}_${suffix}@smoke.local`,
    password: "regear22regear22",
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
  return { jar, email: info.email, albionName: info.albionName, userId: body.user.id };
}

async function login(email: string, password: string): Promise<Jar> {
  const res = await fetch(BASE_URL + "/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const setCookie = res.headers.get("set-cookie");
  return { cookie: setCookie ? setCookie.split(";")[0] : null };
}

function withCookies(jar: Jar, headers: Record<string, string> = {}) {
  const h = new Headers(headers);
  if (jar.cookie) h.set("cookie", jar.cookie);
  return h;
}

// Minimal valid PNG (1×1 transparent) — 67 bytes.
const TINY_PNG_B64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";
function tinyPngBlob(): Blob {
  const bytes = Uint8Array.from(atob(TINY_PNG_B64), (c) => c.charCodeAt(0));
  return new Blob([bytes], { type: "image/png" });
}

// A tiny fake video blob — we don't run duration checks server-side, so the
// bytes don't need to be a decodable stream to exercise the upload path.
function tinyVideoBlob(mime = "video/mp4", bytes = 1024): Blob {
  return new Blob([new Uint8Array(bytes)], { type: mime });
}

async function createSubmission(
  jar: Jar,
  args: {
    categorySlug: string;
    date: string;
    items: { itemId: string; tier?: number; quantity: number }[];
    notes?: string;
    withScreenshot?: boolean;
    video?: Blob | null;
    videoFilename?: string;
  },
): Promise<Response> {
  const form = new FormData();
  form.append(
    "metadata",
    JSON.stringify({
      categorySlug: args.categorySlug,
      date: args.date,
      items: args.items.map((i) => ({ tier: 8, ...i })),
      notes: args.notes ?? null,
    }),
  );
  if (args.withScreenshot !== false) {
    form.append("screenshot", tinyPngBlob(), "death.png");
  }
  if (args.video) form.append("video", args.video, args.videoFilename ?? "clip.mp4");
  return fetch(BASE_URL + "/api/regear/submissions", {
    method: "POST",
    headers: withCookies(jar),
    body: form,
  });
}

async function patchMultipart(
  jar: Jar,
  id: string,
  meta: Record<string, unknown>,
  opts: { screenshot?: Blob; video?: Blob; clearVideo?: boolean } = {},
): Promise<Response> {
  const form = new FormData();
  form.append("metadata", JSON.stringify(meta));
  if (opts.screenshot) form.append("screenshot", opts.screenshot, "new.png");
  if (opts.video) form.append("video", opts.video, "new.mp4");
  if (opts.clearVideo) form.append("clearVideo", "true");
  return fetch(BASE_URL + "/api/regear/submissions/" + id, {
    method: "PATCH",
    headers: withCookies(jar),
    body: form,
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

async function main() {
  await ensureServer();

  console.log("prepare");
  await ensureItemsSeeded();

  // Grab a couple of real item ids for use in submissions.
  const infernalScythe = await prisma.item.findUnique({
    where: { normalizedName: normalizeItemName("Infernal Scythe") },
  });
  const royalJacket = await prisma.item.findUnique({
    where: { normalizedName: normalizeItemName("Royal Jacket") },
  });
  const soldierBoots = await prisma.item.findUnique({
    where: { normalizedName: normalizeItemName("Soldier Boots") },
  });
  const eldersCape = await prisma.item.findUnique({
    where: { normalizedName: normalizeItemName("Elder's Cape") },
  });
  if (!infernalScythe || !royalJacket || !soldierBoots || !eldersCape) {
    throw new Error("Expected seed items missing — run `npm run db:seed` first.");
  }

  const today = formatDateOnly(todayInTimezone(TZ));

  // -------------------------- Register users --------------------------
  console.log("users");
  const member = await registerUser("Member");
  ok("member registered", !!member.userId);

  const officer = await registerUser("Officer");
  ok("officer registered", !!officer.userId);
  // The first-ever user in a fresh DB gets ADMIN via the bootstrap logic; if
  // we're on an already-populated DB, this is a no-op. Either way, force the
  // intended roles.
  await prisma.user.update({
    where: { id: member.userId },
    data: { role: UserRole.MEMBER },
  });
  await prisma.user.update({
    where: { id: officer.userId },
    data: { role: UserRole.OFFICER },
  });
  // Re-login so their session tokens carry the correct role claim.
  const memberJar = await login(member.email, "regear22regear22");
  const officerJar = await login(officer.email, "regear22regear22");
  ok("member re-login sets cookie", !!memberJar.cookie);
  ok("officer re-login sets cookie", !!officerJar.cookie);

  // ---------------------------- Item search ---------------------------
  console.log("item search");
  {
    const res = await fetch(BASE_URL + "/api/items/search?q=scy", {
      headers: withCookies(memberJar),
    });
    ok("search authenticated OK", res.status === 200);
    const data = (await res.json()) as { items: { name: string }[] };
    ok(
      'search "scy" surfaces Infernal Scythe',
      data.items.some((i) => i.name === "Infernal Scythe"),
      data.items.map((i) => i.name),
    );
  }
  {
    const res = await fetch(BASE_URL + "/api/items/search?q=ROYAL", {
      headers: withCookies(memberJar),
    });
    const data = (await res.json()) as { items: { name: string }[] };
    ok(
      "search is case-insensitive",
      data.items.some((i) => i.name === "Royal Jacket"),
    );
  }
  {
    const res = await fetch(BASE_URL + "/api/items/search?q=scy", {
      // No cookie — must be rejected.
    });
    ok("search requires auth (401 without cookie)", res.status === 401, {
      status: res.status,
    });
  }

  // ---------------------------- Create --------------------------------
  console.log("create submission");
  let subId: string;
  {
    const res = await createSubmission(memberJar, {
      categorySlug: "dps",
      date: today,
      items: [
        { itemId: infernalScythe.id, quantity: 1 },
        { itemId: royalJacket.id, quantity: 1 },
        { itemId: soldierBoots.id, quantity: 1 },
        { itemId: eldersCape.id, quantity: 1 },
      ],
      notes: "Died in the middle of a pull.",
    });
    ok("submission created", res.status === 201, res.status);
    const data = (await res.json()) as {
      submission: { id: string; status: string; screenshotUrl: string; items: unknown[] };
    };
    subId = data.submission.id;
    ok("returned status is PENDING", data.submission.status === "PENDING");
    ok("returned 4 items", data.submission.items.length === 4);
    ok(
      "screenshotUrl points at auth-gated route",
      data.submission.screenshotUrl.startsWith("/api/uploads/screenshots/"),
    );
  }

  // Screenshot serving requires auth AND enforces per-submission ACLs.
  let firstScreenshotKey = "";
  {
    const submission = await prisma.regearSubmission.findUniqueOrThrow({
      where: { id: subId },
    });
    firstScreenshotKey = submission.screenshotUrl;
    const url = BASE_URL + submission.screenshotUrl;
    const anon = await fetch(url);
    ok("screenshot 401 without cookie", anon.status === 401, anon.status);
    const authed = await fetch(url, { headers: withCookies(memberJar) });
    ok("screenshot 200 with cookie (own submission)", authed.status === 200, authed.status);
    ok(
      "screenshot content-type is image/*",
      (authed.headers.get("content-type") ?? "").startsWith("image/"),
    );
    ok(
      "screenshot cache is private",
      (authed.headers.get("cache-control") ?? "").includes("private"),
    );
    const officer = await fetch(url, { headers: withCookies(officerJar) });
    ok("officer can view any screenshot (200)", officer.status === 200, officer.status);
  }

  // ---------------------------- Bad inputs ----------------------------
  console.log("validation");
  {
    const res = await createSubmission(memberJar, {
      categorySlug: "dps",
      date: today,
      items: [], // empty
    });
    ok("empty submission rejected (400)", res.status === 400, res.status);
  }
  {
    const res = await createSubmission(memberJar, {
      categorySlug: "dps",
      date: today,
      items: [{ itemId: "does-not-exist", quantity: 1 }],
    });
    ok("unknown item id rejected (400)", res.status === 400, res.status);
  }
  {
    const res = await createSubmission(memberJar, {
      categorySlug: "dps",
      date: today,
      items: [{ itemId: infernalScythe.id, quantity: 1 }],
      withScreenshot: false,
    });
    ok("missing screenshot rejected (400)", res.status === 400, res.status);
  }
  {
    const res = await createSubmission(memberJar, {
      categorySlug: "wizard",
      date: today,
      items: [{ itemId: infernalScythe.id, quantity: 1 }],
    });
    ok("unknown category rejected (400)", res.status === 400, res.status);
  }
  {
    const res = await createSubmission(memberJar, {
      categorySlug: "dps",
      date: "9999-01-01",
      items: [{ itemId: infernalScythe.id, quantity: 1 }],
    });
    ok("future-dated submission rejected (400)", res.status === 400, res.status);
  }

  // ---------------------------- Edit --------------------------------
  console.log("edit as owner while PENDING");
  {
    const res = await patchSubmission(memberJar, subId, {
      items: [
        { itemId: infernalScythe.id, tier: 8, quantity: 2 },
        { itemId: royalJacket.id, tier: 8, quantity: 1 },
      ],
      notes: "Actually died twice — updated.",
    });
    ok("member edits own PENDING submission (200)", res.status === 200, res.status);
    const data = (await res.json()) as { submission: { items: { quantity: number }[]; notes: string } };
    ok("edit replaces items", data.submission.items.length === 2);
    ok(
      "edit updates notes",
      data.submission.notes === "Actually died twice — updated.",
    );
  }

  // Another member cannot edit someone else's submission.
  console.log("edit as stranger");
  const stranger = await registerUser("Stranger");
  await prisma.user.update({
    where: { id: stranger.userId },
    data: { role: UserRole.MEMBER },
  });
  const strangerJar = await login(stranger.email, "regear22regear22");
  {
    const res = await patchSubmission(strangerJar, subId, {
      notes: "haxx0red",
    });
    ok("stranger cannot edit (403)", res.status === 403, res.status);
  }

  // ---------------------------- Status lock -------------------------
  console.log("edit after status change");
  await prisma.regearSubmission.update({
    where: { id: subId },
    data: {
      status: "APPROVED",
      reviewedById: officer.userId,
      reviewedAt: new Date(),
    },
  });
  {
    const res = await patchSubmission(memberJar, subId, {
      notes: "sneaky post-approval edit",
    });
    ok(
      "member cannot edit after status change (403)",
      res.status === 403,
      res.status,
    );
  }

  // Officer still can.
  {
    const res = await patchSubmission(officerJar, subId, {
      notes: "officer correction",
    });
    ok("officer edits any submission (200)", res.status === 200, res.status);
  }

  // Return the submission to PENDING and verify member is unblocked again.
  await prisma.regearSubmission.update({
    where: { id: subId },
    data: { status: "PENDING", reviewedById: null, reviewedAt: null },
  });
  {
    const res = await patchSubmission(memberJar, subId, {
      notes: "pending again",
    });
    ok(
      "member can edit again once status returns to PENDING (200)",
      res.status === 200,
      res.status,
    );
  }

  // ---------------------------- Thread listing ----------------------
  console.log("thread listing");
  {
    const submission = await prisma.regearSubmission.findUniqueOrThrow({
      where: { id: subId },
    });
    const res = await fetch(
      BASE_URL + `/api/regear/submissions?threadId=${submission.regearThreadId}`,
      { headers: withCookies(memberJar) },
    );
    ok("thread listing 200", res.status === 200);
    const data = (await res.json()) as { submissions: { id: string }[] };
    ok(
      "thread listing includes our submission",
      data.submissions.some((s) => s.id === subId),
    );
  }

  // Thread page renders the submission.
  {
    const res = await fetch(BASE_URL + `/regear/dps/${today}`, {
      headers: withCookies(memberJar),
    });
    const body = await res.text();
    ok("thread page renders 200", res.status === 200);
    ok(
      "thread page shows the submitter's albion name",
      body.includes(member.albionName),
    );
    ok(
      "thread page shows Infernal Scythe on the submission",
      body.includes("Infernal Scythe"),
    );
    ok(
      "thread page shows the Submit Regear button",
      body.includes("Submit Regear"),
    );
  }

  // -------------------- Video upload flow --------------------
  console.log("video upload");
  let videoSubId = "";
  {
    const res = await createSubmission(memberJar, {
      categorySlug: "tank",
      date: today,
      items: [{ itemId: royalJacket.id, quantity: 1 }],
      video: tinyVideoBlob("video/mp4"),
    });
    ok("submission with video created (201)", res.status === 201, res.status);
    const data = (await res.json()) as {
      submission: { id: string; screenshotUrl: string; ocBreakVideoUrl: string | null };
    };
    videoSubId = data.submission.id;
    ok(
      "ocBreakVideoUrl routed through /api/uploads/videos/",
      (data.submission.ocBreakVideoUrl ?? "").startsWith("/api/uploads/videos/"),
      data.submission.ocBreakVideoUrl,
    );
  }
  {
    const submission = await prisma.regearSubmission.findUniqueOrThrow({
      where: { id: videoSubId },
    });
    const anon = await fetch(BASE_URL + submission.ocBreakVideoUrl!);
    ok("video 401 without cookie", anon.status === 401, anon.status);
    const authed = await fetch(BASE_URL + submission.ocBreakVideoUrl!, {
      headers: withCookies(memberJar),
    });
    ok("video 200 with cookie", authed.status === 200, authed.status);
    ok(
      "video content-type is video/*",
      (authed.headers.get("content-type") ?? "").startsWith("video/"),
    );
  }
  {
    // Bogus filename → 404, never 200.
    const bogus = await fetch(BASE_URL + "/api/uploads/screenshots/deadbeefdeadbeefdeadbeefdeadbeef.png", {
      headers: withCookies(memberJar),
    });
    ok(
      "unknown media file → 404",
      bogus.status === 404,
      bogus.status,
    );
  }
  {
    // Non-owner member cannot view a screenshot they don't own.
    const submission = await prisma.regearSubmission.findUniqueOrThrow({
      where: { id: videoSubId },
    });
    const forbidden = await fetch(BASE_URL + submission.screenshotUrl, {
      headers: withCookies(strangerJar),
    });
    ok(
      "stranger cannot view another member's screenshot (403)",
      forbidden.status === 403,
      forbidden.status,
    );
  }
  {
    // Bad MIME rejected.
    const res = await createSubmission(memberJar, {
      categorySlug: "tank",
      date: today,
      items: [{ itemId: royalJacket.id, quantity: 1 }],
      video: tinyVideoBlob("application/octet-stream"),
    });
    ok("bad video MIME rejected (400)", res.status === 400, res.status);
  }
  {
    // Oversized video rejected.
    const oversized = tinyVideoBlob("video/mp4", 26 * 1024 * 1024);
    const res = await createSubmission(memberJar, {
      categorySlug: "tank",
      date: today,
      items: [{ itemId: royalJacket.id, quantity: 1 }],
      video: oversized,
    });
    ok("oversized video rejected (400)", res.status === 400, res.status);
  }

  // -------------------- Replace + delete --------------------
  console.log("replace + delete media");
  let replacedSubmission;
  {
    const before = await prisma.regearSubmission.findUniqueOrThrow({
      where: { id: videoSubId },
    });
    const res = await patchMultipart(
      memberJar,
      videoSubId,
      { notes: "replaced media" },
      { screenshot: tinyPngBlob(), video: tinyVideoBlob("video/webm") },
    );
    ok("member can replace screenshot + video (200)", res.status === 200, res.status);
    replacedSubmission = await prisma.regearSubmission.findUniqueOrThrow({
      where: { id: videoSubId },
    });
    ok(
      "screenshotUrl changed",
      replacedSubmission.screenshotUrl !== before.screenshotUrl,
    );
    ok(
      "ocBreakVideoUrl changed",
      replacedSubmission.ocBreakVideoUrl !== before.ocBreakVideoUrl,
    );
    // Old files should be evicted.
    const oldShot = await fetch(BASE_URL + before.screenshotUrl, {
      headers: withCookies(memberJar),
    });
    ok(
      "old screenshot 404 after replace",
      oldShot.status === 404,
      oldShot.status,
    );
    const oldVid = await fetch(BASE_URL + before.ocBreakVideoUrl!, {
      headers: withCookies(memberJar),
    });
    ok("old video 404 after replace", oldVid.status === 404, oldVid.status);
  }
  {
    // Clear video without replacing.
    const res = await patchMultipart(
      memberJar,
      videoSubId,
      { notes: "video cleared" },
      { clearVideo: true },
    );
    ok("member can clear video (200)", res.status === 200, res.status);
    const after = await prisma.regearSubmission.findUniqueOrThrow({
      where: { id: videoSubId },
    });
    ok("ocBreakVideoUrl is null after clear", after.ocBreakVideoUrl === null);
    const oldVid = await fetch(BASE_URL + replacedSubmission!.ocBreakVideoUrl!, {
      headers: withCookies(memberJar),
    });
    ok(
      "cleared video 404 after clear",
      oldVid.status === 404,
      oldVid.status,
    );
  }

  // Original submission's screenshot file (from earlier tests) should still
  // be reachable — we haven't touched it.
  {
    const sub = await prisma.regearSubmission.findUniqueOrThrow({
      where: { id: subId },
    });
    const authed = await fetch(BASE_URL + sub.screenshotUrl, {
      headers: withCookies(memberJar),
    });
    ok(
      "unrelated screenshot still 200 (no cross-eviction)",
      authed.status === 200,
      { status: authed.status, key: firstScreenshotKey },
    );
  }

  // -------------------- Cleanup --------------------
  await prisma.regearSubmission.deleteMany({
    where: {
      submitter: { email: { contains: "@smoke.local" } },
    },
  });
  await prisma.user.deleteMany({
    where: { email: { contains: "@smoke.local" } },
  });
  await prisma.$disconnect();

  if (failures > 0) {
    console.log(`\n${failures} failure(s).`);
    process.exit(1);
  }
  console.log("\nAll submission smoke assertions passed.");
}

main().catch(async (err) => {
  console.error(err);
  await prisma.$disconnect().catch(() => {});
  process.exit(1);
});

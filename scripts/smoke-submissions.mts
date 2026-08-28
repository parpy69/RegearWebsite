/**
 * End-to-end regear submission smoke test.
 *
 *   npm run dev                # in one terminal
 *   npm run test:submissions   # in another
 *
 * Verifies:
 *   - Item search API works and normalises the query.
 *   - Members can create a submission (multipart with 1..N screenshots).
 *   - Members can add / remove screenshots on their own PENDING submission.
 *   - Over-cap screenshot counts are rejected server-side.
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
  // Every signup is PENDING by default — flip to ACTIVE so the submission
  // tests can actually exercise the regear API.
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

// Minimal valid PNG (1×1 transparent) — 67 bytes.
const TINY_PNG_B64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";
function tinyPngBlob(): Blob {
  const bytes = Uint8Array.from(atob(TINY_PNG_B64), (c) => c.charCodeAt(0));
  return new Blob([bytes], { type: "image/png" });
}

function tinyVideoBlob(mime = "video/mp4", bytes = 1024): Blob {
  return new Blob([new Uint8Array(bytes)], { type: mime });
}

type SubmissionResponse = {
  id: string;
  status: string;
  items: unknown[];
  screenshots: { id: string; url: string }[];
  ocBreakVideoUrl: string | null;
};

async function createSubmission(
  jar: Jar,
  args: {
    categorySlug: string;
    date: string;
    items: { itemId: string; tier?: number; quantity: number }[];
    notes?: string;
    /** Number of screenshots to attach. Defaults to 1. Set to 0 to omit. */
    screenshotCount?: number;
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
  const count = args.screenshotCount ?? 1;
  for (let i = 0; i < count; i++) {
    form.append("screenshot", tinyPngBlob(), `death-${i + 1}.png`);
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
  opts: {
    newScreenshots?: number;
    video?: Blob;
    clearVideo?: boolean;
  } = {},
): Promise<Response> {
  const form = new FormData();
  form.append("metadata", JSON.stringify(meta));
  const count = opts.newScreenshots ?? 0;
  for (let i = 0; i < count; i++) {
    form.append("screenshot", tinyPngBlob(), `new-${i + 1}.png`);
  }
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

async function fetchSubmission(id: string): Promise<{
  id: string;
  ocBreakVideoUrl: string | null;
  screenshots: { id: string; url: string }[];
  regearThreadId: string;
}> {
  return prisma.regearSubmission.findUniqueOrThrow({
    where: { id },
    include: { screenshots: { orderBy: { sortOrder: "asc" } } },
  });
}

async function main() {
  await ensureServer();
  await fetch(BASE_URL + "/api/dev-only/reset-rate-limit", { method: "POST" });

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
  await prisma.user.update({
    where: { id: member.userId },
    data: { role: UserRole.MEMBER },
  });
  await prisma.user.update({
    where: { id: officer.userId },
    data: { role: UserRole.OFFICER },
  });
  const memberJar = await login(member.albionName, "regear22regear22");
  const officerJar = await login(officer.albionName, "regear22regear22");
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
    const res = await fetch(BASE_URL + "/api/items/search?q=scy");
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
    const data = (await res.json()) as { submission: SubmissionResponse };
    subId = data.submission.id;
    ok("returned status is PENDING", data.submission.status === "PENDING");
    ok("returned 4 items", data.submission.items.length === 4);
    ok(
      "returned 1 screenshot in gallery",
      data.submission.screenshots.length === 1,
      data.submission.screenshots.length,
    );
    ok(
      "screenshot url points at auth-gated route",
      (data.submission.screenshots[0]?.url ?? "").startsWith(
        "/api/uploads/screenshots/",
      ),
    );
  }

  // Screenshot serving requires auth AND enforces per-submission ACLs.
  {
    const submission = await fetchSubmission(subId);
    const firstUrl = submission.screenshots[0]!.url;
    const url = BASE_URL + firstUrl;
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

  // ------------------ Multi-screenshot at create --------------------
  console.log("multi-screenshot submission");
  let multiShotId = "";
  {
    const res = await createSubmission(memberJar, {
      categorySlug: "dps",
      date: today,
      items: [{ itemId: infernalScythe.id, quantity: 3 }],
      notes: "Died three times in one CTA.",
      screenshotCount: 3,
    });
    ok("3-shot submission created (201)", res.status === 201, res.status);
    const data = (await res.json()) as { submission: SubmissionResponse };
    multiShotId = data.submission.id;
    ok("all 3 screenshots persisted", data.submission.screenshots.length === 3);
    ok(
      "screenshots have distinct URLs",
      new Set(data.submission.screenshots.map((s) => s.url)).size === 3,
    );
  }

  // Over-cap rejected server-side.
  {
    const res = await createSubmission(memberJar, {
      categorySlug: "dps",
      date: today,
      items: [{ itemId: infernalScythe.id, quantity: 1 }],
      screenshotCount: 7, // MAX_SCREENSHOTS_PER_SUBMISSION = 6
    });
    ok("over-cap screenshots rejected (400)", res.status === 400, res.status);
  }

  // ---------------------------- Bad inputs ----------------------------
  console.log("validation");
  {
    const res = await createSubmission(memberJar, {
      categorySlug: "dps",
      date: today,
      items: [],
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
      screenshotCount: 0,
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
  const strangerJar = await login(stranger.albionName, "regear22regear22");
  {
    const res = await patchSubmission(strangerJar, subId, {
      notes: "haxx0red",
    });
    ok("stranger cannot edit (403)", res.status === 403, res.status);
  }

  // -------------------- Edit screenshot set --------------------
  console.log("edit screenshot set");
  {
    // Start from a fresh 3-shot submission.
    const before = await fetchSubmission(multiShotId);
    const [keepA, dropB, keepC] = before.screenshots;
    // Drop the middle shot; add one new one → 3 → 3 shots (2 kept + 1 new).
    const res = await patchMultipart(
      memberJar,
      multiShotId,
      { keepScreenshotIds: [keepA.id, keepC.id], notes: "removed the blurry one" },
      { newScreenshots: 1 },
    );
    ok("member can rewrite screenshot set (200)", res.status === 200, res.status);
    const after = await fetchSubmission(multiShotId);
    ok("post-edit screenshot count is 3", after.screenshots.length === 3, after.screenshots.length);
    ok(
      "dropped screenshot is gone",
      !after.screenshots.some((s) => s.id === dropB.id),
    );
    ok(
      "kept screenshots still present",
      after.screenshots.some((s) => s.id === keepA.id) &&
        after.screenshots.some((s) => s.id === keepC.id),
    );
    // The dropped file is evicted from disk.
    const oldShot = await fetch(BASE_URL + dropB.url, {
      headers: withCookies(memberJar),
    });
    ok(
      "dropped screenshot 404 after edit",
      oldShot.status === 404,
      oldShot.status,
    );
  }

  // Refuse an edit that would leave zero screenshots.
  {
    const before = await fetchSubmission(multiShotId);
    const res = await patchMultipart(
      memberJar,
      multiShotId,
      {
        keepScreenshotIds: [] as string[],
        notes: "trying to nuke all screenshots",
      },
      {},
    );
    ok(
      "removing every screenshot rejected (400)",
      res.status === 400,
      res.status,
    );
    const after = await fetchSubmission(multiShotId);
    ok(
      "screenshot set unchanged after rejected edit",
      after.screenshots.length === before.screenshots.length,
    );
  }

  // Refuse an edit that would exceed the cap.
  {
    const res = await patchMultipart(
      memberJar,
      multiShotId,
      { notes: "too many additions" },
      { newScreenshots: 5 }, // 3 existing + 5 new = 8 > 6
    );
    ok(
      "over-cap edit rejected (400)",
      res.status === 400,
      res.status,
    );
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

  {
    const res = await patchSubmission(officerJar, subId, {
      notes: "officer correction",
    });
    ok("officer edits any submission (200)", res.status === 200, res.status);
  }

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
    const submission = await fetchSubmission(subId);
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
    const data = (await res.json()) as { submission: SubmissionResponse };
    videoSubId = data.submission.id;
    ok(
      "ocBreakVideoUrl routed through /api/uploads/videos/",
      (data.submission.ocBreakVideoUrl ?? "").startsWith("/api/uploads/videos/"),
      data.submission.ocBreakVideoUrl,
    );
  }
  {
    const submission = await fetchSubmission(videoSubId);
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
    const bogus = await fetch(
      BASE_URL + "/api/uploads/screenshots/deadbeefdeadbeefdeadbeefdeadbeef.png",
      { headers: withCookies(memberJar) },
    );
    ok(
      "unknown media file → 404",
      bogus.status === 404,
      bogus.status,
    );
  }
  {
    const submission = await fetchSubmission(videoSubId);
    const shotUrl = submission.screenshots[0]!.url;
    const forbidden = await fetch(BASE_URL + shotUrl, {
      headers: withCookies(strangerJar),
    });
    ok(
      "stranger cannot view another member's screenshot (403)",
      forbidden.status === 403,
      forbidden.status,
    );
  }
  {
    const res = await createSubmission(memberJar, {
      categorySlug: "tank",
      date: today,
      items: [{ itemId: royalJacket.id, quantity: 1 }],
      video: tinyVideoBlob("application/octet-stream"),
    });
    ok("bad video MIME rejected (400)", res.status === 400, res.status);
  }
  {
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
  {
    const before = await fetchSubmission(videoSubId);
    const originalShotUrl = before.screenshots[0]!.url;
    const originalShotId = before.screenshots[0]!.id;
    // Replace screenshot: drop the old one, add a new one. Also swap video.
    const res = await patchMultipart(
      memberJar,
      videoSubId,
      { keepScreenshotIds: [] as string[], notes: "replaced media" },
      { newScreenshots: 1, video: tinyVideoBlob("video/webm") },
    );
    ok("member can replace screenshot + video (200)", res.status === 200, res.status);
    const after = await fetchSubmission(videoSubId);
    ok("screenshot count still 1 after replace", after.screenshots.length === 1);
    ok(
      "screenshot id changed",
      after.screenshots[0]!.id !== originalShotId,
    );
    ok(
      "ocBreakVideoUrl changed",
      after.ocBreakVideoUrl !== before.ocBreakVideoUrl,
    );
    const oldShot = await fetch(BASE_URL + originalShotUrl, {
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
    const beforeClear = await fetchSubmission(videoSubId);
    const res = await patchMultipart(
      memberJar,
      videoSubId,
      { notes: "video cleared" },
      { clearVideo: true },
    );
    ok("member can clear video (200)", res.status === 200, res.status);
    const after = await fetchSubmission(videoSubId);
    ok("ocBreakVideoUrl is null after clear", after.ocBreakVideoUrl === null);
    const oldVid = await fetch(BASE_URL + beforeClear.ocBreakVideoUrl!, {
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
    const sub = await fetchSubmission(subId);
    const shotUrl = sub.screenshots[0]!.url;
    const authed = await fetch(BASE_URL + shotUrl, {
      headers: withCookies(memberJar),
    });
    ok(
      "unrelated screenshot still 200 (no cross-eviction)",
      authed.status === 200,
      { status: authed.status },
    );
  }

  // -------------------- Cleanup --------------------
  // Every user in this test starts with prefix Member_, Officer_, Stranger_.
  const smokePrefixes = ["member_", "officer_", "stranger_"];
  await prisma.regearSubmission.deleteMany({
    where: {
      submitter: {
        OR: smokePrefixes.map((p) => ({
          normalizedIgn: { startsWith: p },
        })),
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
  console.log("\nAll submission smoke assertions passed.");
}

main().catch(async (err) => {
  console.error(err);
  await prisma.$disconnect().catch(() => {});
  process.exit(1);
});

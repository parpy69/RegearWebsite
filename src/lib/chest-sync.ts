import { prisma } from "@/lib/prisma";
import { normalizeIgn } from "@/lib/ign";
import {
  canonicalChestCode,
  extractChestAssignments,
  parseCsv,
} from "@/lib/chest-sheet";

/**
 * Sheet → website chest sync. The "CHEST ALLOCATION" Google Sheet is the
 * source of truth for every chest code it lists.
 *
 * Rules:
 *   - Players are matched by IGN (case-insensitive). Unknown IGNs are counted.
 *   - Chest codes the sheet doesn't list (BATTLEMOUNT, EMPRESS, …) are never touched.
 *   - A player who already holds one of their sheet chests keeps it.
 *   - A player holding a sheet chest that the sheet now gives to someone else
 *     (or leaves empty) has it cleared.
 *   - Bad fetch / suspiciously small sheet → nothing changes.
 *   - Automatic runs only start after an officer has applied once by hand, and
 *     stop if a single run would change more than MAX_AUTO_CHANGES chests.
 */

const DEFAULT_SHEET_ID = "1Y9wj5guh9rEDxJxUpPvkfrG-r6Ne3ycsj70lZdfusRc";
const DEFAULT_GID = "1243053032"; // "CHEST ALLOCATION" tab
const MIN_SHEET_CHESTS = 100;
const MIN_SHEET_FILLED = 50;
export const MAX_AUTO_CHANGES = 25;
const STATE_ID = "main";
export const CHEST_SYNC_ACTOR = "Chest sheet sync";

export type ChestSyncStatus =
  | "OK"
  | "API_ERROR"
  | "BAD_SHEET"
  | "PENDING_CHANGES"
  | "WAITING_FIRST_APPLY";

export interface ChestChange {
  userId: string;
  name: string;
  from: string | null;
  to: string | null;
}

export interface ChestSyncResult {
  status: ChestSyncStatus;
  message: string;
  applied: boolean;
  changes: ChestChange[];
  sheetChests: number | null;
  sheetFilled: number | null;
  unmatched: number | null;
  multiple: string[];
}

function idParts() {
  const id = process.env.CHEST_SHEET_ID?.trim();
  const gid = process.env.CHEST_SHEET_GID?.trim();
  return {
    id: id && /^[A-Za-z0-9_-]{20,80}$/.test(id) ? id : DEFAULT_SHEET_ID,
    gid: gid && /^\d{1,12}$/.test(gid) ? gid : DEFAULT_GID,
  };
}

async function fetchSheetRows(): Promise<string[][]> {
  const { id, gid } = idParts();
  const url = `https://docs.google.com/spreadsheets/d/${id}/export?format=csv&gid=${gid}`;
  const res = await fetch(url, {
    cache: "no-store",
    signal: AbortSignal.timeout(25_000),
    headers: { Accept: "text/csv" },
  });
  if (!res.ok) throw new Error(`Google Sheets responded ${res.status}`);
  const type = res.headers.get("content-type") ?? "";
  const text = await res.text();
  if (type.includes("text/html") || /^\s*<(!doctype|html)/i.test(text)) {
    throw new Error("Sheet is not publicly readable (got a login page)");
  }
  return parseCsv(text);
}

async function readState() {
  try {
    return await prisma.chestSyncState.findUnique({ where: { id: STATE_ID } });
  } catch {
    return null;
  }
}

async function saveState(data: {
  status: ChestSyncStatus;
  message: string;
  sheetChests?: number | null;
  sheetFilled?: number | null;
  unmatched?: number | null;
  multiple?: string[];
  autoEnabled?: boolean;
}) {
  const prev = await readState();
  const prevDetails = (prev?.details ?? {}) as { autoEnabled?: boolean; multiple?: string[] };
  const details = {
    autoEnabled: data.autoEnabled ?? prevDetails.autoEnabled ?? false,
    multiple: data.multiple ?? prevDetails.multiple ?? [],
  };
  const base = {
    lastRunAt: new Date(),
    lastStatus: data.status,
    lastMessage: data.message.slice(0, 500),
    ...(data.sheetChests !== undefined ? { sheetChests: data.sheetChests } : {}),
    ...(data.sheetFilled !== undefined ? { sheetFilled: data.sheetFilled } : {}),
    ...(data.unmatched !== undefined ? { unmatched: data.unmatched } : {}),
    details,
  };
  await prisma.chestSyncState.upsert({
    where: { id: STATE_ID },
    create: { id: STATE_ID, ...base },
    update: base,
  });
}

/**
 * @param apply  false = preview only (nothing written)
 * @param auto   true for the scheduled run (gated + capped)
 */
export async function runChestSync(opts: {
  apply: boolean;
  auto?: boolean;
}): Promise<ChestSyncResult> {
  const empty = (
    status: ChestSyncStatus,
    message: string,
    extra: Partial<ChestSyncResult> = {},
  ): ChestSyncResult => ({
    status,
    message,
    applied: false,
    changes: [],
    sheetChests: null,
    sheetFilled: null,
    unmatched: null,
    multiple: [],
    ...extra,
  });

  const prev = await readState();
  const autoEnabled = ((prev?.details ?? {}) as { autoEnabled?: boolean }).autoEnabled === true;
  if (opts.auto && !autoEnabled) {
    return empty(
      "WAITING_FIRST_APPLY",
      "Waiting for an officer to run the first manual sync on the Users page.",
    );
  }

  let rows: string[][];
  try {
    rows = await fetchSheetRows();
  } catch (err) {
    const message = `Couldn't read the chest sheet — no changes made (${
      err instanceof Error ? err.message : "unknown error"
    })`;
    if (opts.apply) await saveState({ status: "API_ERROR", message });
    return empty("API_ERROR", message);
  }

  const assignments = extractChestAssignments(rows);
  const filled = assignments.filter((a) => a.ign);
  if (assignments.length < MIN_SHEET_CHESTS || filled.length < MIN_SHEET_FILLED) {
    const message = `Sheet looked wrong (${assignments.length} chests, ${filled.length} names) — no changes made`;
    if (opts.apply) await saveState({ status: "BAD_SHEET", message });
    return empty("BAD_SHEET", message, {
      sheetChests: assignments.length,
      sheetFilled: filled.length,
    });
  }

  const users = await prisma.user.findMany({
    select: { id: true, albionName: true, normalizedIgn: true, chestNumber: true },
  });
  const byIgn = new Map(users.map((u) => [normalizeIgn(u.normalizedIgn), u]));
  const sheetCodes = new Set(assignments.map((a) => a.code));

  // IGN -> chests it appears on
  const chestsByIgn = new Map<string, string[]>();
  for (const a of filled) {
    const k = normalizeIgn(a.ign);
    chestsByIgn.set(k, [...(chestsByIgn.get(k) ?? []), a.code]);
  }

  const desired = new Map<string, string>(); // userId -> code
  const multiple: string[] = [];
  let unmatched = 0;
  for (const [ign, codes] of chestsByIgn) {
    const user = byIgn.get(ign);
    if (!user) {
      unmatched++;
      continue;
    }
    if (codes.length > 1) multiple.push(`${user.albionName}: ${codes.join(", ")}`);
    const current = user.chestNumber ? canonicalChestCode(user.chestNumber) : null;
    desired.set(user.id, current && codes.includes(current) ? current : codes[0]);
  }

  const changes: ChestChange[] = [];
  for (const u of users) {
    const want = desired.get(u.id) ?? null;
    const cur = u.chestNumber;
    const curCanon = cur ? canonicalChestCode(cur) : null;
    if (want) {
      if (curCanon !== want) changes.push({ userId: u.id, name: u.albionName, from: cur, to: want });
    } else if (cur && curCanon && sheetCodes.has(curCanon)) {
      // Holds a chest the sheet now gives to someone else / leaves empty.
      changes.push({ userId: u.id, name: u.albionName, from: cur, to: null });
    }
  }

  const base = {
    changes,
    sheetChests: assignments.length,
    sheetFilled: filled.length,
    unmatched,
    multiple,
  };

  if (!opts.apply) {
    return {
      ...base,
      status: "OK",
      applied: false,
      message:
        changes.length === 0
          ? "Website already matches the sheet."
          : `${changes.length} chest change${changes.length === 1 ? "" : "s"} to apply.`,
    };
  }

  if (opts.auto && changes.length > MAX_AUTO_CHANGES) {
    const message = `${changes.length} chest changes found (auto limit ${MAX_AUTO_CHANGES}) — nothing applied, please review and sync manually`;
    await saveState({
      status: "PENDING_CHANGES",
      message,
      sheetChests: assignments.length,
      sheetFilled: filled.length,
      unmatched,
      multiple,
    });
    return { ...base, status: "PENDING_CHANGES", applied: false, message };
  }

  // Free every code that is changing first so nobody collides on the unique index.
  for (const c of changes) {
    await prisma.user.updateMany({
      where: { id: c.userId, chestNumber: c.from },
      data: { chestNumber: null },
    });
  }
  const failed: string[] = [];
  for (const c of changes) {
    if (c.to) {
      try {
        await prisma.user.update({ where: { id: c.userId }, data: { chestNumber: c.to } });
      } catch {
        failed.push(c.name);
        continue;
      }
    }
    try {
      await prisma.auditLog.create({
        data: {
          actorId: null,
          actorNameSnap: CHEST_SYNC_ACTOR,
          targetId: c.userId,
          targetNameSnap: c.name,
          action: "USER_CHEST_CHANGED",
          metadata: { from: c.from, to: c.to, auto: Boolean(opts.auto) },
        },
      });
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error("[chest-sync] audit write failed", err);
    }
  }

  const message =
    changes.length === 0
      ? "Website already matches the sheet."
      : `Applied ${changes.length - failed.length} chest change${
          changes.length - failed.length === 1 ? "" : "s"
        }${failed.length ? `; ${failed.length} failed (${failed.slice(0, 5).join(", ")})` : ""}`;
  await saveState({
    status: "OK",
    message,
    sheetChests: assignments.length,
    sheetFilled: filled.length,
    unmatched,
    multiple,
    autoEnabled: opts.auto ? autoEnabled : true,
  });
  return { ...base, status: "OK", applied: true, message };
}

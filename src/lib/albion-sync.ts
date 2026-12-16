import { prisma } from "@/lib/prisma";
import { normalizeIgn } from "@/lib/ign";

/**
 * Hourly guild-roster check against the public Albion gameinfo API (Asia),
 * covering both One Class and Two Class.
 *
 * Marks ACTIVE site accounts as REMOVED once they have been missing from the
 * guild roster on 2 consecutive checks. Safety rails:
 *   - API error / bad payload / implausibly small roster → change nothing.
 *   - OFFICER / ADMIN / OWNER are never auto-removed (only flagged).
 *   - If one run would remove too many people → remove nobody, flag it.
 *   - Only ACTIVE accounts are ever touched; REMOVED is soft and reversible.
 */

const GAMEINFO_BASE = "https://gameinfo-sgp.albiononline.com/api/gameinfo";
/** "One Class" (Asia). NOT "One Class Only". */
const DEFAULT_GUILD_ID = "5J0STBroTPqUhRMln1aDPg";
/**
 * "Two Class" — the same community, a second guild because of the 300-member
 * cap. Members of either guild count as being in the guild.
 */
const TWO_CLASS_GUILD_ID = "tFCVfdAvQiG9Vw-PxSSq8g";
const STATE_ID = "main";
const REQUIRED_MISSES = 2;
const MIN_ROSTER = 20;
const MIN_FRACTION_OF_LAST_ROSTER = 0.6;
const MAX_REMOVALS_FLOOR = 5;
const MAX_REMOVALS_FRACTION = 0.1;
export const SYNC_ACTOR_NAME = "Albion roster sync";

export type SyncStatus = "OK" | "API_ERROR" | "BAD_ROSTER" | "ABORTED_TOO_MANY";

export interface SyncResult {
  status: SyncStatus;
  message: string;
  rosterSize: number | null;
  removed: string[];
  staffMissing: string[];
}

function guildIds(): string[] {
  const v = process.env.ALBION_GUILD_ID?.trim();
  const primary = v && /^[A-Za-z0-9_-]{10,40}$/.test(v) ? v : DEFAULT_GUILD_ID;
  return [primary, TWO_CLASS_GUILD_ID];
}

async function fetchRosterNames(id: string): Promise<Set<string>> {
  const res = await fetch(`${GAMEINFO_BASE}/guilds/${id}/members`, {
    cache: "no-store",
    signal: AbortSignal.timeout(25_000),
    headers: { Accept: "application/json" },
  });
  if (!res.ok) throw new Error(`Albion API responded ${res.status}`);
  const data: unknown = await res.json();
  if (!Array.isArray(data)) throw new Error("Albion API returned an unexpected payload");
  const names = new Set<string>();
  for (const m of data) {
    if (!m || typeof m !== "object") continue;
    const row = m as { Name?: unknown; GuildId?: unknown };
    if (typeof row.GuildId === "string" && row.GuildId !== id) {
      throw new Error("Roster contained members of a different guild");
    }
    if (typeof row.Name === "string" && row.Name.trim()) {
      names.add(normalizeIgn(row.Name));
    }
  }
  return names;
}

async function saveState(
  data: {
    status: SyncStatus;
    message: string;
    rosterSize?: number | null;
    missCounts?: Record<string, number>;
    staffMissing?: string[];
  },
) {
  const base = {
    lastRunAt: new Date(),
    lastStatus: data.status,
    lastMessage: data.message.slice(0, 500),
    ...(data.rosterSize !== undefined ? { rosterSize: data.rosterSize } : {}),
    ...(data.missCounts ? { missCounts: data.missCounts } : {}),
    ...(data.staffMissing ? { staffMissing: data.staffMissing } : {}),
  };
  await prisma.albionSyncState.upsert({
    where: { id: STATE_ID },
    create: { id: STATE_ID, ...base },
    update: base,
  });
}

export async function runAlbionRosterSync(): Promise<SyncResult> {
  const prev = await prisma.albionSyncState.findUnique({ where: { id: STATE_ID } });
  const prevCounts = (prev?.missCounts ?? {}) as Record<string, number>;

  let names: Set<string>;
  try {
    // Every guild must load. If one fails we stop: a missing guild would look
    // like all of its members left and get them removed by mistake.
    const rosters = await Promise.all(guildIds().map((id) => fetchRosterNames(id)));
    names = new Set(rosters.flatMap((r) => [...r]));
  } catch (err) {
    const message = `Albion API unavailable — no changes made (${
      err instanceof Error ? err.message : "unknown error"
    })`;
    await saveState({ status: "API_ERROR", message });
    return { status: "API_ERROR", message, rosterSize: null, removed: [], staffMissing: [] };
  }

  const lastSize = prev?.rosterSize ?? null;
  const tooSmall =
    names.size < MIN_ROSTER ||
    (lastSize != null && names.size < lastSize * MIN_FRACTION_OF_LAST_ROSTER);
  if (tooSmall) {
    const message = `Roster looked wrong (${names.size} members, last good ${lastSize ?? "n/a"}) — no changes made`;
    await saveState({ status: "BAD_ROSTER", message });
    return { status: "BAD_ROSTER", message, rosterSize: names.size, removed: [], staffMissing: [] };
  }

  const active = await prisma.user.findMany({
    where: { status: "ACTIVE" },
    select: { id: true, albionName: true, normalizedIgn: true, role: true },
  });

  const nextCounts: Record<string, number> = {};
  const due: typeof active = [];
  for (const u of active) {
    if (names.has(normalizeIgn(u.normalizedIgn))) continue;
    const n = (prevCounts[u.id] ?? 0) + 1;
    nextCounts[u.id] = n;
    if (n >= REQUIRED_MISSES) due.push(u);
  }

  const staffDue = due.filter((u) => u.role !== "MEMBER");
  const removable = due.filter((u) => u.role === "MEMBER");
  const staffMissing = staffDue.map((u) => u.albionName);

  const cap = Math.max(MAX_REMOVALS_FLOOR, Math.ceil(active.length * MAX_REMOVALS_FRACTION));
  if (removable.length > cap) {
    const message = `${removable.length} members would be removed (limit ${cap}) — nobody removed, please check manually`;
    await saveState({
      status: "ABORTED_TOO_MANY",
      message,
      rosterSize: names.size,
      missCounts: nextCounts,
      staffMissing,
    });
    return { status: "ABORTED_TOO_MANY", message, rosterSize: names.size, removed: [], staffMissing };
  }

  const removed: string[] = [];
  for (const u of removable) {
    // Guard on status so an admin change between read and write wins.
    const res = await prisma.user.updateMany({
      where: { id: u.id, status: "ACTIVE", role: "MEMBER" },
      data: { status: "REMOVED" },
    });
    if (res.count === 0) continue;
    removed.push(u.albionName);
    delete nextCounts[u.id];
    try {
      await prisma.auditLog.create({
        data: {
          actorId: null,
          actorNameSnap: SYNC_ACTOR_NAME,
          targetId: u.id,
          targetNameSnap: u.albionName,
          action: "USER_STATUS_CHANGED",
          metadata: {
            from: "ACTIVE",
            to: "REMOVED",
            auto: true,
            reason: `Not in guild roster on ${REQUIRED_MISSES} consecutive checks`,
          },
        },
      });
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error("[albion-sync] audit write failed", err);
    }
  }

  const message =
    removed.length > 0
      ? `Removed ${removed.length}: ${removed.join(", ")}`
      : "Roster checked — nobody removed";
  await saveState({
    status: "OK",
    message,
    rosterSize: names.size,
    missCounts: nextCounts,
    staffMissing,
  });
  return { status: "OK", message, rosterSize: names.size, removed, staffMissing };
}

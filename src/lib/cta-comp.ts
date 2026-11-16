/**
 * CTA party comp sheet — pure shape + helpers shared by client and server.
 * The comp layout lives as JSON on `CtaEvent.parties`; sign-ups are rows
 * keyed by `slotId` so two people can never claim the same spot.
 */
import { z } from "zod";
import { hasAtLeastRole, type Role } from "@/lib/permissions";

export const CTA_ROLES = [
  "CALLER",
  "TANK",
  "HEALER",
  "SUPPORT",
  "DPS",
  "BATTLEMOUNT",
] as const;
export type CtaRole = (typeof CTA_ROLES)[number];

export const CTA_ROLE_LABEL: Record<CtaRole, string> = {
  CALLER: "Caller",
  TANK: "Tank",
  HEALER: "Healer",
  SUPPORT: "Support",
  DPS: "DPS",
  BATTLEMOUNT: "Battlemount",
};

/** Albion party cap. */
export const PARTY_SIZE = 20;
export const MAX_PARTIES = 6;
export const MAX_SLOT_ITEMS = 10;

/**
 * Minimum role that can open the comp pages. ADMIN while it's being built;
 * flip to "MEMBER" to make it public for CTA masses.
 */
export const CTA_VIEW_MIN_ROLE: Role = "MEMBER";

export function canViewCta(role: Role): boolean {
  return hasAtLeastRole(role, CTA_VIEW_MIN_ROLE);
}

/** Place signed-up people into spots, move them around, or remove them. */
export function canArrangeCta(role: Role): boolean {
  return canViewCta(role) && hasAtLeastRole(role, "ADMIN");
}

/** Create events and edit parties, roles, items and notes. */
export function canEditCta(role: Role): boolean {
  return canViewCta(role) && hasAtLeastRole(role, "ADMIN");
}

/** Sign-up notes ("x GA or x Siegebow") are for staff; members only see their own. */
export function canSeeSignupNotes(role: Role): boolean {
  return hasAtLeastRole(role, "OFFICER");
}

/** How long after start a CTA still reads as "Live". */
export const CTA_LIVE_MS = 2 * 60 * 60_000;

/** Ended by an admin, or long enough after its start. */
export function isCtaPast(
  ev: { endedAt: string | null; startTime: string | null },
  now: number,
): boolean {
  if (ev.endedAt) return true;
  return (
    !!ev.startTime && now - new Date(ev.startTime).getTime() >= CTA_LIVE_MS
  );
}

/** Sign-up history (joins, leaves, removals, moves). */
export function canSeeCtaLog(role: Role): boolean {
  return canViewCta(role) && hasAtLeastRole(role, "ADMIN");
}

export type CtaLogAction = "JOIN" | "LEAVE" | "REMOVED" | "MOVED";

export interface CtaLogEntry {
  id: string;
  action: CtaLogAction;
  userId: string;
  name: string;
  actorName: string | null;
  /** null = the sign-up list. */
  fromSpot: string | null;
  toSpot: string | null;
  createdAt: string;
}

/** "Party 2 · #5 Tank" */
export function ctaSpotLabel(parties: CompParty[], slotId: string): string {
  for (const [pi, party] of parties.entries()) {
    const si = party.slots.findIndex((s) => s.id === slotId);
    if (si < 0) continue;
    const slot = party.slots[si];
    const what = slot.label || CTA_ROLE_LABEL[slot.role];
    return `${party.name || `Party ${pi + 1}`} · #${si + 1} ${what}`;
  }
  return "a spot";
}

/** Strip other people's sign-up notes before the view leaves the server. */
export function redactCtaView(
  view: CtaEventView,
  viewer: { id: string; role: Role },
): CtaEventView {
  if (canSeeSignupNotes(viewer.role)) return view;
  return {
    ...view,
    signups: view.signups.map((s) =>
      s.userId === viewer.id || !s.note ? s : { ...s, note: "" },
    ),
  };
}

export interface CompItem {
  /** Albion item id, e.g. `T8_2H_HAMMER_AVALON`. */
  id: string;
  name: string;
}

export interface CompSlot {
  id: string;
  role: CtaRole;
  /** What to bring, e.g. "Hand of Justice" or "Main tank". */
  label: string;
  notes: string;
  items: CompItem[];
}

export interface CompParty {
  id: string;
  name: string;
  slots: CompSlot[];
}

const idSchema = z
  .string()
  .trim()
  .min(1)
  .max(40)
  .regex(/^[A-Za-z0-9_-]+$/);

export const compItemSchema = z.object({
  id: z
    .string()
    .trim()
    .max(80)
    .regex(/^(T\d+|UNIQUE)_[A-Z0-9_]+(@\d)?$/),
  name: z.string().trim().max(80),
});

export const compSlotSchema = z.object({
  id: idSchema,
  role: z.enum(CTA_ROLES),
  label: z.string().trim().max(60).default(""),
  notes: z.string().max(1000).default(""),
  items: z.array(compItemSchema).max(MAX_SLOT_ITEMS).default([]),
});

export const compPartySchema = z.object({
  id: idSchema,
  name: z.string().trim().max(40).default(""),
  slots: z.array(compSlotSchema).max(PARTY_SIZE),
});

export const compPartiesSchema = z.array(compPartySchema).max(MAX_PARTIES);

export function newCompId(): string {
  return (
    Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4)
  );
}

export function newSlot(role: CtaRole = "DPS"): CompSlot {
  return { id: newCompId(), role, label: "", notes: "", items: [] };
}

export function newParty(index: number): CompParty {
  return {
    id: newCompId(),
    name: `Party ${index + 1}`,
    slots: Array.from({ length: PARTY_SIZE }, () => newSlot()),
  };
}

/**
 * Parse stored / posted JSON. Drops anything malformed and de-dupes ids so
 * a bad row can't take down the whole sheet.
 */
export function normalizeParties(raw: unknown): CompParty[] {
  const parsed = compPartiesSchema.safeParse(raw);
  if (!parsed.success) return [];
  const seen = new Set<string>();
  const fresh = (id: string) => {
    let next = id;
    while (seen.has(next)) next = newCompId();
    seen.add(next);
    return next;
  };
  return parsed.data.map((party) => ({
    ...party,
    id: fresh(party.id),
    slots: party.slots.map((slot) => ({ ...slot, id: fresh(slot.id) })),
  }));
}

export function slotIds(parties: CompParty[]): Set<string> {
  const ids = new Set<string>();
  for (const party of parties) for (const slot of party.slots) ids.add(slot.id);
  return ids;
}

/** Fresh ids everywhere — used when duplicating an event's comp. */
export function cloneParties(parties: CompParty[]): CompParty[] {
  return parties.map((party) => ({
    ...party,
    id: newCompId(),
    slots: party.slots.map((slot) => ({
      ...slot,
      id: newCompId(),
      items: slot.items.map((item) => ({ ...item })),
    })),
  }));
}

/**
 * Catalog icons are self-hosted (scripts/gen-albion-items.mts) — the render
 * API 504s under load. It's only the fallback for ids outside the catalog.
 */
export function albionItemImage(id: string): string {
  return `/items/${encodeURIComponent(id)}.png`;
}

export function albionRenderImage(id: string, size = 64): string {
  return `https://render.albiononline.com/v1/item/${encodeURIComponent(id)}.png?size=${size}`;
}

export interface CtaSignupView {
  /** null = on the sign-up list, not placed in a spot yet. */
  slotId: string | null;
  userId: string;
  albionName: string;
  /** Preferred role picked at sign-up; null = any. */
  role: CtaRole | null;
  /** e.g. "x GA or x Siegebow"; "" = none. */
  note: string;
  late: boolean;
}

export const SIGNUP_NOTE_MAX = 80;

export const ctaRoleSchema = z.enum(CTA_ROLES);

/** Caller spots are assigned by staff, never picked at sign-up. */
export const SIGNUP_ROLES = CTA_ROLES.filter(
  (r): r is Exclude<CtaRole, "CALLER"> => r !== "CALLER",
);
export const signupRoleSchema = z.enum(
  SIGNUP_ROLES as [Exclude<CtaRole, "CALLER">, ...Exclude<CtaRole, "CALLER">[]],
);

const WEAPON_ID = /^T\d+_(MAIN|2H)_/;

export function isWeaponItem(item: CompItem): boolean {
  return WEAPON_ID.test(item.id);
}

/** Weapons first (in pick order), then the rest of the build. */
export function sortBuild(items: CompItem[]): CompItem[] {
  return [
    ...items.filter(isWeaponItem),
    ...items.filter((i) => !isWeaponItem(i)),
  ];
}

export function parseCtaRole(value: unknown): CtaRole | null {
  const parsed = ctaRoleSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/**
 * Single-spot edits from the live sheet. Sent as intents (add / remove one
 * item, set one field) and applied to the server's current comp, so two
 * admins editing at once don't overwrite each other.
 */
export const slotOpSchema = z.discriminatedUnion("op", [
  z.object({
    op: z.literal("set"),
    role: ctaRoleSchema.optional(),
    label: z.string().trim().max(60).optional(),
    notes: z.string().trim().max(1000).optional(),
  }),
  z.object({ op: z.literal("addItem"), item: compItemSchema }),
  z.object({ op: z.literal("removeItem"), itemId: z.string().max(80) }),
  /** Paste a copied build: replaces items, and notes when given. */
  z.object({
    op: z.literal("setBuild"),
    items: z.array(compItemSchema).max(MAX_SLOT_ITEMS),
    notes: z.string().trim().max(1000).optional(),
  }),
]);
export type SlotOp = z.infer<typeof slotOpSchema>;

/** Returns the updated comp, or null if the spot no longer exists. */
export function applySlotOp(
  parties: CompParty[],
  slotId: string,
  op: SlotOp,
): CompParty[] | null {
  let found = false;
  const next = parties.map((party) => ({
    ...party,
    slots: party.slots.map((slot) => {
      if (slot.id !== slotId) return slot;
      found = true;
      if (op.op === "set") {
        const { op: _op, ...fields } = op;
        return { ...slot, ...fields };
      }
      if (op.op === "addItem") {
        if (
          slot.items.length >= MAX_SLOT_ITEMS ||
          slot.items.some((i) => i.id === op.item.id)
        ) {
          return slot;
        }
        return { ...slot, items: sortBuild([...slot.items, op.item]) };
      }
      if (op.op === "setBuild") {
        const items = op.items.filter(
          (item, i) => op.items.findIndex((x) => x.id === item.id) === i,
        );
        return {
          ...slot,
          items: sortBuild(items),
          notes: op.notes ?? slot.notes,
        };
      }
      const at = slot.items.findIndex((i) => i.id === op.itemId);
      if (at < 0) return slot;
      return { ...slot, items: slot.items.filter((_, i) => i !== at) };
    }),
  }));
  return found ? next : null;
}

const WEEKDAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
/** Setting "14:00" at 14:10 still means today's (just started) — not tomorrow. */
const START_GRACE_MS = 15 * 60_000;

/**
 * Turn the free-text start ("14:00 UTC", "Sat 18:00 UTC", "2pm",
 * "tomorrow 20:00 UTC+2", "2026-11-08 14:00") into the next matching moment
 * after `anchor`. Times are UTC unless an offset is given. null = no time found.
 */
export function resolveCtaStart(text: string, anchor: Date): Date | null {
  const s = text.toLowerCase();
  const time = [...s.matchAll(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/g)].find(
    (m) => m[2] !== undefined || m[3] !== undefined,
  );
  if (!time) return null;
  let hour = Number(time[1]);
  const minute = Number(time[2] ?? 0);
  if (time[3] === "pm" && hour < 12) hour += 12;
  if (time[3] === "am" && hour === 12) hour = 0;
  if (hour > 23 || minute > 59) return null;

  const offset = s.match(/\b(?:utc|gmt)\s*([+-])\s*(\d{1,2})(?::?(\d{2}))?/);
  const offsetMin = offset
    ? (offset[1] === "-" ? -1 : 1) *
      (Number(offset[2]) * 60 + Number(offset[3] ?? 0))
    : 0;

  const at = (y: number, m: number, d: number) =>
    new Date(Date.UTC(y, m, d, hour, minute) - offsetMin * 60_000);

  const date = s.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (date) return at(Number(date[1]), Number(date[2]) - 1, Number(date[3]));

  const earliest = anchor.getTime() - START_GRACE_MS;
  const day = WEEKDAYS.findIndex((w) => new RegExp(`\\b${w}`).test(s));
  const plusDays = /\btomorrow\b/.test(s) ? 1 : 0;
  for (let i = plusDays; i < plusDays + 8; i++) {
    const c = at(
      anchor.getUTCFullYear(),
      anchor.getUTCMonth(),
      anchor.getUTCDate() + i,
    );
    // Weekday is matched in the CTA's own timezone, not the viewer's.
    const localDay = new Date(c.getTime() + offsetMin * 60_000).getUTCDay();
    if (day >= 0 && localDay !== day) continue;
    if (c.getTime() >= earliest || plusDays) return c;
  }
  return null;
}

export interface CtaEventView {
  id: string;
  title: string;
  startsAt: string;
  notes: string;
  signupsOpen: boolean;
  parties: CompParty[];
  signups: CtaSignupView[];
  /** ISO moment resolved from `startsAt`; null = text had no time. */
  startTime: string | null;
  /** Set when an admin ended the CTA. */
  endedAt: string | null;
  updatedAt: string;
}

export interface CtaPresetSummary {
  id: string;
  name: string;
  partyCount: number;
  slotCount: number;
  updatedAt: string;
}

export interface CtaEventSummary {
  id: string;
  title: string;
  startsAt: string;
  signupsOpen: boolean;
  slotCount: number;
  signupCount: number;
  placedCount: number;
  startTime: string | null;
  endedAt: string | null;
  createdAt: string;
}

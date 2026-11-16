import { describe, expect, it } from "vitest";
import {
  PARTY_SIZE,
  SIGNUP_ROLES,
  applySlotOp,
  isCtaPast,
  redactCtaView,
  resolveCtaStart,
  canArrangeCta,
  signupRoleSchema,
  canEditCta,
  canViewCta,
  cloneParties,
  newParty,
  normalizeParties,
  parseCtaRole,
  slotIds,
  sortBuild,
} from "../src/lib/cta-comp";

describe("sortBuild", () => {
  it("puts weapons (MAIN / 2H) first, keeping pick order", () => {
    const head = { id: "T8_HEAD_PLATE_SET1", name: "Soldier Helmet" };
    const ram = { id: "T8_2H_RAM_KEEPER", name: "Grovekeeper" };
    const hallow = { id: "T8_MAIN_HOLYSTAFF_AVALON@3", name: "Hallowfall" };
    const cape = { id: "T8_CAPEITEM_FW_MARTLOCK", name: "Martlock Cape" };
    expect(sortBuild([head, ram, cape, hallow]).map((i) => i.name)).toEqual([
      "Grovekeeper",
      "Hallowfall",
      "Soldier Helmet",
      "Martlock Cape",
    ]);
  });
});

describe("applySlotOp", () => {
  const mace = { id: "T8_MAIN_MACE", name: "Mace" };
  const hood = { id: "T8_HEAD_LEATHER_HELL", name: "Hellion Hood" };
  const comp = () => [
    {
      id: "p1",
      name: "",
      slots: [
        {
          id: "s1",
          role: "TANK" as const,
          label: "",
          notes: "",
          items: [hood],
        },
      ],
    },
  ];

  it("merges concurrent edits instead of overwriting them", () => {
    // Admin A adds a weapon, admin B sets a label — both based on the same comp.
    const afterA = applySlotOp(comp(), "s1", { op: "addItem", item: mace })!;
    const afterB = applySlotOp(afterA, "s1", {
      op: "set",
      label: "Defend sneak",
    })!;
    expect(afterB[0].slots[0].items.map((i) => i.name)).toEqual([
      "Mace",
      "Hellion Hood",
    ]);
    expect(afterB[0].slots[0].label).toBe("Defend sneak");
  });

  it("ignores duplicate adds and removes by id", () => {
    const twice = applySlotOp(comp(), "s1", { op: "addItem", item: hood })!;
    expect(twice[0].slots[0].items).toHaveLength(1);
    const removed = applySlotOp(comp(), "s1", {
      op: "removeItem",
      itemId: hood.id,
    })!;
    expect(removed[0].slots[0].items).toHaveLength(0);
  });

  it("pastes a build: replaces items, keeps notes unless given", () => {
    const pasted = applySlotOp(comp(), "s1", {
      op: "setBuild",
      items: [hood, mace, mace],
    })!;
    expect(pasted[0].slots[0].items.map((i) => i.name)).toEqual([
      "Mace",
      "Hellion Hood",
    ]);
    expect(pasted[0].slots[0].notes).toBe("");
    const withNotes = applySlotOp(comp(), "s1", {
      op: "setBuild",
      items: [mace],
      notes: "Stay on the caller",
    })!;
    expect(withNotes[0].slots[0].notes).toBe("Stay on the caller");
  });

  it("returns null for a deleted spot", () => {
    expect(applySlotOp(comp(), "gone", { op: "set", role: "DPS" })).toBeNull();
  });
});

describe("resolveCtaStart", () => {
  // Friday 12:00 UTC
  const anchor = new Date("2026-11-06T12:00:00Z");
  const at = (text: string) => resolveCtaStart(text, anchor)?.toISOString();

  it("reads a bare time as UTC, today if still ahead", () => {
    expect(at("14:00 UTC")).toBe("2026-11-06T14:00:00.000Z");
    expect(at("14:00")).toBe("2026-11-06T14:00:00.000Z");
    expect(at("2pm")).toBe("2026-11-06T14:00:00.000Z");
    expect(at("2:30 PM GMT")).toBe("2026-11-06T14:30:00.000Z");
  });

  it("keeps a just-started time today, otherwise rolls to tomorrow", () => {
    expect(at("11:50 UTC")).toBe("2026-11-06T11:50:00.000Z");
    expect(at("10:00 UTC")).toBe("2026-11-07T10:00:00.000Z");
  });

  it("handles weekdays, tomorrow, offsets and explicit dates", () => {
    expect(at("Sat 18:00 UTC")).toBe("2026-11-07T18:00:00.000Z");
    expect(at("friday 10:00")).toBe("2026-11-13T10:00:00.000Z");
    expect(at("tomorrow 14:00")).toBe("2026-11-07T14:00:00.000Z");
    expect(at("20:00 UTC+2")).toBe("2026-11-06T18:00:00.000Z");
    expect(at("2026-11-20 14:00 UTC")).toBe("2026-11-20T14:00:00.000Z");
  });

  it("returns null without a usable time", () => {
    expect(at("")).toBeUndefined();
    expect(at("Saturday prime")).toBeUndefined();
    expect(at("party 2 at 25:00")).toBeUndefined();
  });
});

describe("redactCtaView", () => {
  const view = {
    id: "e",
    title: "t",
    startsAt: "",
    notes: "",
    signupsOpen: true,
    parties: [],
    startTime: null,
    endedAt: null,
    updatedAt: "",
    signups: [
      {
        slotId: null,
        userId: "me",
        albionName: "Me",
        role: null,
        note: "x GA",
        late: false,
      },
      {
        slotId: "s1",
        userId: "other",
        albionName: "Other",
        role: null,
        note: "x Siegebow",
        late: true,
      },
    ],
  };

  it("hides other people's notes from members, keeps their own", () => {
    const out = redactCtaView(view, { id: "me", role: "MEMBER" });
    expect(out.signups.map((s) => s.note)).toEqual(["x GA", ""]);
    expect(out.signups[1].late).toBe(true);
  });

  it("shows every note to officers and up", () => {
    for (const role of ["OFFICER", "ADMIN", "OWNER"] as const) {
      const out = redactCtaView(view, { id: "me", role });
      expect(out.signups.map((s) => s.note)).toEqual(["x GA", "x Siegebow"]);
    }
  });
});

describe("isCtaPast", () => {
  const start = "2026-11-12T14:00:00.000Z";
  const t = (iso: string) => Date.parse(iso);

  it("is past once ended, whatever the time", () => {
    expect(
      isCtaPast({ startTime: start, endedAt: start }, t("2026-11-12T13:00Z")),
    ).toBe(true);
  });

  it("stays active until 2h after start", () => {
    const ev = { startTime: start, endedAt: null };
    expect(isCtaPast(ev, t("2026-11-12T15:59Z"))).toBe(false);
    expect(isCtaPast(ev, t("2026-11-12T16:00Z"))).toBe(true);
  });

  it("never auto-ends a CTA with no time", () => {
    expect(
      isCtaPast({ startTime: null, endedAt: null }, t("2030-01-01T00:00Z")),
    ).toBe(false);
  });
});

describe("signupRoleSchema", () => {
  it("rejects Caller — staff assign it", () => {
    expect(signupRoleSchema.safeParse("CALLER").success).toBe(false);
    expect(signupRoleSchema.safeParse("TANK").success).toBe(true);
    expect(SIGNUP_ROLES).not.toContain("CALLER");
  });
});

describe("parseCtaRole", () => {
  it("accepts known roles and maps anything else to any (null)", () => {
    expect(parseCtaRole("HEALER")).toBe("HEALER");
    expect(parseCtaRole("BATTLEMOUNT")).toBe("BATTLEMOUNT");
    expect(parseCtaRole("CALLER")).toBe("CALLER");
    expect(parseCtaRole("")).toBeNull();
    expect(parseCtaRole("healer")).toBeNull();
    expect(parseCtaRole(null)).toBeNull();
  });
});

describe("CTA comp access", () => {
  it("is open to every member", () => {
    expect(canViewCta("MEMBER")).toBe(true);
    expect(canViewCta("OFFICER")).toBe(true);
    expect(canViewCta("ADMIN")).toBe(true);
    expect(canViewCta("OWNER")).toBe(true);
  });

  it("only lets admins+ arrange and edit (within view)", () => {
    expect(canArrangeCta("MEMBER")).toBe(false);
    expect(canArrangeCta("OFFICER")).toBe(false);
    expect(canArrangeCta("ADMIN")).toBe(true);
    expect(canEditCta("ADMIN")).toBe(true);
    expect(canEditCta("OFFICER")).toBe(false);
  });
});

describe("normalizeParties", () => {
  it("creates a full 20-spot party", () => {
    const party = newParty(0);
    expect(party.name).toBe("Party 1");
    expect(party.slots).toHaveLength(PARTY_SIZE);
  });

  it("drops malformed JSON instead of throwing", () => {
    expect(normalizeParties(null)).toEqual([]);
    expect(normalizeParties([{ id: "a", slots: "nope" }])).toEqual([]);
  });

  it("de-dupes slot ids so sign-ups can't collide", () => {
    const parties = normalizeParties([
      {
        id: "p1",
        name: "Party 1",
        slots: [
          { id: "s1", role: "TANK", label: "", notes: "", items: [] },
          { id: "s1", role: "DPS", label: "", notes: "", items: [] },
        ],
      },
    ]);
    expect(slotIds(parties).size).toBe(2);
  });

  it("accepts Battlemount spots", () => {
    const parties = normalizeParties([
      {
        id: "p1",
        name: "",
        slots: [{ id: "s1", role: "BATTLEMOUNT", items: [] }],
      },
    ]);
    expect(parties[0].slots[0].role).toBe("BATTLEMOUNT");
  });

  it("rejects item ids that aren't Albion ids", () => {
    const bad = normalizeParties([
      {
        id: "p1",
        name: "",
        slots: [
          {
            id: "s1",
            role: "HEALER",
            items: [{ id: "javascript:alert(1)", name: "x" }],
          },
        ],
      },
    ]);
    expect(bad).toEqual([]);
  });

  it("cloning gives fresh ids and keeps the build", () => {
    const src = normalizeParties([
      {
        id: "p1",
        name: "Frontline",
        slots: [
          {
            id: "s1",
            role: "TANK",
            label: "Hand of Justice",
            notes: "Engage on call",
            items: [{ id: "T8_2H_HAMMER_AVALON", name: "Hand of Justice" }],
          },
        ],
      },
    ]);
    const copy = cloneParties(src);
    expect(copy[0].slots[0].id).not.toBe("s1");
    expect(copy[0].slots[0].items).toEqual(src[0].slots[0].items);
    expect(copy[0].slots[0].notes).toBe("Engage on call");
  });
});

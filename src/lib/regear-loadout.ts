/**
 * Guild regear loadout sheet. Static policy — not derived from submissions.
 * Edit this file when the sheet changes.
 */

export interface LoadoutRow {
  label: string;
  normal: string;
  t10: string;
  /** Highlight the Normal cell (e.g. BS-only offhands). */
  highlightNormal?: boolean;
}

export interface LoadoutExceptionGroup {
  /** First-column header. Defaults to "Item". */
  labelHeader?: string;
  rows: LoadoutRow[];
}

export type LoadoutAccent = "healer" | "dps" | "tank" | "support";

export interface RegearLoadout {
  id: LoadoutAccent;
  name: string;
  slots: LoadoutRow[];
  exceptions: LoadoutExceptionGroup[];
  note?: string;
}

export const REGEAR_LOADOUTS: RegearLoadout[] = [
  {
    id: "healer",
    name: "Healer",
    slots: [
      { label: "Weapon", normal: "T8", t10: "T8" },
      { label: "Off-Hand", normal: "T9", t10: "T9" },
      { label: "Helmet", normal: "T8", t10: "T9" },
      { label: "Armor", normal: "T9", t10: "T10" },
      { label: "Shoes", normal: "T8", t10: "T8" },
    ],
    exceptions: [
      {
        rows: [
          { label: "Mistwalker Jacket", normal: "T8", t10: "T9" },
          { label: "Royal Jacket", normal: "T8", t10: "T9" },
          {
            label: "Blueflame Torch",
            normal: "T9",
            t10: "BS Only",
            highlightNormal: true,
          },
          {
            label: "Unbreakable Ward",
            normal: "T9",
            t10: "BS Only",
            highlightNormal: true,
          },
        ],
      },
    ],
    note: "Mistwalker Jacket / Dragonslayer Jacket is for Bombsquad only or Approved.",
  },
  {
    id: "dps",
    name: "DPS",
    slots: [
      { label: "Weapon", normal: "T9", t10: "T10" },
      { label: "Off-Hand", normal: "T9", t10: "T9" },
      { label: "Helmet", normal: "T8", t10: "T9" },
      { label: "Armor", normal: "T9", t10: "T9" },
      { label: "Shoes", normal: "T8", t10: "T8" },
    ],
    exceptions: [
      {
        labelHeader: "Carving / SH",
        rows: [
          { label: "Weapon", normal: "T8", t10: "T8" },
          { label: "Helmet", normal: "T8", t10: "T9" },
          { label: "Armor", normal: "T9", t10: "T10" },
          { label: "Shoes", normal: "T8", t10: "T8" },
        ],
      },
      {
        rows: [
          { label: "Mistwalker Jacket", normal: "T8", t10: "T8" },
          {
            label: "Dragonslayer Jacket",
            normal: "T9",
            t10: "T10 Only",
            highlightNormal: true,
          },
        ],
      },
    ],
    note: "Dragonslayer Jacket is for T10 Regear roles only.",
  },
  {
    id: "tank",
    name: "Tank",
    slots: [
      { label: "Weapon", normal: "T8", t10: "T8" },
      { label: "Off-Hand", normal: "T9", t10: "T9" },
      { label: "Helmet", normal: "T8", t10: "T9" },
      { label: "Armor", normal: "T9", t10: "T10" },
      { label: "Shoes", normal: "T8", t10: "T8" },
    ],
    exceptions: [
      {
        rows: [
          { label: "Black Monk Staff (BMS)", normal: "T7", t10: "" },
          { label: "Staff of Balance (SOB)", normal: "T7", t10: "" },
          { label: "Incubus Mace", normal: "T7", t10: "" },
          { label: "Icicle", normal: "T7", t10: "" },
          { label: "Hoarfrost", normal: "T7", t10: "" },
        ],
      },
    ],
  },
  {
    id: "support",
    name: "Support",
    slots: [
      { label: "Weapon", normal: "T8", t10: "T8" },
      { label: "Off-Hand", normal: "T9", t10: "T9" },
      { label: "Helmet", normal: "T8", t10: "T9" },
      { label: "Armor", normal: "T9", t10: "T10" },
      { label: "Shoes", normal: "T8", t10: "T8" },
    ],
    exceptions: [
      {
        rows: [
          { label: "Royal Armor", normal: "T8", t10: "T9" },
          { label: "Royal Jacket", normal: "T8", t10: "T9" },
        ],
      },
    ],
  },
];

/**
 * Guild Inventory blocks: one table per role, then off-hands and armor pieces.
 * Items are grouped by name because one weapon can be requested by several
 * roles; this is the guild's own sheet layout, including the row order.
 */

export interface StockGroup {
  id: string;
  label: string;
  /** Column header / title strip colours: light, then dark. */
  head: [string, string];
  title: [string, string];
  items: string[];
}

export const STOCK_GROUPS: StockGroup[] = [
  {
    id: "tank",
    label: "Tank",
    head: ["#C6DCF6", "#24406b"],
    title: ["#E8F1FC", "#18283f"],
    items: [
      "1H Hammer", "Great Hammer", "Grovekeeper", "HOJ", "1H Mace",
      "Heavy Mace", "Bedrock", "Camlan", "Soulscythe", "1H Arcane",
      "TrueBolt Hammer", "Dreadstorm", "Great Arcane", "Morningstar",
      "Earthrune", "Icicle", "Incubus Mace", "Polehammer", "BMS",
      "Staff of Balance", "Stillgaze Staff", "Infernal Staff", "Hoarfrost",
      "Iron Clad", "Quarterstaff", "Grailseeker",
    ],
  },
  {
    id: "dps",
    label: "DPS",
    head: ["#F6D0E1", "#5e2943"],
    title: ["#FCEBF3", "#3a1b2b"],
    items: [
      "Longbow", "Wailing Bow", "Badon", "Siegebow", "Energy Shaper",
      "Infernal Scythe", "Realmbreaker", "Bloodletter", "Demonfang",
      "Bridled Fury", "BattleBracer", "Spiked Gauntlet", "Ursine Maulers",
      "Bearpaws", "Hellfire Hands", "Fist of Ava", "Heron Spear", "Glaive",
      "Daybreaker", "Clarent Blade", "Riftglaive", "Galatine Pair",
      "Kingmaker", "Infinity Blade", "Carving", "Dawnsong", "Blazing",
      "Permafrost", "Lightcaller", "Astral Staff", "Ravenstrike",
      "Forgehammer", "Spirithunter", "Great Frost Staff", "Flamewalker Staff",
      "Halberd", "Carioncaller", "Mistpiercer", "Primal Staff",
      "Wildfire Staff", "Heavy Crossbow", "Weeping", "Brimstone",
    ],
  },
  {
    id: "healer",
    label: "Healer",
    head: ["#D4EECF", "#29523a"],
    title: ["#EEF8EC", "#1b3324"],
    items: [
      "Hallowfall", "Exalted Staff", "Fallen Staff", "Wild Staff",
      "Blight Staff", "Forgebark Staff", "Redemption Staff", "Rampant Staff",
      "1H Nature", "Great Holy Staff",
    ],
  },
  {
    id: "support",
    label: "Support",
    head: ["#F9DCC2", "#5e4220"],
    title: ["#FDF1E6", "#3a2a14"],
    items: [
      "Rootbound", "Lifecurse", "Locus", "Enigmatic", "Damnation",
      "Oathkeeper", "Shadowcaller", "Rotcaller", "Witchwork", "Occult",
      "Evensong",
    ],
  },
  {
    id: "offhand",
    label: "Off-hands",
    head: ["#CDEBEF", "#1c4a5a"],
    title: ["#EBF7F9", "#12303a"],
    items: [
      "Muisak", "Mistcaller", "Leering Cane", "Cryptcandle", "Sarco Shield",
      "Celestial Censer", "Astral Aegis Shield", "Unbreakable Ward",
      "Caitiff Shield", "Eye of Secret", "Blueflame Torch", "Facebreaker",
      "Timelocked Grimoire",
    ],
  },
  {
    id: "helmet",
    label: "Helmets",
    head: ["#D5DDF8", "#333f70"],
    title: ["#EEF1FD", "#212845"],
    items: [
      "Cleric Cowl", "Hellion Hood", "Assassin Hood", "Judicator Helmet",
      "Guardian Helmet", "Feyscale Hat", "Stalker Hood", "Royal Hood",
      "Tenacity Hood", "Mistwalker Hood", "Knight Helmet", "Scholar Cowl",
      "Druid Cowl", "Soldier Helmet", "Dragonslayer Hood", "Demon Helmet", "Mage Cowl",
    ],
  },
  {
    id: "armor",
    label: "Armor",
    head: ["#E3D7F6", "#40336f"],
    title: ["#F4EFFC", "#2a2145"],
    items: [
      "Mage Robe", "Robe of Purity", "Cultist Robe", "Assassin Jacket",
      "Royal Jacket", "Hellion Jacket", "Mistwalker Jacket",
      "Jacket of Tenacity", "Soldier Armor", "Knight Armor", "Guardian Armor",
      "Royal Armor", "Demon Armor", "Judicator Armor", "Duskweaver Armor",
      "Armor of Valor", "Cleric Robe", "Scholar Robe", "Dragonslayer Jacket",
      "Druid Robe",
    ],
  },
  {
    id: "shoes",
    label: "Shoes",
    head: ["#F6D6EA", "#5a2b52"],
    title: ["#FCEEF7", "#371c33"],
    items: [
      "Boots of Valor", "Scholar Sandals", "Cleric Sandals", "Graveguard Boots",
      "Guardian Boots", "Hunter Shoes", "Mercenary Shoes", "Royal Shoes",
      "Hellion Shoes", "Feyscale Sandals", "Stalker Shoes", "Mistwalker Shoes",
      "Cultist Sandals", "Mage Sandals", "Royal Sandals", "Shoe of Tenacity",
      "Purity Sandals", "Duskweaver Boots", "Druid Sandals",
    ],
  },
  {
    id: "other",
    label: "Other weapons",
    head: ["#E4E0E8", "#343942"],
    title: ["#F4F2F6", "#23262b"],
    items: [],
  },
];

const BY_NAME = new Map<string, { id: string; order: number }>();
for (const g of STOCK_GROUPS) {
  g.items.forEach((name, order) => BY_NAME.set(name, { id: g.id, order }));
}

const BY_SLOT: Record<string, string> = {
  head: "helmet",
  chest: "armor",
  shoes: "shoes",
  offhand: "offhand",
};

/** Which block an item goes in, and its row position there. */
export function stockGroupOf(item: {
  name: string;
  slot: string | null;
  stockGroup?: string | null;
}): {
  id: string;
  order: number;
} {
  return (
    BY_NAME.get(item.name) ?? {
      id: item.stockGroup ?? BY_SLOT[item.slot ?? ""] ?? "other",
      order: Number.MAX_SAFE_INTEGER,
    }
  );
}

/** What an item added to a table gets by default. */
export const NEW_ITEM_GROUPS: Record<
  string,
  { itemType: "weapon" | "armor"; slot: string; tiers: number[] }
> = {
  tank: { itemType: "weapon", slot: "mainhand", tiers: [8] },
  dps: { itemType: "weapon", slot: "mainhand", tiers: [9, 10] },
  healer: { itemType: "weapon", slot: "mainhand", tiers: [8] },
  support: { itemType: "weapon", slot: "mainhand", tiers: [8] },
  offhand: { itemType: "weapon", slot: "offhand", tiers: [9] },
  helmet: { itemType: "armor", slot: "head", tiers: [8, 9] },
  armor: { itemType: "armor", slot: "chest", tiers: [9, 10] },
  shoes: { itemType: "armor", slot: "shoes", tiers: [8] },
};

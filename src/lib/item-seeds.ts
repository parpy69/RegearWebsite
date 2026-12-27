/**
 * ONE CLASS guild regear catalog.
 *
 * Names match guild shorthand so members can search exactly what they type
 * in Discord. Uniqueness is enforced at the DB layer via `normalizedName`
 * (case-insensitive, whitespace-collapsed).
 */

export interface ItemSeed {
  name: string;
  /** Full / alt names people type that should hit this guild listing. */
  aliases?: string[];
  itemType?: "weapon" | "armor" | "cape" | "consumable" | "mount" | "accessory";
  slot?:
    | "head"
    | "chest"
    | "shoes"
    | "cape"
    | "mainhand"
    | "offhand"
    | "food"
    | "potion"
    | "mount"
    | "bag";
  tier?: number;
  enchantment?: number;
  uniqueName?: string;
  iconUrl?: string;
}

const W = { itemType: "weapon" as const, slot: "mainhand" as const };
const O = { itemType: "weapon" as const, slot: "offhand" as const };
const H = { itemType: "armor" as const, slot: "head" as const };
const C = { itemType: "armor" as const, slot: "chest" as const };
const S = { itemType: "armor" as const, slot: "shoes" as const };

/** Guild regear items — deduped, exact display names from roster. */
export const ITEM_SEEDS: readonly ItemSeed[] = [
  // ── Maces / Hammers / Arcane ─────────────────────────────────────────────
  { name: "1H Mace", ...W },
  { name: "Heavy Mace", ...W },
  { name: "Bedrock", ...W },
  { name: "Great Arcane", ...W },
  { name: "Earthrune", ...W },
  { name: "1H Hammer", ...W },
  { name: "Staff of Balance", ...W },
  { name: "BMS", aliases: ["Black Monk Staff"], ...W },
  { name: "Incubus Mace", ...W },
  { name: "1H Arcane", ...W },
  { name: "Dreadstorm", ...W },
  { name: "Camlan", ...W },
  { name: "Morningstar", ...W },
  { name: "Icicle", ...W },
  { name: "Grovekeeper", ...W },
  { name: "TrueBolt Hammer", ...W },
  { name: "Great Hammer", ...W },
  { name: "HOJ", aliases: ["Hand of Justice"], ...W },
  { name: "Forgehammer", ...W },
  { name: "Polehammer", ...W },
  { name: "Oathkeeper", ...W },
  { name: "Locus", ...W },
  { name: "Realmbreaker", ...W },

  // ── Axes / Swords / Spears / Staves ──────────────────────────────────────
  { name: "Bearpaws", ...W },
  { name: "Carioncaller", ...W },
  { name: "Halberd", ...W },
  { name: "Carving", ...W },
  { name: "Galatine Pair", ...W },
  { name: "Kingmaker", ...W },
  { name: "Infinity Blade", ...W },
  { name: "Clarent Blade", ...W },
  { name: "Heron Spear", ...W },
  { name: "Glaive", ...W },
  { name: "Daybreaker", ...W },
  { name: "Spirithunter", aliases: ["Spirit Hunter"], ...W },
  { name: "Riftglaive", ...W },
  { name: "Quarterstaff", ...W },
  { name: "Iron Clad", ...W },
  { name: "Soulscythe", ...W },
  { name: "Infernal Scythe", ...W },
  { name: "Grailseeker", ...W },
  { name: "Rootbound", ...W },
  { name: "Primal Staff", ...W },
  { name: "Lightcaller", ...W },
  { name: "Stillgaze Staff", ...W },
  { name: "Wild Staff", ...W },
  { name: "1H Nature", ...W },
  { name: "Blight Staff", ...W },
  { name: "Rampant Staff", ...W },
  { name: "Forgebark Staff", ...W },
  { name: "Mistcaller", ...W },
  { name: "Leering Cane", ...W },

  // ── Bows / Crossbows / Daggers ───────────────────────────────────────────
  { name: "Siegebow", ...W },
  { name: "Weeping", ...W },
  { name: "Heavy Crossbow", ...W },
  { name: "Bloodletter", ...W },
  { name: "Demonfang", ...W },
  { name: "Bridled Fury", ...W },
  { name: "Wailing Bow", ...W },
  { name: "Longbow", ...W },
  { name: "Badon", ...W },
  { name: "Mistpiercer", ...W },

  // ── Fists / Gauntlets ────────────────────────────────────────────────────
  { name: "Fist of Ava", ...W },
  { name: "Ravenstrike", ...W },
  { name: "Hellfire Hands", ...W },
  { name: "Ursine Maulers", ...W },
  { name: "Spiked Gauntlet", ...W },
  { name: "BattleBracer", ...W },

  // ── Cursed / Fire / Frost / Holy / Arcane staves ─────────────────────────
  { name: "Infernal Staff", ...W },
  { name: "Brimstone", ...W },
  { name: "Blazing", ...W },
  { name: "Dawnsong", ...W },
  { name: "Flamewalker Staff", ...W },
  { name: "Wildfire Staff", aliases: ["Wildfire"], ...W },
  { name: "Great Holy Staff", ...W },
  { name: "Redemption Staff", ...W },
  { name: "Fallen Staff", ...W },
  { name: "Hallowfall", ...W },
  { name: "Exalted Staff", ...W },
  { name: "Enigmatic", ...W },
  { name: "Witchwork", ...W },
  { name: "Occult", ...W },
  { name: "Evensong", ...W },
  { name: "Astral Staff", ...W },
  { name: "Great Frost Staff", ...W },
  { name: "Permafrost", ...W },
  { name: "Hoarfrost", ...W },
  { name: "Shadowcaller", ...W },
  { name: "Lifecurse", ...W },
  { name: "Damnation", ...W },
  { name: "Rotcaller", ...W },

  // ── Offhands ─────────────────────────────────────────────────────────────
  { name: "Astral Aegis Shield", ...O },
  { name: "Unbreakable Ward", ...O },
  { name: "Facebreaker", ...O },
  { name: "Caitiff Shield", aliases: ["Caitiff"], ...O },
  { name: "Sarco Shield", ...O },
  { name: "Energy Shaper", ...O },
  { name: "Cryptcandle", ...O },
  { name: "Blueflame Torch", ...O },
  { name: "Celestial Censer", ...O },
  { name: "Muisak", ...O },
  { name: "Eye of Secret", ...O },
  { name: "Timelocked Grimoire", ...O },

  // ── Head ─────────────────────────────────────────────────────────────────
  { name: "Hellion Hood", ...H },
  { name: "Assassin Hood", ...H },
  { name: "Dragonslayer Hood", aliases: ["Dragon Slayer Hood"], ...H },
  { name: "Guardian Helmet", ...H },
  { name: "Soldier Helmet", ...H },
  { name: "Demon Helmet", ...H },
  { name: "Mercenary Hood", ...H },
  { name: "Mistwalker Hood", ...H },
  { name: "Stalker Hood", ...H },
  { name: "Royal Hood", ...H },
  { name: "Tenacity Hood", ...H },
  { name: "Judicator Helmet", ...H },
  { name: "Knight Helmet", ...H },
  { name: "Scholar Cowl", ...H },
  { name: "Cleric Cowl", ...H },
  { name: "Mage Cowl", ...H },
  { name: "Royal Cowl", ...H },
  { name: "Druid Cowl", ...H },
  { name: "Cowl of Purity", ...H },
  { name: "Feyscale Hat", ...H },

  // ── Chest ────────────────────────────────────────────────────────────────
  { name: "Mistwalker Jacket", ...C },
  { name: "Jacket of Tenacity", ...C },
  { name: "Hellion Jacket", ...C },
  { name: "Assassin Jacket", ...C },
  { name: "Dragonslayer Jacket", aliases: ["Dragon Slayer Jacket"], ...C },
  { name: "Hunter Jacket", ...C },
  { name: "Mercenary Jacket", ...C },
  { name: "Stalker Jacket", ...C },
  { name: "Royal Jacket", ...C },
  { name: "Duskweaver Armor", ...C },
  { name: "Judicator Armor", ...C },
  { name: "Armor of Valor", ...C },
  { name: "Demon Armor", ...C },
  { name: "Royal Armor", ...C },
  { name: "Guardian Armor", ...C },
  { name: "Knight Armor", ...C },
  { name: "Soldier Armor", ...C },
  { name: "Scholar Robe", ...C },
  { name: "Cleric Robe", ...C },
  { name: "Mage Robe", ...C },
  { name: "Royal Robe", ...C },
  { name: "Druid Robe", ...C },
  { name: "Cultist Robe", ...C },
  { name: "Robe of Purity", ...C },
  { name: "Feyscale Robe", ...C },

  // ── Shoes ────────────────────────────────────────────────────────────────
  { name: "Mistwalker Shoes", ...S },
  { name: "Shoe of Tenacity", ...S },
  { name: "Hellion Shoes", ...S },
  { name: "Royal Shoes", ...S },
  { name: "Stalker Shoes", ...S },
  { name: "Hunter Shoes", ...S },
  { name: "Mercenary Shoes", ...S },
  { name: "Boots of Valor", ...S },
  { name: "Duskweaver Boots", ...S },
  { name: "Judicator Boots", ...S },
  { name: "Graveguard Boots", ...S },
  { name: "Guardian Boots", ...S },
  { name: "Cleric Sandals", ...S },
  { name: "Scholar Sandals", ...S },
  { name: "Mage Sandals", ...S },
  { name: "Royal Sandals", ...S },
  { name: "Druid Sandals", ...S },
  { name: "Feyscale Sandals", ...S },
  { name: "Purity Sandals", ...S },
  { name: "Cultist Sandals", ...S },
] as const;


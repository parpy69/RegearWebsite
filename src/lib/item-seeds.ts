/**
 * Curated starter catalog of common Albion Online ZVZ items.
 *
 * This is NOT exhaustive — it's a starting point so the autocomplete has
 * useful hits from day one. Admins can add more items via `/admin/items`
 * (coming soon) and the normalization on `Item.normalizedName` guarantees
 * duplicates are rejected at the DB level.
 */

export interface ItemSeed {
  name: string;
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

export const ITEM_SEEDS: readonly ItemSeed[] = [
  // ------------------------------- Weapons --------------------------------
  // Cursed / DPS
  { name: "Infernal Scythe", itemType: "weapon", slot: "mainhand", tier: 8 },
  { name: "Great Cursed Staff", itemType: "weapon", slot: "mainhand", tier: 8 },
  { name: "Cursed Skull", itemType: "weapon", slot: "mainhand", tier: 8 },
  { name: "Damnation Staff", itemType: "weapon", slot: "mainhand", tier: 8 },
  { name: "Demonfang", itemType: "weapon", slot: "mainhand", tier: 8 },

  // Fire / DPS
  { name: "Great Fire Staff", itemType: "weapon", slot: "mainhand", tier: 8 },
  { name: "Infernal Staff", itemType: "weapon", slot: "mainhand", tier: 8 },
  { name: "Wildfire Staff", itemType: "weapon", slot: "mainhand", tier: 8 },
  { name: "Brimstone Staff", itemType: "weapon", slot: "mainhand", tier: 8 },

  // Frost / DPS
  { name: "Great Frost Staff", itemType: "weapon", slot: "mainhand", tier: 8 },
  { name: "Glacial Staff", itemType: "weapon", slot: "mainhand", tier: 8 },
  { name: "Permafrost Prism", itemType: "weapon", slot: "mainhand", tier: 8 },

  // Arcane / Support
  { name: "Great Arcane Staff", itemType: "weapon", slot: "mainhand", tier: 8 },
  { name: "Enigmatic Staff", itemType: "weapon", slot: "mainhand", tier: 8 },
  { name: "Occult Staff", itemType: "weapon", slot: "mainhand", tier: 8 },
  { name: "Malevolent Locus", itemType: "weapon", slot: "mainhand", tier: 8 },
  { name: "Locus Staff", itemType: "weapon", slot: "mainhand", tier: 8 },

  // Holy / Healer
  { name: "Great Holy Staff", itemType: "weapon", slot: "mainhand", tier: 8 },
  { name: "Divine Staff", itemType: "weapon", slot: "mainhand", tier: 8 },
  { name: "Fallen Staff", itemType: "weapon", slot: "mainhand", tier: 8 },
  { name: "Redemption Staff", itemType: "weapon", slot: "mainhand", tier: 8 },
  { name: "Hallowfall", itemType: "weapon", slot: "mainhand", tier: 8 },

  // Nature / Healer
  { name: "Great Nature Staff", itemType: "weapon", slot: "mainhand", tier: 8 },
  { name: "Wild Staff", itemType: "weapon", slot: "mainhand", tier: 8 },
  { name: "Druidic Staff", itemType: "weapon", slot: "mainhand", tier: 8 },
  { name: "Blight Staff", itemType: "weapon", slot: "mainhand", tier: 8 },
  { name: "Rampant Staff", itemType: "weapon", slot: "mainhand", tier: 8 },

  // Melee — swords / axes / maces / hammers
  { name: "Carving Sword", itemType: "weapon", slot: "mainhand", tier: 8 },
  { name: "Clarent Blade", itemType: "weapon", slot: "mainhand", tier: 8 },
  { name: "Galatine Pair", itemType: "weapon", slot: "mainhand", tier: 8 },
  { name: "Great Axe", itemType: "weapon", slot: "mainhand", tier: 8 },
  { name: "Halberd", itemType: "weapon", slot: "mainhand", tier: 8 },
  { name: "Bloodletter", itemType: "weapon", slot: "mainhand", tier: 8 },
  { name: "Deathgivers", itemType: "weapon", slot: "mainhand", tier: 8 },
  { name: "Great Hammer", itemType: "weapon", slot: "mainhand", tier: 8 },
  { name: "Grovekeeper", itemType: "weapon", slot: "mainhand", tier: 8 },
  { name: "Realmbreaker", itemType: "weapon", slot: "mainhand", tier: 8 },

  // Bows / Crossbows
  { name: "Warbow", itemType: "weapon", slot: "mainhand", tier: 8 },
  { name: "Bow of Badon", itemType: "weapon", slot: "mainhand", tier: 8 },
  { name: "Wailing Bow", itemType: "weapon", slot: "mainhand", tier: 8 },
  { name: "Whispering Bow", itemType: "weapon", slot: "mainhand", tier: 8 },
  { name: "Heavy Crossbow", itemType: "weapon", slot: "mainhand", tier: 8 },
  { name: "Boltcasters", itemType: "weapon", slot: "mainhand", tier: 8 },

  // Off-hands
  { name: "Muisak", itemType: "weapon", slot: "offhand", tier: 8 },
  { name: "Taproot", itemType: "weapon", slot: "offhand", tier: 8 },
  { name: "Tome of Spells", itemType: "weapon", slot: "offhand", tier: 8 },
  { name: "Eye of Secrets", itemType: "weapon", slot: "offhand", tier: 8 },
  { name: "Cryptcandle", itemType: "weapon", slot: "offhand", tier: 8 },
  { name: "Sarcophagus", itemType: "weapon", slot: "offhand", tier: 8 },
  { name: "Shield", itemType: "weapon", slot: "offhand", tier: 8 },
  { name: "Caitiff Shield", itemType: "weapon", slot: "offhand", tier: 8 },

  // ------------------------------- Armor ----------------------------------
  // Plate (Tank)
  { name: "Guardian Helmet", itemType: "armor", slot: "head", tier: 8 },
  { name: "Guardian Armor", itemType: "armor", slot: "chest", tier: 8 },
  { name: "Guardian Boots", itemType: "armor", slot: "shoes", tier: 8 },
  { name: "Knight Helmet", itemType: "armor", slot: "head", tier: 8 },
  { name: "Knight Armor", itemType: "armor", slot: "chest", tier: 8 },
  { name: "Knight Boots", itemType: "armor", slot: "shoes", tier: 8 },
  { name: "Soldier Helmet", itemType: "armor", slot: "head", tier: 8 },
  { name: "Soldier Armor", itemType: "armor", slot: "chest", tier: 8 },
  { name: "Soldier Boots", itemType: "armor", slot: "shoes", tier: 8 },
  { name: "Judicator Helmet", itemType: "armor", slot: "head", tier: 8 },
  { name: "Judicator Armor", itemType: "armor", slot: "chest", tier: 8 },
  { name: "Judicator Boots", itemType: "armor", slot: "shoes", tier: 8 },

  // Leather (DPS / Support)
  { name: "Assassin Hood", itemType: "armor", slot: "head", tier: 8 },
  { name: "Assassin Jacket", itemType: "armor", slot: "chest", tier: 8 },
  { name: "Assassin Shoes", itemType: "armor", slot: "shoes", tier: 8 },
  { name: "Mercenary Hood", itemType: "armor", slot: "head", tier: 8 },
  { name: "Mercenary Jacket", itemType: "armor", slot: "chest", tier: 8 },
  { name: "Mercenary Shoes", itemType: "armor", slot: "shoes", tier: 8 },
  { name: "Hunter Hood", itemType: "armor", slot: "head", tier: 8 },
  { name: "Hunter Jacket", itemType: "armor", slot: "chest", tier: 8 },
  { name: "Hunter Shoes", itemType: "armor", slot: "shoes", tier: 8 },
  { name: "Royal Hood", itemType: "armor", slot: "head", tier: 8 },
  { name: "Royal Jacket", itemType: "armor", slot: "chest", tier: 8 },
  { name: "Royal Shoes", itemType: "armor", slot: "shoes", tier: 8 },
  { name: "Specter Hood", itemType: "armor", slot: "head", tier: 8 },
  { name: "Specter Jacket", itemType: "armor", slot: "chest", tier: 8 },
  { name: "Specter Shoes", itemType: "armor", slot: "shoes", tier: 8 },

  // Cloth (Caster / Healer)
  { name: "Cleric Cowl", itemType: "armor", slot: "head", tier: 8 },
  { name: "Cleric Robe", itemType: "armor", slot: "chest", tier: 8 },
  { name: "Cleric Sandals", itemType: "armor", slot: "shoes", tier: 8 },
  { name: "Scholar Cowl", itemType: "armor", slot: "head", tier: 8 },
  { name: "Scholar Robe", itemType: "armor", slot: "chest", tier: 8 },
  { name: "Scholar Sandals", itemType: "armor", slot: "shoes", tier: 8 },
  { name: "Mage Cowl", itemType: "armor", slot: "head", tier: 8 },
  { name: "Mage Robe", itemType: "armor", slot: "chest", tier: 8 },
  { name: "Mage Sandals", itemType: "armor", slot: "shoes", tier: 8 },
  { name: "Druid Cowl", itemType: "armor", slot: "head", tier: 8 },
  { name: "Druid Robe", itemType: "armor", slot: "chest", tier: 8 },
  { name: "Druid Sandals", itemType: "armor", slot: "shoes", tier: 8 },

  // ------------------------------- Capes ----------------------------------
  { name: "Thetford Cape", itemType: "cape", slot: "cape", tier: 8 },
  { name: "Martlock Cape", itemType: "cape", slot: "cape", tier: 8 },
  { name: "Bridgewatch Cape", itemType: "cape", slot: "cape", tier: 8 },
  { name: "Lymhurst Cape", itemType: "cape", slot: "cape", tier: 8 },
  { name: "Fort Sterling Cape", itemType: "cape", slot: "cape", tier: 8 },
  { name: "Caerleon Cape", itemType: "cape", slot: "cape", tier: 8 },
  { name: "Brecilien Cape", itemType: "cape", slot: "cape", tier: 8 },
  { name: "Keeper Cape", itemType: "cape", slot: "cape", tier: 8 },
  { name: "Morgana Cape", itemType: "cape", slot: "cape", tier: 8 },
  { name: "Heretic Cape", itemType: "cape", slot: "cape", tier: 8 },
  { name: "Undead Cape", itemType: "cape", slot: "cape", tier: 8 },
  { name: "Demon Cape", itemType: "cape", slot: "cape", tier: 8 },
  { name: "Elder's Cape", itemType: "cape", slot: "cape", tier: 8 },
  { name: "Avalonian Cape", itemType: "cape", slot: "cape", tier: 8 },
  { name: "Stalker Cape", itemType: "cape", slot: "cape", tier: 8 },

  // ---------------------------- Consumables -------------------------------
  { name: "Beef Stew", itemType: "consumable", slot: "food", tier: 8 },
  { name: "Roast Pork", itemType: "consumable", slot: "food", tier: 8 },
  { name: "Avalonian Beef Stew", itemType: "consumable", slot: "food", tier: 8 },
  { name: "Pork Omelette", itemType: "consumable", slot: "food", tier: 8 },
  { name: "Chicken Sandwich", itemType: "consumable", slot: "food", tier: 8 },
  { name: "Healing Potion", itemType: "consumable", slot: "potion", tier: 8 },
  { name: "Resistance Potion", itemType: "consumable", slot: "potion", tier: 8 },
  { name: "Poison Potion", itemType: "consumable", slot: "potion", tier: 8 },
  { name: "Sticky Potion", itemType: "consumable", slot: "potion", tier: 8 },
  { name: "Gigantify Potion", itemType: "consumable", slot: "potion", tier: 8 },
  { name: "Invisibility Potion", itemType: "consumable", slot: "potion", tier: 8 },
  { name: "Cleanse Potion", itemType: "consumable", slot: "potion", tier: 8 },
] as const;

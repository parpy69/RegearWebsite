/**
 * Builds `src/lib/albion-items.json` — the image catalog for the comp builder —
 * and downloads every icon to `public/items/{ID}.png`. The Albion render API
 * 504s / takes 60s+ on uncached renders, so icons are served from our own
 * origin instead of hotlinked.
 * Source: ao-data/ao-bin-dumps formatted/items.txt (official game dump).
 *
 *   npx tsx scripts/gen-albion-items.mts
 */
import fs from "node:fs";
import path from "node:path";
import { ITEM_SEEDS } from "../src/lib/item-seeds";

const SOURCE =
  "https://raw.githubusercontent.com/ao-data/ao-bin-dumps/master/formatted/items.txt";
const ICON_DIR = "public/items";
const ICON_SIZE = 64;

type Slot =
  | "mainhand"
  | "offhand"
  | "head"
  | "chest"
  | "shoes"
  | "cape"
  | "food"
  | "potion"
  | "mount";

/** Regear shorthand (item-seeds.ts) whose name isn't the in-game name. */
const SEED_TO_GAME: Record<string, string> = {
  "1H Mace": "Mace",
  Bedrock: "Bedrock Mace",
  "Great Arcane": "Great Arcane Staff",
  Earthrune: "Earthrune Staff",
  "1H Hammer": "Hammer",
  "1H Arcane": "Arcane Staff",
  Dreadstorm: "Dreadstorm Monarch",
  Camlan: "Camlann Mace",
  Morningstar: "Morning Star",
  Icicle: "Icicle Staff",
  Forgehammer: "Forge Hammers",
  Oathkeeper: "Oathkeepers",
  Locus: "Malevolent Locus",
  Bearpaws: "Bear Paws",
  Carioncaller: "Carrioncaller",
  Carving: "Carving Sword",
  Riftglaive: "Rift Glaive",
  "Iron Clad": "Iron-clad Staff",
  Rootbound: "Rootbound Staff",
  "1H Nature": "Nature Staff",
  Weeping: "Weeping Repeater",
  Badon: "Bow of Badon",
  "Fist of Ava": "Fists of Avalon",
  Ravenstrike: "Ravenstrike Cestus",
  "Spiked Gauntlet": "Spiked Gauntlets",
  BattleBracer: "Battle Bracers",
  Brimstone: "Brimstone Staff",
  Blazing: "Blazing Staff",
  Enigmatic: "Enigmatic Staff",
  Witchwork: "Witchwork Staff",
  Occult: "Occult Staff",
  Permafrost: "Permafrost Prism",
  Hoarfrost: "Hoarfrost Staff",
  Lifecurse: "Lifecurse Staff",
  Damnation: "Damnation Staff",
  Rotcaller: "Rotcaller Staff",
  "Astral Aegis Shield": "Astral Aegis",
  "Sarco Shield": "Sarcophagus",
  "Eye of Secret": "Eye of Secrets",
  "Tenacity Hood": "Hood of Tenacity",
  "Shoe of Tenacity": "Shoes of Tenacity",
  "Purity Sandals": "Sandals of Purity",
};

/** UNIQUE_ ids are mostly vanity — only keep the faction battle mounts. */
const UNIQUE_BATTLE_MOUNT =
  /^UNIQUE_MOUNT_(TOWER_CHARIOT|ARMORED_EAGLE|BEHEMOTH|BATTLESPIDER|BASTION)_/;

function slotFor(id: string): Slot | null {
  if (id.startsWith("UNIQUE_"))
    return UNIQUE_BATTLE_MOUNT.test(id) ? "mount" : null;
  const body = id.replace(/^T\d+_/, "");
  if (body.startsWith("2H_TOOL") || body.startsWith("MAIN_TOOL")) return null;
  if (body.startsWith("MAIN_") || body.startsWith("2H_")) return "mainhand";
  if (body.startsWith("OFF_")) return "offhand";
  if (body.startsWith("HEAD_")) return "head";
  if (body.startsWith("ARMOR_")) return "chest";
  if (body.startsWith("SHOES_")) return "shoes";
  if (body.startsWith("CAPEITEM_") || body.startsWith("CAPE")) return "cape";
  if (body.startsWith("MEAL_")) return "food";
  if (body.startsWith("POTION_")) return "potion";
  if (body.startsWith("MOUNT_")) return "mount";
  return null;
}

/** Gear tiers are picked per slot, so equipment is cataloged at T8 only. */
function keep(id: string, slot: Slot): boolean {
  if (slot === "food" || slot === "potion" || slot === "mount") return true;
  return id.startsWith("T8_");
}

function cleanName(name: string): string {
  return name.replace(
    /^(Elder's|Grandmaster's|Master's|Expert's|Adept's)\s+/,
    "",
  );
}

const res = await fetch(SOURCE);
if (!res.ok) throw new Error(`fetch ${res.status}`);
const text = await res.text();

type Entry = { id: string; name: string; slot: Slot; aliases?: string[] };
const seen = new Set<string>();
const out: Entry[] = [];
for (const line of text.split(/\r?\n/)) {
  // Enchanted ids (@n) are kept only when no base id exists (Command Mammoth
  // is @1-only); otherwise the base comes first and wins the name dedupe.
  const m = line.match(
    /^\s*\d+:\s+((?:T\d+|UNIQUE)_[A-Z0-9_]+(?:@\d)?)\s+:\s+(.+)$/,
  );
  if (!m) continue;
  const [, id, rawName] = m;
  const slot = slotFor(id);
  if (!slot || !keep(id, slot)) continue;
  const name = cleanName(rawName.trim());
  if (/skin|token|trophy/i.test(name)) continue;
  const key = `${slot}:${name.toLowerCase()}`;
  if (seen.has(key)) continue;
  seen.add(key);
  out.push({ id, name, slot });
}

const byKey = new Map(out.map((e) => [`${e.slot}:${e.name.toLowerCase()}`, e]));
const byName = new Map(out.map((e) => [e.name.toLowerCase(), e]));
const unmatched: string[] = [];
for (const seed of ITEM_SEEDS) {
  const names = [
    SEED_TO_GAME[seed.name] ?? seed.name,
    ...(seed.aliases ?? []),
  ].map((n) => n.toLowerCase());
  // item-seeds slots aren't always right (e.g. Mistcaller is an offhand).
  const entry =
    names.map((n) => byKey.get(`${seed.slot}:${n}`)).find(Boolean) ??
    names.map((n) => byName.get(n)).find(Boolean);
  if (!entry) {
    unmatched.push(seed.name);
    continue;
  }
  const extra = [seed.name, ...(seed.aliases ?? [])].filter(
    (a) => a.toLowerCase() !== entry.name.toLowerCase(),
  );
  if (extra.length)
    entry.aliases = [...new Set([...(entry.aliases ?? []), ...extra])];
}
if (unmatched.length) console.warn("regear items not in catalog:", unmatched);

out.sort(
  (a, b) => a.slot.localeCompare(b.slot) || a.name.localeCompare(b.name),
);
fs.writeFileSync("src/lib/albion-items.json", `${JSON.stringify(out)}\n`);
console.log(`wrote ${out.length} items`);

fs.mkdirSync(ICON_DIR, { recursive: true });
const todo = out.filter(
  (e) => !fs.existsSync(path.join(ICON_DIR, `${e.id}.png`)),
);
const failed: string[] = [];

async function download(id: string): Promise<void> {
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const r = await fetch(
        `https://render.albiononline.com/v1/item/${id}.png?size=${ICON_SIZE}`,
        { signal: AbortSignal.timeout(90_000) },
      );
      if (r.ok) {
        fs.writeFileSync(
          path.join(ICON_DIR, `${id}.png`),
          Buffer.from(await r.arrayBuffer()),
        );
        return;
      }
    } catch {
      /* retry */
    }
    await new Promise((ok) => setTimeout(ok, attempt * 2000));
  }
  failed.push(id);
}

const queue = [...todo];
await Promise.all(
  Array.from({ length: 4 }, async () => {
    for (let id = queue.shift(); id; id = queue.shift()) await download(id.id);
  }),
);
console.log(
  `icons: ${todo.length - failed.length} downloaded, ${failed.length} failed`,
);
if (failed.length) console.warn(failed.join("\n"));

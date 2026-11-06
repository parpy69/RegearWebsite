/**
 * Builds `src/lib/albion-items.json` — the image catalog for the comp builder.
 * Source: ao-data/ao-bin-dumps formatted/items.txt (official game dump).
 *
 *   npx tsx scripts/gen-albion-items.mts
 */
import fs from "node:fs";

const SOURCE =
  "https://raw.githubusercontent.com/ao-data/ao-bin-dumps/master/formatted/items.txt";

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

function slotFor(id: string): Slot | null {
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
  return name.replace(/^(Elder's|Grandmaster's|Master's|Expert's|Adept's)\s+/, "");
}

const res = await fetch(SOURCE);
if (!res.ok) throw new Error(`fetch ${res.status}`);
const text = await res.text();

const seen = new Set<string>();
const out: { id: string; name: string; slot: Slot }[] = [];
for (const line of text.split(/\r?\n/)) {
  const m = line.match(/^\s*\d+:\s+(T\d+_[A-Z0-9_]+)\s+:\s+(.+)$/);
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

out.sort((a, b) => a.slot.localeCompare(b.slot) || a.name.localeCompare(b.name));
fs.writeFileSync("src/lib/albion-items.json", `${JSON.stringify(out)}\n`);
console.log(`wrote ${out.length} items`);

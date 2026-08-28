/**
 * Resize/compress brand assets for web. Run: npx tsx scripts/optimize-assets.mts
 */
import { writeFileSync, readFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";

const root = join(process.cwd());
const srcLogo = join(root, "public", "images", "oc-logo.png");
const outLogo = join(root, "public", "images", "oc-logo.png");
const outIcon = join(root, "src", "app", "icon.png");
const outApple = join(root, "public", "images", "oc-logo-icon.png");

async function main() {
  const input = readFileSync(srcLogo);
  console.log("input bytes:", input.length);

  // Header / auth lockup — wide but short display (~280×64 CSS). Keep 2× retina.
  const logo = await sharp(input)
    .resize({ width: 560, height: 160, fit: "inside", withoutEnlargement: true })
    .png({ compressionLevel: 9, palette: true, quality: 80 })
    .toBuffer();
  writeFileSync(outLogo, logo);
  console.log("oc-logo.png:", logo.length);

  // Favicon / app icon — square crop of the left emblem area.
  const meta = await sharp(input).metadata();
  const w = meta.width ?? 1229;
  const h = meta.height ?? 1280;
  const side = Math.min(w, h);
  const icon = await sharp(input)
    .extract({
      left: 0,
      top: Math.max(0, Math.floor((h - side) / 2)),
      width: side,
      height: side,
    })
    .resize(192, 192)
    .png({ compressionLevel: 9, palette: true, quality: 80 })
    .toBuffer();
  mkdirSync(join(root, "src", "app"), { recursive: true });
  writeFileSync(outIcon, icon);
  writeFileSync(outApple, icon);
  console.log("icon.png:", icon.length);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

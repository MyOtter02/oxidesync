import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "../..");
const dmgDir = path.join(__dirname, "..", "src-tauri", "dmg");
const sourcePng = path.join(root, "frontend", "public", "background.png");
const pngPath = path.join(dmgDir, "background.png");

/** Compact installer window (half of the 1280×800 art). */
export const DMG_WIDTH = 640;
export const DMG_HEIGHT = 400;
/** Icon centers on the scaled canvas (from 360,470 / 920,470). */
export const DMG_APP_ICON = { x: 180, y: 235 };
export const DMG_APPS_ICON = { x: 460, y: 235 };

/**
 * Sync + downscale branded DMG background from frontend/public/background.png.
 */
export async function generateDmgBackground() {
  if (!fs.existsSync(sourcePng)) {
    console.warn(
      `DMG background missing at ${sourcePng} — keeping existing dmg/background.png if present.`
    );
    return;
  }

  fs.mkdirSync(dmgDir, { recursive: true });
  await sharp(sourcePng)
    .resize(DMG_WIDTH, DMG_HEIGHT, { fit: "fill" })
    .png()
    .toFile(pngPath);
  console.log(
    `Synced DMG background ${DMG_WIDTH}×${DMG_HEIGHT} ← frontend/public/background.png → ${path.relative(process.cwd(), pngPath)}`
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await generateDmgBackground();
}

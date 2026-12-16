#!/usr/bin/env node
/**
 * Desktop static export → frontend/out-desktop.
 *
 * Next always writes to frontend/out. Desktop and TV previously shared that
 * folder, so `npm run build:desktop` (tauri/npm run dev) wiped the TV UI
 * the Mac serve-tv proxy was still serving — catalog stopped loading on TV.
 *
 * Flow: stash a webOS out (if any) → DESKTOP_BUILD next build → promote to
 * out-desktop → restore TV out.
 */
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  cpSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const frontendDir = join(__dirname, "..");
const outDir = join(frontendDir, "out");
const desktopOut = join(frontendDir, "out-desktop");
const tvStash = join(frontendDir, ".out-tv-stash");

function isWebOsExport(dir) {
  const index = join(dir, "index.html");
  if (!existsSync(index)) return false;
  try {
    const html = readFileSync(index, "utf8");
    // TV builds add webos-tv / keep the TV boot script.
    // Desktop builds inject remove("webos-tv") / delete __OXIDE_TV__.
    if (html.includes('remove("webos-tv")') || html.includes("remove(\\\"webos-tv\\\")")) {
      return false;
    }
    return (
      html.includes('add("webos-tv")') ||
      html.includes("add(\\\"webos-tv\\\")") ||
      html.includes('class="webos-tv') ||
      html.includes(" class=\"webos-tv") ||
      /\bwebos-tv\b/.test(html)
    );
  } catch {
    return false;
  }
}

function stashTvOut() {
  rmSync(tvStash, { recursive: true, force: true });
  if (!existsSync(outDir)) return false;
  if (!isWebOsExport(outDir)) return false;
  renameSync(outDir, tvStash);
  console.log("Stashed TV export → frontend/.out-tv-stash");
  return true;
}

function restoreTvOut() {
  if (!existsSync(tvStash)) return;
  rmSync(outDir, { recursive: true, force: true });
  renameSync(tvStash, outDir);
  console.log("Restored TV export → frontend/out");
}

function promoteDesktopOut() {
  if (!existsSync(outDir)) {
    throw new Error("frontend/out missing after desktop build");
  }
  rmSync(desktopOut, { recursive: true, force: true });
  mkdirSync(dirname(desktopOut), { recursive: true });
  // Prefer rename; fall back to copy+remove across volumes.
  try {
    renameSync(outDir, desktopOut);
  } catch {
    cpSync(outDir, desktopOut, { recursive: true });
    rmSync(outDir, { recursive: true, force: true });
  }
  console.log("Desktop export → frontend/out-desktop");
}

stashTvOut();

spawnSync("node", [join(__dirname, "link-plugin-deps.mjs")], {
  cwd: frontendDir,
  stdio: "inherit",
});

const result = spawnSync(
  process.platform === "win32" ? "npx.cmd" : "npx",
  ["next", "build"],
  {
    cwd: frontendDir,
    stdio: "inherit",
    shell: process.platform === "win32",
    env: {
      ...process.env,
      DESKTOP_BUILD: "1",
    },
  }
);

if (result.status !== 0) {
  restoreTvOut();
  process.exit(result.status ?? 1);
}

try {
  promoteDesktopOut();
} catch (err) {
  console.error(err);
  restoreTvOut();
  process.exit(1);
}

restoreTvOut();

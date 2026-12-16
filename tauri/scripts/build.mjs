import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { syncBundledResources } from "./sync-resources.mjs";
import { generateDmgBackground } from "./generate-dmg-background.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "../..");
const desktop = path.resolve(__dirname, "..");

function run(cmd, args, cwd = root, env = process.env) {
  const isWin = process.platform === "win32";
  const bin = isWin && cmd === "npm" ? "npm.cmd" : cmd;
  const result = spawnSync(bin, args, {
    cwd,
    stdio: "inherit",
    env,
    shell: isWin,
  });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

function readTmdbKey() {
  if (process.env.TMDB_API_KEY?.trim()) return process.env.TMDB_API_KEY.trim();
  if (process.env.NEXT_PUBLIC_TMDB_API_KEY?.trim()) {
    return process.env.NEXT_PUBLIC_TMDB_API_KEY.trim();
  }
  const localPath = path.join(root, "webos", "data", "config.local.json");
  try {
    if (fs.existsSync(localPath)) {
      const json = JSON.parse(fs.readFileSync(localPath, "utf8"));
      if (json.TMDB_API_KEY?.trim()) return json.TMDB_API_KEY.trim();
    }
  } catch {
    /* ignore */
  }
  return "";
}

process.env.CARGO_TARGET_DIR = path.join(root, "backend", "target");

const tmdbForBuild = readTmdbKey();
console.log("Building desktop frontend (static export, Solo desktop UI)...");
run("npm", ["run", "build:desktop"], path.join(root, "frontend"), {
  ...process.env,
  ...(tmdbForBuild
    ? {
        TMDB_API_KEY: tmdbForBuild,
        NEXT_PUBLIC_TMDB_API_KEY: tmdbForBuild,
      }
    : {}),
});

syncBundledResources();

if (process.platform === "darwin") {
  console.log("Generating DMG installer background...");
  await generateDmgBackground();
}

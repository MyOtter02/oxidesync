import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { syncBundledResources } from "./sync-resources.mjs";
import { generateDmgBackground } from "./generate-dmg-background.mjs";
import {
  ensureLocalTmdbConfig,
  readTmdbKey,
  tmdbBuildEnv,
} from "../../scripts/tmdb-key.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "../..");
const desktop = path.resolve(__dirname, "..");
const withTauri = process.argv.includes("--with-tauri");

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

const tmdbKey = readTmdbKey({ required: true });
ensureLocalTmdbConfig(tmdbKey);
const tmdbEnv = tmdbBuildEnv(tmdbKey);
Object.assign(process.env, tmdbEnv);

process.env.CARGO_TARGET_DIR = path.join(root, "backend", "target");

console.log("TMDB key present — baking into frontend + desktop/TV bundles.");
console.log("Building desktop frontend (static export, Solo desktop UI)...");
run("npm", ["run", "build:desktop"], path.join(root, "frontend"), {
  ...process.env,
  ...tmdbEnv,
});

syncBundledResources();

if (process.platform === "darwin") {
  console.log("Generating DMG installer background...");
  await generateDmgBackground();
}

if (withTauri) {
  console.log("Building Tauri app (TMDB baked at compile time)...");
  run("npm", ["exec", "--", "@tauri-apps/cli", "build"], desktop, {
    ...process.env,
    ...tmdbEnv,
    CARGO_TARGET_DIR: process.env.CARGO_TARGET_DIR,
  });
}

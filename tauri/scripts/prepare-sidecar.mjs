import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "../..");
const desktop = path.resolve(__dirname, "..");
const tauriDir = path.join(desktop, "src-tauri");

function run(cmd, args, cwd = root) {
  const result = spawnSync(cmd, args, { cwd, stdio: "inherit", env: process.env });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

function targetTriple() {
  const out = spawnSync("rustc", ["-Vv"], { encoding: "utf8" });
  const host = out.stdout.match(/^host: (.+)$/m)?.[1]?.trim();
  if (!host) {
    console.error("Could not detect Rust host triple");
    process.exit(1);
  }
  return host;
}

console.log("Building Oxidesync backend (release)...");
run("cargo", ["build", "--release"], path.join(root, "backend"));

const triple = targetTriple();
const binDir = path.join(tauriDir, "binaries");
fs.mkdirSync(binDir, { recursive: true });

const src = path.join(root, "backend", "target", "release", "watchparty-backend");
const dest = path.join(binDir, `watchparty-backend-${triple}`);

if (!fs.existsSync(src)) {
  console.error(`Missing backend binary: ${src}`);
  process.exit(1);
}

fs.copyFileSync(src, dest);
fs.chmodSync(dest, 0o755);
console.log(`Sidecar ready: ${dest}`);

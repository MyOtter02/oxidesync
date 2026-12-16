import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { generateDmgBackground } from "./generate-dmg-background.mjs";
import {
  ensureLocalTmdbConfig,
  readTmdbKey,
  tmdbBuildEnv,
} from "../../scripts/tmdb-key.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const desktop = path.resolve(__dirname, "..");
const root = path.resolve(desktop, "..");
const tauriDir = path.join(desktop, "src-tauri");
const cargoTarget =
  process.env.CARGO_TARGET_DIR || path.join(root, "backend", "target");
process.env.CARGO_TARGET_DIR = cargoTarget;
const bundleDir = path.join(cargoTarget, "release", "bundle");
const distDir = path.join(desktop, "dist");
const dmgSettings = path.join(desktop, "dmg", "settings.py");
const dmgVenv = path.join(desktop, ".venv-dmg");

const distOnly = process.argv.includes("--dist-only");
/** TV IPK bundled into the DMG: `light` (hosted shell) or `default` (full offline). */
function resolveTvIpkVariant() {
  const idx = process.argv.indexOf("--tv-ipk");
  if (idx >= 0 && process.argv[idx + 1]) {
    const v = String(process.argv[idx + 1]).trim().toLowerCase();
    if (v === "light" || v === "default") return v;
  }
  const env = (process.env.OXIDESYNC_TV_IPK || "").trim().toLowerCase();
  if (env === "light" || env === "default") return env;
  return "light";
}
const tvIpkVariant = resolveTvIpkVariant();

function buildTvIpk(variant) {
  const webos = path.join(root, "webos");
  console.log(
    variant === "default"
      ? "▶ Building OxideSolo DEFAULT (full offline) IPK…"
      : "▶ Building OxideSolo LIGHT (hosted) IPK…"
  );
  run(
    "npm",
    ["run", variant === "default" ? "build:default" : "build:light"],
    webos
  );
}

if (process.platform !== "darwin") {
  console.error("npm run package kræver macOS (.app / .dmg).");
  process.exit(1);
}

function run(cmd, args, cwd = desktop, env = process.env) {
  const result = spawnSync(cmd, args, {
    cwd,
    stdio: "inherit",
    env: { ...env, CARGO_TARGET_DIR: cargoTarget },
  });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

function readConfig() {
  const conf = JSON.parse(
    fs.readFileSync(path.join(tauriDir, "tauri.conf.json"), "utf8")
  );
  return {
    name: conf.productName ?? "Oxidesync",
    version: conf.version ?? "0.0.0",
  };
}

function findInDir(dir, ext) {
  if (!fs.existsSync(dir)) return null;
  return fs.readdirSync(dir).find((name) => name.endsWith(ext)) ?? null;
}

function resolveBuiltApp() {
  const macosDir = path.join(bundleDir, "macos");
  const appFile = findInDir(macosDir, ".app");
  if (appFile) return path.join(macosDir, appFile);

  const alt = path.join(
    desktop,
    "src-tauri",
    "target",
    "release",
    "bundle",
    "macos"
  );
  const altFile = findInDir(alt, ".app");
  if (altFile) return path.join(alt, altFile);

  return null;
}

function findPython() {
  for (const candidate of [
    "/opt/homebrew/bin/python3.13",
    "/opt/homebrew/bin/python3.12",
    "/usr/bin/python3",
    "python3",
  ]) {
    const r = spawnSync(candidate, ["--version"], { encoding: "utf8" });
    if (r.status === 0) return candidate;
  }
  return null;
}

function ensureDmgbuild() {
  const dmgbuildBin = path.join(dmgVenv, "bin", "dmgbuild");
  if (fs.existsSync(dmgbuildBin)) return dmgbuildBin;

  const py = findPython();
  if (!py) {
    console.error("Python 3 mangler (brugt til dmgbuild / DMG-layout).");
    process.exit(1);
  }

  console.log("▶ Installerer dmgbuild (tauri/.venv-dmg)...");
  run(py, ["-m", "venv", dmgVenv]);
  const pip = path.join(dmgVenv, "bin", "pip");
  run(pip, ["install", "-q", "dmgbuild>=1.6.7"]);
  if (!fs.existsSync(dmgbuildBin)) {
    console.error("dmgbuild blev ikke installeret korrekt.");
    process.exit(1);
  }
  return dmgbuildBin;
}

/**
 * Build branded DMG with dmgbuild (Tahoe-safe .DS_Store / background alias).
 * Tauri only produces the .app; tauri/ owns the installer image.
 */
async function buildBrandedDmg(appPath) {
  const { name, version } = readConfig();
  await generateDmgBackground();

  const backgroundPath = path.join(tauriDir, "dmg", "background.png");
  if (!fs.existsSync(backgroundPath)) {
    console.error(`Missing DMG background: ${backgroundPath}`);
    process.exit(1);
  }
  if (!fs.existsSync(dmgSettings)) {
    console.error(`Missing dmgbuild settings: ${dmgSettings}`);
    process.exit(1);
  }

  const dmgOutDir = path.join(bundleDir, "dmg");
  fs.mkdirSync(dmgOutDir, { recursive: true });
  for (const f of fs.readdirSync(dmgOutDir)) {
    if (f.endsWith(".dmg")) fs.rmSync(path.join(dmgOutDir, f), { force: true });
  }

  const outDmg = path.join(dmgOutDir, `${name}_${version}_aarch64.dmg`);
  const dmgbuildBin = ensureDmgbuild();

  console.log("▶ Building branded DMG via dmgbuild (Tauri .app + custom layout)...");
  console.log(`  app: ${appPath}`);
  console.log(`  bg:  ${backgroundPath}`);
  console.log(`  out: ${outDmg}`);

  run(dmgbuildBin, [
    "-s",
    dmgSettings,
    `-Dapp=${appPath}`,
    `-Dbackground=${backgroundPath}`,
    name,
    outDmg,
  ]);

  if (!fs.existsSync(outDmg)) {
    console.error("dmgbuild did not produce a DMG.");
    process.exit(1);
  }
  return outDmg;
}

function createSharePackage() {
  const { name, version } = readConfig();
  const appPath = resolveBuiltApp();
  const dmgDir = path.join(bundleDir, "dmg");
  const dmgFile = findInDir(dmgDir, ".dmg");

  if (!appPath && !dmgFile) {
    console.error(
      "Ingen .app eller .dmg fundet — kør uden --dist-only først, eller kør npm run package."
    );
    process.exit(1);
  }

  const slug = `${name.replace(/\s+/g, "")}-${version}-macOS`;
  fs.rmSync(distDir, { recursive: true, force: true });
  fs.mkdirSync(distDir, { recursive: true });

  const outputs = [];

  if (dmgFile) {
    const dest = path.join(distDir, `${slug}.dmg`);
    fs.copyFileSync(path.join(dmgDir, dmgFile), dest);
    outputs.push(dest);
  }

  if (appPath) {
    const zipDest = path.join(distDir, `${slug}.zip`);
    const zipResult = spawnSync(
      "ditto",
      ["-c", "-k", "--sequesterRsrc", "--keepParent", appPath, zipDest],
      { stdio: "inherit" }
    );
    if (zipResult.status !== 0) {
      console.error("Kunne ikke oprette ZIP — tjek at ditto er tilgængelig.");
      process.exit(zipResult.status ?? 1);
    }
    outputs.push(zipDest);
  }

  const installNotes = `# ${name} ${version}

Send .dmg (anbefalet) eller .zip til modtagerens Mac.

## Installér

1. Åbn DMG'en
2. Træk **Oxidesync** over på **Applications**
3. Åbn Oxidesync fra Programmer

Signed / notarized builds open with a normal double-click. Until Developer ID
notarization is enabled, macOS may ask you to allow the app under Privacy & Security.

## ZIP

Udpak, træk ${name}.app til Programmer, og åbn den derfra.

## Watch party

1. Opret gratis konto på https://ngrok.com
2. Indsæt authtoken i appen før du opretter et rum
3. Del ngrok-linket med gæster — video kører stadig lokalt på din Mac
`;

  fs.writeFileSync(path.join(distDir, "INSTALL.txt"), installNotes, "utf8");
  outputs.push(path.join(distDir, "INSTALL.txt"));

  console.log("");
  console.log("✓ Klar til at sende (tauri/dist/):");
  for (const file of outputs) {
    console.log(`  ${file}`);
  }
  console.log("");
  console.log(
    "  Send .dmg eller .zip til modtagerens Mac (AirDrop, e-mail, cloud)."
  );
}

function ensureDeps() {
  const cliBin = path.join(desktop, "node_modules", ".bin", "tauri");
  if (fs.existsSync(cliBin)) return;
  console.log("▶ Installerer desktop dependencies...");
  run("npm", ["install"]);
}

function tauriBin() {
  const local = path.join(desktop, "node_modules", ".bin", "tauri");
  if (fs.existsSync(local)) return local;
  throw new Error(
    "Tauri CLI mangler. Kør `npm install` i tauri/ (pakken @tauri-apps/cli)."
  );
}

function listSigningIdentities() {
  const r = spawnSync(
    "security",
    ["find-identity", "-v", "-p", "codesigning"],
    { encoding: "utf8" }
  );
  if (r.status !== 0) return [];
  return String(r.stdout || "")
    .split("\n")
    .map((line) => {
      const m = line.match(/"([^"]+)"/);
      return m ? m[1] : null;
    })
    .filter(Boolean);
}

/** Prefer Developer ID (distribution). Apple Development only works on enrolled Macs. */
function resolveSigningIdentity() {
  if (process.env.APPLE_SIGNING_IDENTITY?.trim()) {
    return process.env.APPLE_SIGNING_IDENTITY.trim();
  }
  const ids = listSigningIdentities();
  const developerId = ids.find((id) => id.startsWith("Developer ID Application:"));
  if (developerId) return developerId;
  return null;
}

function signMacApp(appPath) {
  const entitlements = path.join(tauriDir, "entitlements.plist");
  const identity = resolveSigningIdentity();
  const signAs = identity || "-";
  console.log(
    identity
      ? `▶ Codesigning with ${identity}`
      : "▶ Ad-hoc codesign (no Developer ID in Keychain — Gatekeeper will warn on other Macs)"
  );
  const args = [
    "--force",
    "--deep",
    "--timestamp",
    "--options",
    "runtime",
    "--sign",
    signAs,
  ];
  if (fs.existsSync(entitlements)) {
    args.push("--entitlements", entitlements);
  }
  args.push(appPath);
  const result = spawnSync("codesign", args, { stdio: "inherit" });
  if (result.status !== 0) {
    console.warn("codesign failed — continuing with unsigned/ad-hoc app");
    return false;
  }
  spawnSync("codesign", ["--verify", "--deep", "--strict", appPath], {
    stdio: "inherit",
  });
  if (!identity) {
    console.log("");
    console.log(
      "  Tip: set Developer ID signing + notarization for clean installs:"
    );
    console.log(
      "  export APPLE_SIGNING_IDENTITY='Developer ID Application: …'"
    );
    console.log(
      "  export APPLE_ID=… APPLE_PASSWORD=… APPLE_TEAM_ID=…"
    );
    console.log("");
  }
  return Boolean(identity);
}

if (!distOnly) {
  const tmdbKey = readTmdbKey({ required: true });
  ensureLocalTmdbConfig(tmdbKey);
  const tmdbEnv = tmdbBuildEnv(tmdbKey);
  Object.assign(process.env, tmdbEnv);

  ensureDeps();
  buildTvIpk(tvIpkVariant);
  console.log(`▶ Bygger Oxidesync (Tauri .app) · TV IPK=${tvIpkVariant}...`);
  run("node", ["scripts/build.mjs"], desktop, {
    ...process.env,
    ...tmdbEnv,
    OXIDESYNC_TV_IPK: tvIpkVariant,
  });
  // Pass signing identity to Tauri when available (Developer ID / env).
  const identity = resolveSigningIdentity();
  const tauriEnv = {
    ...process.env,
    ...tmdbEnv,
    ...(identity ? { APPLE_SIGNING_IDENTITY: identity } : {}),
  };
  // Tauri builds .app only; branded DMG is owned by tauri/ (dmgbuild).
  run(tauriBin(), ["build", "--bundles", "app"], desktop, tauriEnv);

  const appPath = resolveBuiltApp();
  if (!appPath) {
    console.error("Tauri .app mangler efter build.");
    process.exit(1);
  }
  signMacApp(appPath);
  await buildBrandedDmg(appPath);
}

console.log("▶ Opretter delingspakke...");
createSharePackage();

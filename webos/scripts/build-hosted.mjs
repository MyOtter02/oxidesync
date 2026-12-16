#!/usr/bin/env node
/**
 * Thin LG launcher that opens the Mac-hosted OxideSolo UI.
 *
 * The TV package is only a discover + redirect shell (ES5-safe for older webOS).
 * Catalog + streams always run from http://<Mac>:3005.
 * Remembers multiple Mac “devices” (enheder). On launch it probes saved
 * devices and opens the first that is online. If none respond, the user
 * adds a new device IP from Oxidesync LG TV setup.
 */
import { execSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildDeviceLauncherHtml } from "./device-launcher.mjs";
import { networkInterfaces } from "node:os";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, "../..");
const webosDir = join(root, "webos");
const outDir = join(webosDir, "dist");
const appDir = join(outDir, "app");
const localCliBin = join(webosDir, "tools/node_modules/.bin");
const VERSION = "0.6.41";
const PROXY_PORT = 3005;
const IP_PREFIX = "192.168.1.";

function isHomeLanIp(ip) {
  const s = String(ip || "");
  if (s.startsWith("192.168.") || /^10\./.test(s)) return true;
  const m = s.match(/^172\.(\d+)\./);
  if (m) {
    const n = Number(m[1]);
    return n >= 16 && n <= 31;
  }
  return false;
}

function listHomeLanIps() {
  const found = [];
  try {
    const nets = networkInterfaces();
    for (const entries of Object.values(nets)) {
      for (const net of entries || []) {
        const family = net.family === "IPv4" || net.family === 4;
        if (family && !net.internal && isHomeLanIp(net.address)) {
          found.push(net.address);
        }
      }
    }
  } catch {
    /* ignore */
  }
  return found;
}

function detectLanIp() {
  const live = listHomeLanIps();
  let preferred = null;
  try {
    const localPath = join(webosDir, "data", "config.local.json");
    if (existsSync(localPath)) {
      const json = JSON.parse(readFileSync(localPath, "utf8"));
      const origin = String(json.HOSTED_ORIGIN || "").trim();
      const m = origin.match(/^https?:\/\/([^/:]+)/i);
      if (m && m[1] && isHomeLanIp(m[1]) && live.includes(m[1])) {
        preferred = m[1];
      }
    }
  } catch {
    /* ignore */
  }
  if (preferred) return preferred;
  if (live[0]) return live[0];
  return process.env.TV_HOST || null;
}

function readHostedOrigin() {
  if (process.env.HOSTED_ORIGIN?.trim()) {
    return process.env.HOSTED_ORIGIN.trim().replace(/\/$/, "");
  }
  const ip = detectLanIp();
  if (!ip) {
    throw new Error(
      "Could not detect LAN IP. Set HOSTED_ORIGIN in webos/data/config.local.json."
    );
  }
  return `http://${ip}:${PROXY_PORT}`;
}

function ensureIcons() {
  const iconSrc =
    [
      join(root, "tauri/src-tauri/icons/128x128.png"),
      join(root, "frontend/public/oxidelogo2.png"),
      join(root, "frontend/public/oxidelogo.png"),
    ].find((p) => existsSync(p)) || null;
  if (!iconSrc) throw new Error("No icon source found for webOS package");
  copyFileSync(iconSrc, join(appDir, "icon.png"));
  copyFileSync(iconSrc, join(appDir, "largeIcon.png"));
  const wordmarkSrc =
    [
      join(root, "frontend/public/oxidesync-wordmark.png"),
      join(root, "frontend/out/oxidesync-wordmark.png"),
    ].find((p) => existsSync(p)) || null;
  if (wordmarkSrc) {
    copyFileSync(wordmarkSrc, join(appDir, "oxidesync-wordmark.png"));
  }
}

const origin = readHostedOrigin();
/** Lite ES5 home — works on webOS 4 Chromium; Next /solo blanks on older TVs. */
const homePath = "/tv/home";
const homeTarget = `${origin}${homePath}`;
const seedHosts = Array.from(
  new Set([
    (() => {
      try {
        return new URL(origin).hostname;
      } catch {
        return null;
      }
    })(),
    ...listHomeLanIps(),
  ].filter(Boolean))
);

const lightDir = join(outDir, "light");

console.log(`Building OxideSolo LIGHT launcher (discover Mac :${PROXY_PORT})`);
console.log(`  Home: ${homeTarget}`);
console.log(`  Seed hosts: ${seedHosts.join(", ") || "(none)"}`);

// Keep dist/default (full IPK) if present — only refresh light + app shell.
rmSync(appDir, { recursive: true, force: true });
rmSync(lightDir, { recursive: true, force: true });
mkdirSync(appDir, { recursive: true });
mkdirSync(lightDir, { recursive: true });

const appinfo = {
  id: "com.oxidesync.solo",
  version: VERSION,
  vendor: "Oxidesync",
  type: "web",
  main: "index.html",
  title: "OxideSolo",
  icon: "icon.png",
  largeIcon: "largeIcon.png",
  bgColor: "#0b0d12",
  iconColor: "#111111",
  splashColor: "#0b0d12",
  disableBackHistoryAPI: false,
  resolution: "1920x1080",
  requiredACG: [],
  requiredPermissions: ["time.query", "activity.operation", "network.connected"],
  appDescription: "OxideSolo TV launcher (hosted UI on Mac :3005)",
};

writeFileSync(join(appDir, "appinfo.json"), JSON.stringify(appinfo, null, 2));
ensureIcons();

writeFileSync(
  join(appDir, "index.html"),
  buildDeviceLauncherHtml({
    proxyPort: PROXY_PORT,
    packagedHome: false,
  })
);

writeFileSync(
  join(lightDir, "README.txt"),
  `OxideSolo LIGHT (hosted launcher)
=================================
Thin TV shell. Catalog + streams run on Mac :${PROXY_PORT} (seed: ${origin}).

Build default (full offline) separately:
  npm run build:default
`
);
writeFileSync(join(lightDir, "VARIANT"), "light\n");

const env = {
  ...process.env,
  PATH: existsSync(localCliBin)
    ? `${localCliBin}:${process.env.PATH || ""}`
    : process.env.PATH,
};

try {
  execSync(`ares-package "${appDir}" -o "${lightDir}" -n`, {
    stdio: "inherit",
    env,
  });
  const ipkName = `com.oxidesync.solo_${VERSION}_all.ipk`;
  const lightIpk = join(lightDir, ipkName);
  if (existsSync(lightIpk)) {
    // Also expose at dist root for older tooling / sync.
    copyFileSync(lightIpk, join(outDir, ipkName));
    writeFileSync(join(outDir, "VARIANT"), "light\n");
  }
  console.log("\nDone (light).");
  console.log(`  IPK: ${lightDir}/${ipkName}`);
  console.log(`  Also: ${outDir}/${ipkName}`);
} catch {
  console.log("\nApp folder ready at webos/dist/app");
}

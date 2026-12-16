#!/usr/bin/env node
/**
 * Build OxideSolo for LG webOS TV.
 *
 * 1. Reads TMDB key from webos/data/config.local.json (or env)
 * 2. Static-exports the Next.js frontend with WEBOS flags
 * 3. Copies export + appinfo/icons into webos/dist/app
 * 4. Rewrites absolute /_next paths for file:// packaging
 * 5. Optionally runs `ares-package` if CLI is installed
 */
import { execSync } from "node:child_process";
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { networkInterfaces } from "node:os";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { buildDeviceLauncherHtml } from "./device-launcher.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, "../..");
const webosDir = join(root, "webos");
const frontendDir = join(root, "frontend");
const outDir = join(webosDir, "dist");
const appDir = join(outDir, "app");
const exportDir = join(frontendDir, "out");
const localCliBin = join(webosDir, "tools/node_modules/.bin");

function readLocalConfig() {
  const localPath = join(webosDir, "data", "config.local.json");
  if (!existsSync(localPath)) return {};
  try {
    return JSON.parse(readFileSync(localPath, "utf8"));
  } catch {
    return {};
  }
}

function readTmdbKey() {
  if (process.env.TMDB_API_KEY?.trim()) return process.env.TMDB_API_KEY.trim();
  if (process.env.NEXT_PUBLIC_TMDB_API_KEY?.trim()) {
    return process.env.NEXT_PUBLIC_TMDB_API_KEY.trim();
  }
  const json = readLocalConfig();
  if (json.TMDB_API_KEY?.trim()) return json.TMDB_API_KEY.trim();
  throw new Error(
    "Missing TMDB API key. Set TMDB_API_KEY or create webos/data/config.local.json (see data/config.example.json)."
  );
}

function isHomeLanHost(host) {
  const s = String(host || "");
  if (s.startsWith("192.168.") || /^10\./.test(s)) return true;
  const m = s.match(/^172\.(\d+)\./);
  if (m) {
    const n = Number(m[1]);
    return n >= 16 && n <= 31;
  }
  return false;
}

function listHomeLanHosts() {
  const hosts = [];
  try {
    for (const entries of Object.values(networkInterfaces() || {})) {
      for (const net of entries || []) {
        const family = net.family === "IPv4" || net.family === 4;
        if (family && !net.internal && isHomeLanHost(net.address)) {
          hosts.push(net.address);
        }
      }
    }
  } catch {
    /* ignore */
  }
  return hosts;
}

function readTvOrigin() {
  const live = listHomeLanHosts();
  const candidates = [
    process.env.NEXT_PUBLIC_TV_ORIGIN?.trim(),
    process.env.HOSTED_ORIGIN?.trim(),
    readLocalConfig().HOSTED_ORIGIN?.trim(),
  ].filter(Boolean);
  for (const raw of candidates) {
    const origin = String(raw).replace(/\/$/, "");
    try {
      const host = new URL(origin).hostname;
      // Only trust a configured origin if that host is still on this Mac.
      if (isHomeLanHost(host) && live.includes(host)) return origin;
    } catch {
      /* ignore */
    }
  }
  if (live[0]) return `http://${live[0]}:3005`;
  return "";
}

function run(cmd, opts = {}) {
  console.log(`\n> ${cmd}`);
  // Always inherit process.env — ares needs HOME for ~/.ssh; a bare `{...opts.env}`
  // drops it and crashes novacom under Node 20+.
  const env = { ...process.env, ...opts.env };
  if (existsSync(localCliBin)) {
    env.PATH = `${localCliBin}${sep === "\\" ? ";" : ":"}${env.PATH || ""}`;
  }
  execSync(cmd, { stdio: "inherit", cwd: opts.cwd || root, env });
}

function ensureIcons() {
  const iconSrc =
    [
      join(root, "tauri/src-tauri/icons/128x128.png"),
      join(frontendDir, "public/oxidelogo2.png"),
      join(frontendDir, "public/oxidelogo.png"),
    ].find((p) => existsSync(p)) || null;

  if (!iconSrc) {
    throw new Error("No icon source found for webOS package");
  }

  copyFileSync(iconSrc, join(appDir, "icon.png"));
  copyFileSync(iconSrc, join(appDir, "largeIcon.png"));
}

function walkFiles(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) walkFiles(full, out);
    else out.push(full);
  }
  return out;
}

function depthOfHtml(filePath) {
  const rel = relative(appDir, dirname(filePath));
  if (!rel || rel === ".") return 0;
  return rel.split(/[/\\]/).filter(Boolean).length;
}

function injectAppRootBoot(html, depth) {
  if (html.includes("oxidesync-webos-base")) return html;
  const boot = `<script id="oxidesync-webos-base">
(function(){
  try {
    var depth = ${depth};
    var href = location.href.split(/[?#]/)[0];
    if (/\\/[^/]+\\.html$/i.test(href)) href = href.replace(/\\/[^/]+$/, "/");
    else if (!/\\/$/.test(href)) href += "/";
    for (var i = 0; i < depth; i++) href = href.replace(/\\/[^/]+\\/$/, "/");
    window.__OXIDE_APP_ROOT__ = href;
    var b = document.createElement("base");
    b.href = href;
    document.head.insertBefore(b, document.head.firstChild);
  } catch (e) {}
})();
</script>`;
  return html.replace(/<head([^>]*)>/i, `<head$1>${boot}`);
}

/** Make root-absolute asset URLs base-relative so <base href> resolves them. */
function rewriteAbsoluteAssets(text) {
  return text
    .replaceAll('"/_next/', '"_next/')
    .replaceAll("'/_next/", "'_next/")
    .replaceAll("(/_next/", "(_next/")
    .replaceAll('"/oxidelogo', '"oxidelogo')
    .replaceAll('"/oxidesync-wordmark', '"oxidesync-wordmark')
    .replaceAll("'/oxidesync-wordmark", "'oxidesync-wordmark")
    .replaceAll('"/fullLogo', '"fullLogo')
    .replaceAll('"/openinglogo', '"openinglogo')
    .replaceAll('"/startup', '"startup')
    .replaceAll('"/transparentbg', '"transparentbg')
    .replaceAll('"/twitterBanner', '"twitterBanner');
}

function patchWebOsPackage() {
  console.log("\nPatching package for webOS file:// asset loading…");

  for (const file of walkFiles(appDir)) {
    if (!file.endsWith(".html")) continue;
    const depth = depthOfHtml(file);
    let html = readFileSync(file, "utf8");
    html = injectAppRootBoot(html, depth);
    html = rewriteAbsoluteAssets(html);
    writeFileSync(file, html);
  }

  for (const file of walkFiles(join(appDir, "_next"))) {
    if (!/\.(js|css|txt)$/.test(file)) continue;
    let text = readFileSync(file, "utf8");
    const next = rewriteAbsoluteAssets(text);
    // Webpack publicPath must be base-relative (no leading slash).
    const patched = next.replaceAll('r.p="/_next/"', 'r.p="_next/"');
    if (patched !== text) writeFileSync(file, patched);
  }
}

const defaultDir = join(outDir, "default");
const tmdbKey = readTmdbKey();
const tvOrigin = readTvOrigin();
console.log("Building OxideSolo DEFAULT (full offline) webOS package…");
if (tvOrigin) console.log(`  TV Mac origin: ${tvOrigin}`);
else console.warn("  Warning: no HOSTED_ORIGIN — stream Mac proxy unavailable offline");

// Keep dist/light if present — only refresh default + app shell.
rmSync(appDir, { recursive: true, force: true });
rmSync(defaultDir, { recursive: true, force: true });
mkdirSync(appDir, { recursive: true });
mkdirSync(defaultDir, { recursive: true });

run("npm install", { cwd: frontendDir });

const env = {
  ...process.env,
  WEBOS_BUILD: "1",
  NEXT_PUBLIC_WEBOS: "1",
  NEXT_PUBLIC_TMDB_CLIENT: "1",
  NEXT_PUBLIC_TMDB_API_KEY: tmdbKey,
  NEXT_PUBLIC_APP_NAME: "OxideSolo",
  NEXT_PUBLIC_API_URL: "",
  NEXT_PUBLIC_WS_URL: "",
  ...(tvOrigin ? { NEXT_PUBLIC_TV_ORIGIN: tvOrigin } : {}),
};

run("npx next build", { cwd: frontendDir, env });

if (!existsSync(exportDir)) {
  throw new Error("Frontend export missing (frontend/out). Build failed?");
}

cpSync(exportDir, appDir, { recursive: true });
copyFileSync(join(webosDir, "appinfo.json"), join(appDir, "appinfo.json"));
ensureIcons();
patchWebOsPackage();

// Entry is the same Add device keypad as light; Solo UI stays at solo/index.html.
writeFileSync(
  join(appDir, "index.html"),
  buildDeviceLauncherHtml({
    proxyPort: 3005,
    packagedHome: true,
  })
);

writeFileSync(
  join(defaultDir, "README.txt"),
  `OxideSolo DEFAULT (full offline + Add device)
=============================================
Full Next.js UI in the IPK, with the Add device / IP keypad launcher as entry
(same flow as light). After CONNECT, opens packaged solo/index.html and uses
the saved Mac origin for streams.

Install:
1. Developer Mode + Key Server on LG TV
2. ares-install --device <name> ./webos/dist/default/com.oxidesync.solo_*_all.ipk
`
);
writeFileSync(join(defaultDir, "VARIANT"), "default\n");

let packaged = false;
try {
  execSync("ares-package --version", {
    stdio: "ignore",
    env: {
      ...process.env,
      PATH: existsSync(localCliBin)
        ? `${localCliBin}:${process.env.PATH || ""}`
        : process.env.PATH,
    },
  });
  run(`ares-package "${appDir}" -o "${defaultDir}" -n`);
  packaged = true;
  // Copy newest default IPK to dist root only if no light IPK owns the root name.
  const lightMarker = join(outDir, "light", "VARIANT");
  if (!existsSync(lightMarker)) {
    for (const name of readdirSync(defaultDir)) {
      if (!name.endsWith(".ipk")) continue;
      copyFileSync(join(defaultDir, name), join(outDir, name));
      writeFileSync(join(outDir, "VARIANT"), "default\n");
    }
  }
} catch {
  console.log(
    "\n(ares-package not found — app folder is ready at webos/dist/app)\n"
  );
}

console.log("\nDone (default).");
console.log(`  App: ${appDir}`);
if (packaged) console.log(`  IPK: ${defaultDir}/*.ipk`);

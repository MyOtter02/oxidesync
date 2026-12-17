import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  ensureLocalTmdbConfig,
  readTmdbKey,
} from "../../scripts/tmdb-key.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "../..");
const tauriDir = path.join(__dirname, "..", "src-tauri");

function copyIfExists(src, dest) {
  if (!fs.existsSync(src)) return false;
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.cpSync(src, dest, { recursive: true });
  return true;
}

function copyFile(src, dest) {
  if (!fs.existsSync(src)) return false;
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
  return true;
}

/**
 * Bundle TV proxy scripts + deps into the .app so a DMG install does not need
 * the oxidesync git checkout for "Start TV proxy".
 */
function syncTvRoot() {
  const destRoot = path.join(tauriDir, "resources", "tv-root");
  fs.rmSync(destRoot, { recursive: true, force: true });
  fs.mkdirSync(destRoot, { recursive: true });

  const scripts = [
    "serve-tv.mjs",
    "tv-lite-home.mjs",
    "resolve-stream-embed.mjs",
    "stream-capture-relay.mjs",
    "egress.mjs",
  ];
  for (const name of scripts) {
    const src = path.join(root, "webos", "scripts", name);
    if (!copyFile(src, path.join(destRoot, "webos", "scripts", name))) {
      console.warn(`  skip missing script: ${name}`);
    }
  }

  copyFile(
    path.join(root, "webos", "package.json"),
    path.join(destRoot, "webos", "package.json")
  );
  copyFile(
    path.join(root, "webos", "package-lock.json"),
    path.join(destRoot, "webos", "package-lock.json")
  );

  // Playwright-core / socks / undici — required by serve-tv imports.
  const nm = path.join(root, "webos", "node_modules");
  if (fs.existsSync(nm)) {
    copyIfExists(nm, path.join(destRoot, "webos", "node_modules"));
  } else {
    console.warn(
      "  webos/node_modules missing — run npm install in webos/ before package"
    );
  }

  // Optional Next TV export; lite /tv/home works without it.
  const tvOut = path.join(root, "frontend", "out");
  if (fs.existsSync(tvOut)) {
    const index = path.join(tvOut, "index.html");
    let html = "";
    try {
      html = fs.readFileSync(index, "utf8");
    } catch {
      /* ignore */
    }
    const isDesktop =
      html.includes('remove("webos-tv")') ||
      html.includes("delete window.__OXIDE_TV__");
    if (!isDesktop) {
      copyIfExists(tvOut, path.join(destRoot, "frontend", "out"));
    } else {
      console.warn("  frontend/out looks like desktop export — not bundling for TV");
    }
  }

  // Stream resolve plugin catalog (needed for /tv/watch providers).
  copyIfExists(
    path.join(root, "plugins", "catalog"),
    path.join(destRoot, "plugins", "catalog")
  );
  copyFile(
    path.join(root, "plugins", "registry.json"),
    path.join(destRoot, "plugins", "registry.json")
  );
  copyIfExists(
    path.join(root, "plugins", "marketplace.json"),
    path.join(destRoot, "plugins", "marketplace.json")
  );

  // Writable data dir + baked TMDB key for packaged installs (OOTB catalog).
  fs.mkdirSync(path.join(destRoot, "webos", "data"), { recursive: true });
  copyFile(
    path.join(root, "webos", "data", "config.example.json"),
    path.join(destRoot, "webos", "data", "config.example.json")
  );
  const tmdbKey = readTmdbKey({ required: false });
  if (tmdbKey) {
    const localCfg = ensureLocalTmdbConfig(tmdbKey);
    copyFile(localCfg, path.join(destRoot, "webos", "data", "config.local.json"));
    console.log("  + webos/data/config.local.json (TMDB key baked for installers)");
  } else {
    console.warn(
      "  ! No TMDB key — set TMDB_API_KEY or webos/data/config.local.json before release builds"
    );
  }

  // webOS CLI (@webos-tools/cli) — required for pair/install on fresh Macs.
  // Must ship in the DMG; users should not need “Install webOS CLI”.
  const toolsSrc = path.join(root, "webos", "tools");
  const toolsNm = path.join(toolsSrc, "node_modules", "@webos-tools", "cli");
  if (!fs.existsSync(toolsNm)) {
    console.warn(
      "  webos/tools CLI missing — run: cd webos/tools && npm install"
    );
  } else {
    copyFile(
      path.join(toolsSrc, "package.json"),
      path.join(destRoot, "webos", "tools", "package.json")
    );
    copyFile(
      path.join(toolsSrc, "package-lock.json"),
      path.join(destRoot, "webos", "tools", "package-lock.json")
    );
    // Keep symlinks (npm .bin). Flattening breaks `require('async')` etc.
    fs.cpSync(path.join(toolsSrc, "node_modules"), path.join(destRoot, "webos", "tools", "node_modules"), {
      recursive: true,
      dereference: false,
    });
    console.log("  + webos/tools (@webos-tools/cli)");
  }

  // TV IPKs: light (hosted) + default (full). Prefer both when present.
  const distSrc = path.join(root, "webos", "dist");
  if (fs.existsSync(distSrc)) {
    const destDist = path.join(destRoot, "webos", "dist");
    fs.mkdirSync(destDist, { recursive: true });
    for (const name of fs.readdirSync(distSrc)) {
      if (name.endsWith(".ipk") || name === "VARIANT") {
        copyFile(path.join(distSrc, name), path.join(destDist, name));
        console.log(`  + webos/dist/${name}`);
      }
    }
    for (const variant of ["light", "default"]) {
      const srcVar = path.join(distSrc, variant);
      if (!fs.existsSync(srcVar) || !fs.statSync(srcVar).isDirectory()) continue;
      const destVar = path.join(destDist, variant);
      fs.mkdirSync(destVar, { recursive: true });
      for (const name of fs.readdirSync(srcVar)) {
        if (!name.endsWith(".ipk") && name !== "VARIANT" && name !== "README.txt") {
          continue;
        }
        copyFile(path.join(srcVar, name), path.join(destVar, name));
        console.log(`  + webos/dist/${variant}/${name}`);
      }
    }
  }

  console.log(`Bundled TV proxy → ${destRoot}`);
}

export function syncBundledResources() {
  // Desktop export lives in out-desktop so it never clobbers the TV proxy's
  // frontend/out (webOS static UI + catalog).
  const desktopOut = path.join(root, "frontend", "out-desktop");
  const legacyOut = path.join(root, "frontend", "out");
  const outDir = fs.existsSync(desktopOut) ? desktopOut : legacyOut;
  const frontendDest = path.join(tauriDir, "resources", "frontend");

  if (!fs.existsSync(outDir)) {
    console.error(
      `Missing desktop frontend export: ${desktopOut} (run npm run build:desktop in frontend/)`
    );
    process.exit(1);
  }

  fs.rmSync(frontendDest, { recursive: true, force: true });
  fs.cpSync(outDir, frontendDest, { recursive: true });
  console.log(`Bundled frontend → ${frontendDest} (from ${path.basename(outDir)})`);

  syncTvRoot();
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  syncBundledResources();
}

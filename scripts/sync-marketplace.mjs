#!/usr/bin/env node
/**
 * Build plugins/marketplace.json from every plugins/catalog/<id>/plugin.json.
 * Templates (example-*, or template:true) are skipped.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const catalogDir = path.join(root, "plugins", "catalog");
const outFile = path.join(root, "plugins", "marketplace.json");

const DISCLAIMER =
  "Community catalog plugins. Oxidesync does not review, endorse, or warranty third-party stream URLs. Authors own their resolve targets and licenses. Users enable them at their own risk.";

function isTemplate(folderName, raw) {
  if (/^example-/i.test(folderName)) return true;
  if (raw?.template === true) return true;
  if (String(raw?.id || "").startsWith("example-")) return true;
  return false;
}

function loadPlugin(folder) {
  const pluginPath = path.join(catalogDir, folder, "plugin.json");
  if (!fs.existsSync(pluginPath)) return null;
  const raw = JSON.parse(fs.readFileSync(pluginPath, "utf8"));
  if (isTemplate(folder, raw)) return null;
  if (!raw?.id || typeof raw.id !== "string") return null;
  if (!raw?.resolve?.movie || !raw?.resolve?.tv) {
    console.warn(`[marketplace] skip ${folder}: need resolve.movie + resolve.tv`);
    return null;
  }
  if (raw.builtin === true) {
    console.warn(`[marketplace] skip ${folder}: builtin plugins use registry.json`);
    return null;
  }
  return {
    id: String(raw.id).trim(),
    name: String(raw.name || raw.id),
    version: String(raw.version || "0.0.0"),
    description: String(raw.description || ""),
    author: String(raw.author || "community"),
    icon: String(raw.icon || ""),
    headerBg: String(raw.headerBg || ""),
    homepage: raw.homepage ? String(raw.homepage) : undefined,
    repository: raw.repository ? String(raw.repository) : undefined,
    license: raw.license ? String(raw.license) : undefined,
    capabilities: Array.isArray(raw.capabilities) ? raw.capabilities : [],
    permissions: Array.isArray(raw.permissions) ? raw.permissions : undefined,
    resolve: raw.resolve,
    playContent: raw.playContent,
    builtin: false,
  };
}

export function syncMarketplace() {
  if (!fs.existsSync(catalogDir)) {
    fs.mkdirSync(catalogDir, { recursive: true });
  }
  const folders = fs
    .readdirSync(catalogDir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();

  const plugins = [];
  for (const folder of folders) {
    try {
      const plugin = loadPlugin(folder);
      if (plugin) plugins.push(plugin);
    } catch (err) {
      console.warn(`[marketplace] skip ${folder}:`, err?.message || err);
    }
  }

  const doc = {
    schemaVersion: 1,
    updatedAt: new Date().toISOString().slice(0, 10),
    disclaimer: DISCLAIMER,
    source: "plugins/catalog/*/plugin.json",
    plugins,
  };
  fs.writeFileSync(outFile, `${JSON.stringify(doc, null, 2)}\n`, "utf8");
  return doc;
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  const doc = syncMarketplace();
  console.log(
    `[marketplace] wrote ${path.relative(root, outFile)} (${doc.plugins.length} plugin(s))`
  );
}

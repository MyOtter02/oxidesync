#!/usr/bin/env node
/**
 * Plugin modules live under ../plugins/catalog and import `react`.
 * Symlink frontend's React into plugins/node_modules so tsc/Next can resolve them.
 */
import { existsSync, mkdirSync, rmSync, symlinkSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const frontendDir = join(__dirname, "..");
const pluginsDir = join(frontendDir, "..", "plugins");
const frontendNm = join(frontendDir, "node_modules");
const pluginsNm = join(pluginsDir, "node_modules");
const pluginsTypes = join(pluginsNm, "@types");

function link(target, dest) {
  rmSync(dest, { recursive: true, force: true });
  mkdirSync(dirname(dest), { recursive: true });
  // Windows: junction avoids EPERM without Developer Mode / admin for dir links.
  if (process.platform === "win32") {
    symlinkSync(target, dest, "junction");
    return;
  }
  const rel = relative(dirname(dest), target);
  symlinkSync(rel, dest);
}

if (!existsSync(join(frontendNm, "react"))) {
  console.warn("link-plugin-deps: frontend/node_modules/react missing — run npm install in frontend/");
  process.exit(0);
}

mkdirSync(pluginsTypes, { recursive: true });
link(join(frontendNm, "react"), join(pluginsNm, "react"));
link(join(frontendNm, "react-dom"), join(pluginsNm, "react-dom"));
link(join(frontendNm, "@types", "react"), join(pluginsTypes, "react"));
link(join(frontendNm, "@types", "react-dom"), join(pluginsTypes, "react-dom"));
console.log("Linked React into plugins/node_modules for builtin plugin modules");

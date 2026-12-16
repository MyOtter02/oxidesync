/**
 * Bundled plugins come from the official plugins/registry.json.
 * Module code loads via variable import in moduleRuntime (never a literal provider path).
 */
import registry from "@oxidesync-plugins/registry.json";

import { normalizePlayContent } from "./contentKind";
import { BUNDLED_MODULE_LOADERS } from "./moduleLoaders";
import type { StreamPluginManifest } from "./types";

function asManifest(raw: Record<string, unknown>): StreamPluginManifest {
  const upstreamHosts = Array.isArray(raw.upstreamHosts)
    ? raw.upstreamHosts.map((h) => String(h).trim().toLowerCase()).filter(Boolean)
    : undefined;
  const tv =
    raw.tv && typeof raw.tv === "object"
      ? (raw.tv as StreamPluginManifest["tv"])
      : undefined;
  const implementation =
    raw.implementation && typeof raw.implementation === "object"
      ? (raw.implementation as StreamPluginManifest["implementation"])
      : undefined;
  return {
    id: String(raw.id),
    name: String(raw.name || raw.id),
    version: String(raw.version || "0.0.0"),
    description: String(raw.description || ""),
    author: String(raw.author || "community"),
    icon: String(raw.icon || ""),
    headerBg: String(raw.headerBg || ""),
    homepage: raw.homepage ? String(raw.homepage) : undefined,
    repository: raw.repository ? String(raw.repository) : undefined,
    license: raw.license ? String(raw.license) : undefined,
    capabilities: Array.isArray(raw.capabilities)
      ? (raw.capabilities as StreamPluginManifest["capabilities"])
      : [],
    builtin: Boolean(raw.builtin),
    playContent: normalizePlayContent(raw.playContent),
    upstreamHosts: upstreamHosts?.length ? upstreamHosts : undefined,
    resolve: raw.resolve as StreamPluginManifest["resolve"],
    downloadUrl: raw.downloadUrl ? String(raw.downloadUrl) : undefined,
    introSkipApiBase: raw.introSkipApiBase
      ? String(raw.introSkipApiBase)
      : undefined,
    tv,
    implementation,
  };
}

const all = Array.isArray(registry.plugins)
  ? (registry.plugins as Record<string, unknown>[]).map(asManifest)
  : [];

/** Full local registry (shipped modules + declarative). Used as offline catalog. */
export const ALL_REGISTRY_MANIFESTS: StreamPluginManifest[] = all;

/**
 * Manifests that ship a `module/` implementation (static loader).
 * Includes community module plugins — not limited to `builtin: true`.
 */
export const BUNDLED_STREAM_MANIFESTS: StreamPluginManifest[] = all.filter(
  (p) => p.builtin || p.id in BUNDLED_MODULE_LOADERS
);

/** Ids that may ship a plugins/catalog/<id>/module implementation. */
export const BUNDLED_MODULE_IDS: string[] = Object.keys(BUNDLED_MODULE_LOADERS);
export {
  hasBundledModuleFolder,
  importBundledPluginModule,
  type BundledPluginModule,
} from "./moduleRuntime";

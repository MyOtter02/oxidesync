import {
  ALL_REGISTRY_MANIFESTS,
  BUNDLED_STREAM_MANIFESTS,
} from "./bundled";
import type { StreamPluginManifest } from "./types";

/**
 * Official registry URL (set via NEXT_PUBLIC_PLUGIN_REGISTRY_URL).
 * Only github.com / raw.githubusercontent.com are trusted for remote installs.
 * Empty → local bundled registry only.
 */
export const OFFICIAL_REGISTRY_URL =
  process.env.NEXT_PUBLIC_PLUGIN_REGISTRY_URL || "";

export const OFFICIAL_REGISTRY_HOSTS = [
  "raw.githubusercontent.com",
  "github.com",
] as const;

/**
 * Reviewed plugins that need in-app modules (custom player / resolve).
 * Authored by community contributors; still user-enabled under Extensions.
 */
export const BUILTIN_MANIFESTS: StreamPluginManifest[] = [
  ...BUNDLED_STREAM_MANIFESTS,
];

export interface PluginRegistryFile {
  schemaVersion: number;
  updatedAt: string;
  plugins: StreamPluginManifest[];
}

/** Bundled fallback when the network registry is unreachable. */
export const BUNDLED_REGISTRY: PluginRegistryFile = {
  schemaVersion: 1,
  updatedAt: "2026-12-14",
  plugins: [...ALL_REGISTRY_MANIFESTS],
};

export function isOfficialDownloadUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") return false;
    return OFFICIAL_REGISTRY_HOSTS.some(
      (host) =>
        parsed.hostname === host || parsed.hostname.endsWith(`.${host}`)
    );
  } catch {
    return false;
  }
}

export async function fetchOfficialRegistry(
  signal?: AbortSignal
): Promise<PluginRegistryFile> {
  if (!OFFICIAL_REGISTRY_URL.trim()) return BUNDLED_REGISTRY;
  try {
    const res = await fetch(OFFICIAL_REGISTRY_URL, {
      signal,
      cache: "no-store",
    });
    if (!res.ok) return BUNDLED_REGISTRY;
    const data = (await res.json()) as PluginRegistryFile;
    if (!data || !Array.isArray(data.plugins)) return BUNDLED_REGISTRY;
    // Seed with the local registry (builtin + declarative), then merge remote.
    // Keep local branding/repository when remote JSON is older.
    const byId = new Map<string, StreamPluginManifest>();
    for (const p of ALL_REGISTRY_MANIFESTS) byId.set(p.id, p);
    for (const p of BUILTIN_MANIFESTS) byId.set(p.id, p);
    for (const p of data.plugins) {
      if (p?.id && typeof p.id === "string") {
        const prev = byId.get(p.id);
        const merged = prev ? { ...prev, ...p } : p;
        if (prev) {
          if (!merged.icon?.trim()) merged.icon = prev.icon;
          if (!merged.headerBg?.trim()) merged.headerBg = prev.headerBg;
          if (!merged.repository) merged.repository = prev.repository;
          if (merged.playContent == null && prev.playContent != null) {
            merged.playContent = prev.playContent;
          }
          if (
            (!merged.upstreamHosts || !merged.upstreamHosts.length) &&
            prev.upstreamHosts?.length
          ) {
            merged.upstreamHosts = prev.upstreamHosts;
          }
        }
        byId.set(p.id, merged);
      }
    }
    return {
      schemaVersion: data.schemaVersion || 1,
      updatedAt: data.updatedAt || BUNDLED_REGISTRY.updatedAt,
      plugins: [...byId.values()],
    };
  } catch {
    return BUNDLED_REGISTRY;
  }
}

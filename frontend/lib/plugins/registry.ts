import {
  ALL_REGISTRY_MANIFESTS,
  BUNDLED_STREAM_MANIFESTS,
} from "./bundled";
import type { StreamPluginManifest } from "./types";

/**
 * Optional remote community **links** directory (not an endorsement).
 * Empty env → use bundled `plugins/community.json` shape via fetch fallbacks.
 */
export const COMMUNITY_DIRECTORY_URL =
  process.env.NEXT_PUBLIC_PLUGIN_COMMUNITY_URL ||
  "https://raw.githubusercontent.com/WonderWeasel01/oxidesync/main/plugins/community.json";

/** @deprecated Use COMMUNITY_DIRECTORY_URL — kept for older env configs. */
export const OFFICIAL_REGISTRY_URL =
  process.env.NEXT_PUBLIC_PLUGIN_REGISTRY_URL || COMMUNITY_DIRECTORY_URL;

/** Hosts allowed for community manifest / asset HTTPS installs. */
export const COMMUNITY_MANIFEST_HOSTS = [
  "raw.githubusercontent.com",
  "github.com",
] as const;

/** @deprecated Alias for COMMUNITY_MANIFEST_HOSTS */
export const OFFICIAL_REGISTRY_HOSTS = COMMUNITY_MANIFEST_HOSTS;

/**
 * Shipped empty catalog — official builds do not bundle stream plugins.
 * Community installs come from plugins/community.json (project directory).
 */
export const BUILTIN_MANIFESTS: StreamPluginManifest[] = [
  ...BUNDLED_STREAM_MANIFESTS,
];

export interface PluginRegistryFile {
  schemaVersion: number;
  updatedAt: string;
  plugins: StreamPluginManifest[];
}

export interface CommunityListing {
  id: string;
  name: string;
  author: string;
  description?: string;
  repository: string;
  /** Raw HTTPS URL to the author's plugin.json */
  manifestUrl: string;
  homepage?: string;
  license?: string;
}

export interface CommunityDirectoryFile {
  schemaVersion: number;
  updatedAt: string;
  disclaimer: string;
  listings: CommunityListing[];
}

export const DEFAULT_COMMUNITY_DISCLAIMER =
  "Community links only. Oxidesync does not review, endorse, ship, or warranty these plugins. Authors own their repos and licenses. Users install third-party code at their own risk.";

/** Bundled fallback when the network directory is unreachable. */
export const BUNDLED_REGISTRY: PluginRegistryFile = {
  schemaVersion: 1,
  updatedAt: "2026-12-17",
  plugins: [...ALL_REGISTRY_MANIFESTS],
};

export const BUNDLED_COMMUNITY_DIRECTORY: CommunityDirectoryFile = {
  schemaVersion: 1,
  updatedAt: "2026-12-17",
  disclaimer: DEFAULT_COMMUNITY_DISCLAIMER,
  listings: [],
};

export function isCommunityManifestUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") return false;
    return COMMUNITY_MANIFEST_HOSTS.some(
      (host) =>
        parsed.hostname === host || parsed.hostname.endsWith(`.${host}`)
    );
  } catch {
    return false;
  }
}

/** @deprecated Use isCommunityManifestUrl */
export function isOfficialDownloadUrl(url: string): boolean {
  return isCommunityManifestUrl(url);
}

function asManifest(raw: Record<string, unknown>): StreamPluginManifest | null {
  if (!raw || typeof raw.id !== "string" || !raw.id.trim()) return null;
  const upstreamHosts = Array.isArray(raw.upstreamHosts)
    ? raw.upstreamHosts
        .map((h) => String(h).trim().toLowerCase())
        .filter(Boolean)
    : undefined;
  const permissions = Array.isArray(raw.permissions)
    ? raw.permissions.map((p) => String(p)).filter(Boolean)
    : undefined;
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
    capabilities: Array.isArray(raw.capabilities)
      ? (raw.capabilities as StreamPluginManifest["capabilities"])
      : [],
    builtin: false,
    playContent: raw.playContent as StreamPluginManifest["playContent"],
    upstreamHosts: upstreamHosts?.length ? upstreamHosts : undefined,
    resolve: raw.resolve as StreamPluginManifest["resolve"],
    downloadUrl: raw.downloadUrl ? String(raw.downloadUrl) : undefined,
    checksumSha256: raw.checksumSha256
      ? String(raw.checksumSha256)
      : undefined,
    permissions: permissions?.length
      ? (permissions as StreamPluginManifest["permissions"])
      : undefined,
    introSkipApiBase: raw.introSkipApiBase
      ? String(raw.introSkipApiBase)
      : undefined,
    tv:
      raw.tv && typeof raw.tv === "object"
        ? (raw.tv as StreamPluginManifest["tv"])
        : undefined,
    implementation:
      raw.implementation && typeof raw.implementation === "object"
        ? (raw.implementation as StreamPluginManifest["implementation"])
        : undefined,
  };
}

/** Fetch an author's plugin.json (HTTPS GitHub / raw only). */
export async function fetchPluginManifestFromUrl(
  url: string,
  signal?: AbortSignal
): Promise<StreamPluginManifest> {
  if (!isCommunityManifestUrl(url)) {
    throw new Error(
      "Manifest URL must be HTTPS on github.com or raw.githubusercontent.com"
    );
  }
  const res = await fetch(url, { signal, cache: "no-store" });
  if (!res.ok) {
    throw new Error(`Could not download plugin.json (${res.status})`);
  }
  const data = (await res.json()) as Record<string, unknown>;
  const manifest = asManifest(data);
  if (!manifest) throw new Error("Invalid plugin.json (missing id)");
  if (!manifest.resolve?.movie || !manifest.resolve?.tv) {
    throw new Error(
      "Community installs must be declarative (resolve.movie + resolve.tv). Custom modules are not loaded from remote URLs."
    );
  }
  return {
    ...manifest,
    downloadUrl: manifest.downloadUrl || url,
  };
}

export async function fetchCommunityDirectory(
  signal?: AbortSignal
): Promise<CommunityDirectoryFile> {
  try {
    const res = await fetch(COMMUNITY_DIRECTORY_URL, {
      signal,
      cache: "no-store",
    });
    if (!res.ok) return BUNDLED_COMMUNITY_DIRECTORY;
    const data = (await res.json()) as CommunityDirectoryFile;
    if (!data || !Array.isArray(data.listings)) {
      return BUNDLED_COMMUNITY_DIRECTORY;
    }
    return {
      schemaVersion: data.schemaVersion || 1,
      updatedAt: data.updatedAt || BUNDLED_COMMUNITY_DIRECTORY.updatedAt,
      disclaimer:
        data.disclaimer?.trim() || DEFAULT_COMMUNITY_DISCLAIMER,
      listings: data.listings.filter(
        (l) =>
          l &&
          typeof l.id === "string" &&
          typeof l.manifestUrl === "string" &&
          typeof l.repository === "string"
      ),
    };
  } catch {
    return BUNDLED_COMMUNITY_DIRECTORY;
  }
}

/**
 * Shipped / local registry only.
 * Marketplace UI loads community.json separately (links + install on demand).
 */
export async function fetchOfficialRegistry(
  _signal?: AbortSignal
): Promise<PluginRegistryFile> {
  const byId = new Map<string, StreamPluginManifest>();
  for (const p of ALL_REGISTRY_MANIFESTS) byId.set(p.id, p);
  for (const p of BUILTIN_MANIFESTS) byId.set(p.id, p);
  return {
    schemaVersion: BUNDLED_REGISTRY.schemaVersion,
    updatedAt: BUNDLED_REGISTRY.updatedAt,
    plugins: [...byId.values()],
  };
}

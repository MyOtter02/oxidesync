import communityDirectory from "@oxidesync-plugins/community.json";
import {
  ALL_REGISTRY_MANIFESTS,
  BUNDLED_STREAM_MANIFESTS,
} from "./bundled";
import type { StreamPluginManifest } from "./types";

/**
 * Optional remote community **links** directory (not an endorsement).
 * Empty env → use bundled `plugins/community.json` (same file authors PR into).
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

function normalizeCommunityDirectory(
  raw: Partial<CommunityDirectoryFile> | null | undefined
): CommunityDirectoryFile {
  const listings = Array.isArray(raw?.listings)
    ? raw.listings.filter(
        (l): l is CommunityListing =>
          !!l &&
          typeof l.id === "string" &&
          typeof l.manifestUrl === "string" &&
          typeof l.repository === "string"
      )
    : [];
  return {
    schemaVersion: raw?.schemaVersion || 1,
    updatedAt: raw?.updatedAt || "2026-12-17",
    disclaimer: raw?.disclaimer?.trim() || DEFAULT_COMMUNITY_DISCLAIMER,
    listings,
  };
}

/** Shipped copy of plugins/community.json — used when the remote fetch fails. */
export const BUNDLED_COMMUNITY_DIRECTORY: CommunityDirectoryFile =
  normalizeCommunityDirectory(
    communityDirectory as Partial<CommunityDirectoryFile>
  );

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

/** Resolve relative icon/header paths against the author's plugin.json URL. */
export function resolveCommunityAssetUrl(
  asset: string | undefined | null,
  manifestUrl: string
): string {
  const value = String(asset || "").trim();
  if (!value) return "";
  try {
    return new URL(value, manifestUrl).toString();
  } catch {
    return value;
  }
}

export type CommunityListingPreview = {
  icon: string;
  headerBg: string;
  version?: string;
  description?: string;
  capabilities?: StreamPluginManifest["capabilities"];
};

/** Lightweight card branding from the author's plugin.json (marketplace UI). */
export async function fetchCommunityListingPreview(
  manifestUrl: string,
  signal?: AbortSignal
): Promise<CommunityListingPreview | null> {
  if (!isCommunityManifestUrl(manifestUrl)) return null;
  try {
    const res = await fetch(manifestUrl, { signal, cache: "no-store" });
    if (!res.ok) return null;
    const data = (await res.json()) as Record<string, unknown>;
    const icon = resolveCommunityAssetUrl(
      data.icon ? String(data.icon) : "",
      manifestUrl
    );
    const headerBg = resolveCommunityAssetUrl(
      data.headerBg ? String(data.headerBg) : "",
      manifestUrl
    );
    const capabilities = Array.isArray(data.capabilities)
      ? (data.capabilities as StreamPluginManifest["capabilities"])
      : undefined;
    return {
      icon,
      headerBg,
      version: data.version ? String(data.version) : undefined,
      description: data.description ? String(data.description) : undefined,
      capabilities,
    };
  } catch {
    return null;
  }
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
    icon: resolveCommunityAssetUrl(manifest.icon, url),
    headerBg: resolveCommunityAssetUrl(manifest.headerBg, url),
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
    const normalized = normalizeCommunityDirectory(data);
    // Prefer remote when it parses; keep bundled if remote is empty but local isn’t.
    if (normalized.listings.length > 0 || BUNDLED_COMMUNITY_DIRECTORY.listings.length === 0) {
      return normalized;
    }
    return BUNDLED_COMMUNITY_DIRECTORY;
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

import marketplace from "@oxidesync-plugins/marketplace.json";
import {
  ALL_REGISTRY_MANIFESTS,
  BUNDLED_STREAM_MANIFESTS,
} from "./bundled";
import type { StreamPluginManifest } from "./types";

/**
 * Optional remote marketplace index (generated from plugins/catalog).
 * Empty env → use bundled `plugins/marketplace.json`.
 */
export const COMMUNITY_DIRECTORY_URL =
  process.env.NEXT_PUBLIC_PLUGIN_COMMUNITY_URL ||
  "https://raw.githubusercontent.com/WonderWeasel01/oxidesync/main/plugins/marketplace.json";

/** @deprecated Use COMMUNITY_DIRECTORY_URL — kept for older env configs. */
export const OFFICIAL_REGISTRY_URL =
  process.env.NEXT_PUBLIC_PLUGIN_REGISTRY_URL || COMMUNITY_DIRECTORY_URL;

/** Hosts allowed for optional remote asset / legacy URL installs. */
export const COMMUNITY_MANIFEST_HOSTS = [
  "raw.githubusercontent.com",
  "github.com",
] as const;

/** @deprecated Alias for COMMUNITY_MANIFEST_HOSTS */
export const OFFICIAL_REGISTRY_HOSTS = COMMUNITY_MANIFEST_HOSTS;

/**
 * Builtin module plugins from registry.json (usually empty for public builds).
 * Marketplace plugins come from plugins/catalog/<id>/plugin.json.
 */
export const BUILTIN_MANIFESTS: StreamPluginManifest[] = [
  ...BUNDLED_STREAM_MANIFESTS,
];

export interface PluginRegistryFile {
  schemaVersion: number;
  updatedAt: string;
  plugins: StreamPluginManifest[];
}

/** Marketplace card + install payload (full declarative manifest). */
export interface CommunityListing {
  id: string;
  name: string;
  author: string;
  description?: string;
  repository?: string;
  homepage?: string;
  license?: string;
  version?: string;
  icon?: string;
  headerBg?: string;
  capabilities?: StreamPluginManifest["capabilities"];
  /** Full plugin.json from plugins/catalog/<id>/ — used on Install. */
  manifest: StreamPluginManifest;
}

export interface CommunityDirectoryFile {
  schemaVersion: number;
  updatedAt: string;
  disclaimer: string;
  listings: CommunityListing[];
}

export const DEFAULT_COMMUNITY_DISCLAIMER =
  "Community catalog plugins. Oxidesync does not review, endorse, or warranty third-party stream URLs. Authors own their resolve targets and licenses. Users enable them at their own risk.";

/** Bundled fallback when the network directory is unreachable. */
export const BUNDLED_REGISTRY: PluginRegistryFile = {
  schemaVersion: 1,
  updatedAt: "2026-12-17",
  plugins: [...ALL_REGISTRY_MANIFESTS],
};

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

function listingFromManifest(
  manifest: StreamPluginManifest
): CommunityListing | null {
  if (!manifest.resolve?.movie || !manifest.resolve?.tv) return null;
  return {
    id: manifest.id,
    name: manifest.name,
    author: manifest.author,
    description: manifest.description,
    repository: manifest.repository,
    homepage: manifest.homepage,
    license: manifest.license,
    version: manifest.version,
    icon: manifest.icon,
    headerBg: manifest.headerBg,
    capabilities: manifest.capabilities,
    manifest,
  };
}

function normalizeMarketplace(
  raw: {
    schemaVersion?: number;
    updatedAt?: string;
    disclaimer?: string;
    plugins?: unknown[];
    listings?: unknown[];
  } | null
): CommunityDirectoryFile {
  const fromPlugins = Array.isArray(raw?.plugins) ? raw.plugins : [];
  const fromListings = Array.isArray(raw?.listings) ? raw.listings : [];
  const listings: CommunityListing[] = [];

  for (const entry of fromPlugins) {
    const manifest = asManifest(entry as Record<string, unknown>);
    if (!manifest) continue;
    const listing = listingFromManifest(manifest);
    if (listing) listings.push(listing);
  }

  // Legacy community.json shape (manifestUrl links) — ignore remote-only rows.
  for (const entry of fromListings) {
    if (!entry || typeof entry !== "object") continue;
    const row = entry as Record<string, unknown>;
    if (row.manifest && typeof row.manifest === "object") {
      const manifest = asManifest(row.manifest as Record<string, unknown>);
      const listing = manifest ? listingFromManifest(manifest) : null;
      if (listing) listings.push(listing);
    }
  }

  const byId = new Map<string, CommunityListing>();
  for (const listing of listings) byId.set(listing.id, listing);

  return {
    schemaVersion: raw?.schemaVersion || 1,
    updatedAt: raw?.updatedAt || "2026-12-17",
    disclaimer: raw?.disclaimer?.trim() || DEFAULT_COMMUNITY_DISCLAIMER,
    listings: [...byId.values()],
  };
}

/** Shipped index of plugins/catalog/<id>/plugin.json (via marketplace.json). */
export const BUNDLED_COMMUNITY_DIRECTORY: CommunityDirectoryFile =
  normalizeMarketplace(
    marketplace as {
      schemaVersion?: number;
      updatedAt?: string;
      disclaimer?: string;
      plugins?: unknown[];
    }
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

/** Resolve relative icon/header paths against a base URL when needed. */
export function resolveCommunityAssetUrl(
  asset: string | undefined | null,
  baseUrl: string
): string {
  const value = String(asset || "").trim();
  if (!value) return "";
  if (/^https?:\/\//i.test(value)) return value;
  try {
    return new URL(value, baseUrl).toString();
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

/** Preview from a catalog listing (already local — no network). */
export function previewFromListing(
  listing: CommunityListing
): CommunityListingPreview {
  return {
    icon: listing.icon || listing.manifest.icon || "",
    headerBg: listing.headerBg || listing.manifest.headerBg || "",
    version: listing.version || listing.manifest.version,
    description: listing.description || listing.manifest.description,
    capabilities: listing.capabilities || listing.manifest.capabilities,
  };
}

/** @deprecated Catalog plugins are local; kept for older callers. */
export async function fetchCommunityListingPreview(
  _manifestUrl: string,
  _signal?: AbortSignal
): Promise<CommunityListingPreview | null> {
  return null;
}

/** Fetch a remote plugin.json (legacy / optional URL install). */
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

/** Marketplace directory — bundled catalog first, optional remote refresh. */
export async function fetchCommunityDirectory(
  signal?: AbortSignal
): Promise<CommunityDirectoryFile> {
  try {
    const res = await fetch(COMMUNITY_DIRECTORY_URL, {
      signal,
      cache: "no-store",
    });
    if (!res.ok) return BUNDLED_COMMUNITY_DIRECTORY;
    const data = (await res.json()) as {
      schemaVersion?: number;
      updatedAt?: string;
      disclaimer?: string;
      plugins?: unknown[];
      listings?: unknown[];
    };
    const normalized = normalizeMarketplace(data);
    if (
      normalized.listings.length > 0 ||
      BUNDLED_COMMUNITY_DIRECTORY.listings.length === 0
    ) {
      return normalized;
    }
    return BUNDLED_COMMUNITY_DIRECTORY;
  } catch {
    return BUNDLED_COMMUNITY_DIRECTORY;
  }
}

/**
 * Shipped / local registry only.
 * Marketplace UI loads plugins/marketplace.json (from catalog plugin.json files).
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

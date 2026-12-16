import { hasStreamCapability } from "./host";
import type { StreamCapability } from "./types";

/**
 * Named UI / core surfaces plugins can unlock.
 * Keep these names stable — plugin authors and CONTRIBUTING refer to them.
 */
export const PLUGIN_SURFACES = {
  /** Solo + title “Play” / Continue Watching */
  play: {
    id: "play" as const,
    label: "Play button",
    description: "Unlocks Play and Continue Watching in the library.",
    capabilities: ["play"] as StreamCapability[],
  },
  /** LG TV cast + Mac TV proxy playback path */
  tvProxy: {
    id: "tv-proxy" as const,
    label: "TV proxy",
    description:
      "Unlocks Play on TV / Send to TV. The TV proxy host stays core; the plugin supplies the stream URL.",
    capabilities: ["tv-proxy"] as StreamCapability[],
  },
  /** Watch-room catalog → embed + share party from a title */
  partyShare: {
    id: "party-share" as const,
    label: "Watch room sharing",
    description:
      "Unlocks Catalog in the watch room, TMDB/stream embeds in party, and Share party from a title.",
    capabilities: ["party-share"] as StreamCapability[],
  },
  /** Soft next-episode helpers in party */
  seriesNext: {
    id: "series-next" as const,
    label: "Series next",
    description: "Unlocks soft next-episode suggestions for TV embeds.",
    capabilities: ["series-next"] as StreamCapability[],
  },
  /** Skip Intro / Skip Credits from community timestamp DBs */
  introSkip: {
    id: "intro-skip" as const,
    label: "Intro skip",
    description:
      "Unlocks Skip Intro and Skip Credits during playback (companion to the stream plugin).",
    capabilities: ["intro-skip"] as StreamCapability[],
  },
} as const;

export type PluginSurfaceId =
  (typeof PLUGIN_SURFACES)[keyof typeof PLUGIN_SURFACES]["id"];

export function hasPluginSurface(surfaceId: PluginSurfaceId): boolean {
  const surface = Object.values(PLUGIN_SURFACES).find((s) => s.id === surfaceId);
  if (!surface) return false;
  return surface.capabilities.some((cap) => hasStreamCapability(cap));
}

/** Play button surface (library). */
export function canUsePlaySurface(): boolean {
  return hasPluginSurface("play");
}

/** TV proxy / Play on TV surface (core proxy + plugin stream). */
export function canUseTvProxySurface(): boolean {
  return hasPluginSurface("tv-proxy");
}

/** Watch room catalog + party share surface. */
export function canUsePartyShareSurface(): boolean {
  return hasPluginSurface("party-share");
}

export function canUseSeriesNextSurface(): boolean {
  return hasPluginSurface("series-next");
}

/** Skip Intro / Skip Credits surface (companion plugin). */
export function canUseIntroSkipSurface(): boolean {
  return hasPluginSurface("intro-skip");
}

/** Surfaces a manifest declares (for Extensions cards / PR checklists). */
export function listManifestSurfaces(
  capabilities: readonly StreamCapability[] | undefined
): { id: PluginSurfaceId; label: string }[] {
  if (!capabilities?.length) return [];
  const set = new Set(capabilities);
  return Object.values(PLUGIN_SURFACES)
    .filter((surface) =>
      surface.capabilities.some((cap) => set.has(cap))
    )
    .map((surface) => ({ id: surface.id, label: surface.label }));
}

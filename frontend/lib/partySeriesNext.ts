import {
  findStreamPluginForEmbedUrl,
  hasStreamCapability,
} from "@/lib/plugins";

export interface PartySeriesPlaying {
  seriesId: number;
  season: number;
  episode: number;
  showTitle: string;
}

export interface PartyUpcomingEpisode {
  title: string;
  embedUrl: string;
  season: number;
  episode: number;
  seriesId: number;
}

/** Parse a playing stream TV embed (+ optional "Title · S1E2" label). */
export function parsePlayingSeries(
  embedUrl: string | null | undefined,
  filename: string | null | undefined,
  isEmbed = true
): PartySeriesPlaying | null {
  if (!isEmbed || !embedUrl) return null;
  if (
    !hasStreamCapability("series-next") &&
    !hasStreamCapability("party-share")
  ) {
    return null;
  }

  const plugin = findStreamPluginForEmbedUrl(embedUrl);
  if (!plugin?.parseSeriesPlaying) return null;
  return plugin.parseSeriesPlaying(embedUrl, filename);
}

/** Soft next episode when the party queue is empty (not a real queue item). */
export function derivePartyUpcomingEpisode(
  embedUrl: string | null | undefined,
  filename: string | null | undefined,
  isEmbed = true
): PartyUpcomingEpisode | null {
  const playing = parsePlayingSeries(embedUrl, filename, isEmbed);
  if (!playing) return null;
  if (
    !hasStreamCapability("series-next") &&
    !hasStreamCapability("party-share")
  ) {
    return null;
  }

  const plugin = findStreamPluginForEmbedUrl(embedUrl || "");
  if (!plugin?.resolveNextEpisode) return null;

  const nextPlaying = {
    ...playing,
    episode: playing.episode + 1,
  };
  const source = plugin.resolveNextEpisode(nextPlaying);
  if (!source || source instanceof Promise) {
    // Sync party UI expects a sync URL; async plugins skip soft-next.
    if (source instanceof Promise) return null;
    return null;
  }

  return {
    title: source.title || `${playing.showTitle} · S${nextPlaying.season}E${nextPlaying.episode}`,
    embedUrl: source.url,
    season: nextPlaying.season,
    episode: nextPlaying.episode,
    seriesId: playing.seriesId,
  };
}

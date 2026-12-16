import type { CatalogMediaType } from "@/lib/catalog";
import {
  findStreamPluginForEmbedUrl,
  type PlayContentKind,
} from "@/lib/plugins";

export type PartyPlayMeta = {
  media: CatalogMediaType;
  id: number;
  season: number;
  episode: number;
  contentKind?: PlayContentKind;
  title?: string;
  providerId?: string;
};

function storageKey(roomId: string) {
  return `oxidesync_party_play_${roomId}`;
}

export function storePartyPlayMeta(roomId: string, meta: PartyPlayMeta) {
  if (typeof sessionStorage === "undefined") return;
  try {
    sessionStorage.setItem(storageKey(roomId), JSON.stringify(meta));
  } catch {
    /* ignore quota */
  }
}

export function readPartyPlayMeta(roomId: string): PartyPlayMeta | null {
  if (typeof sessionStorage === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(storageKey(roomId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PartyPlayMeta;
    if (
      (parsed.media !== "movie" && parsed.media !== "tv") ||
      !Number.isFinite(parsed.id) ||
      parsed.id <= 0
    ) {
      return null;
    }
    return {
      media: parsed.media,
      id: Math.floor(parsed.id),
      season: Math.max(1, Math.floor(parsed.season || 1)),
      episode: Math.max(1, Math.floor(parsed.episode || 1)),
      contentKind:
        parsed.contentKind === "anime" || parsed.contentKind === "general"
          ? parsed.contentKind
          : undefined,
      title: parsed.title,
      providerId: parsed.providerId,
    };
  } catch {
    return null;
  }
}

export function clearPartyPlayMeta(roomId: string) {
  if (typeof sessionStorage === "undefined") return;
  try {
    sessionStorage.removeItem(storageKey(roomId));
  } catch {
    /* ignore */
  }
}

/** Best-effort TitleRef from a party embed URL (stream plugins). */
export function parsePartyPlayMetaFromEmbed(
  embedUrl: string | null | undefined,
  filename?: string | null
): PartyPlayMeta | null {
  if (!embedUrl) return null;
  const plugin = findStreamPluginForEmbedUrl(embedUrl);
  if (plugin?.parseSeriesPlaying) {
    const series = plugin.parseSeriesPlaying(embedUrl, filename ?? null);
    if (series) {
      return {
        media: "tv",
        id: series.seriesId,
        season: series.season,
        episode: series.episode,
        title: series.showTitle,
        providerId: plugin.manifest.id,
      };
    }
  }

  const movie =
    embedUrl.match(/\/embed\/movie\/(\d+)/i) ||
    embedUrl.match(/\/api\/embed\/movie\/(\d+)/i) ||
    embedUrl.match(/\/embed\/(\d+)(?:\?|$)/i);
  if (movie) {
    const id = Number(movie[1]);
    if (Number.isFinite(id) && id > 0) {
      return {
        media: "movie",
        id: Math.floor(id),
        season: 1,
        episode: 1,
        title: (filename || "").trim() || undefined,
        providerId: plugin?.manifest.id,
      };
    }
  }
  return null;
}

/** Merge URL parse + host session meta (anime contentKind / TMDB id). */
export function resolvePartyPlayMeta(
  roomId: string,
  embedUrl: string | null | undefined,
  filename?: string | null
): PartyPlayMeta | null {
  const fromUrl = parsePartyPlayMetaFromEmbed(embedUrl, filename);
  const stored = readPartyPlayMeta(roomId);
  if (fromUrl && stored && fromUrl.id === stored.id) {
    return {
      ...stored,
      ...fromUrl,
      contentKind: stored.contentKind ?? fromUrl.contentKind,
      title: stored.title || fromUrl.title,
      providerId: fromUrl.providerId || stored.providerId,
    };
  }
  if (fromUrl) return fromUrl;
  return stored;
}

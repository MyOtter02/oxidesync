import type { CatalogMediaType } from "@/lib/catalog";
import { profileStorageKey } from "@/lib/profiles";

function storageKey() {
  return profileStorageKey("solo_watched_episodes");
}
const EVENT = "solo-watched-episodes-changed";
const MAX_ITEMS = 2000;

export type WatchedEpisodeEntry = {
  media_type: CatalogMediaType;
  id: number;
  season: number;
  /** Highest watched episode in this season (watermark). */
  episode: number;
  /** 0–1 when known. */
  progress?: number;
  updatedAt: number;
};

function read(): WatchedEpisodeEntry[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(storageKey());
    if (!raw) return [];
    const parsed = JSON.parse(raw) as WatchedEpisodeEntry[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocal(items: WatchedEpisodeEntry[]) {
  if (typeof window === "undefined") return;
  localStorage.setItem(storageKey(), JSON.stringify(items.slice(0, MAX_ITEMS)));
  window.dispatchEvent(new Event(EVENT));
}

function normalizeId(id: unknown): number {
  const n = typeof id === "number" ? id : Number(id);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function sameSeason(
  e: WatchedEpisodeEntry,
  mediaType: CatalogMediaType,
  id: number,
  season: number
): boolean {
  return (
    e.media_type === mediaType &&
    normalizeId(e.id) === id &&
    e.season === season
  );
}

/** Highest watched episode number in a season (0 = none). */
export function seasonWatchedWatermark(
  mediaType: CatalogMediaType,
  id: number,
  season: number
): number {
  const want = normalizeId(id);
  if (!want) return 0;
  let max = 0;
  for (const e of read()) {
    if (sameSeason(e, mediaType, want, season)) {
      max = Math.max(max, Math.floor(e.episode) || 0);
    }
  }
  return max;
}

export function episodeWatchKey(
  mediaType: string,
  id: number,
  season: number,
  episode: number
): string {
  return `${mediaType}:${normalizeId(id)}:${season}:${episode}`;
}

export function isEpisodeWatched(
  mediaType: CatalogMediaType,
  id: number,
  season: number,
  episode: number
): boolean {
  const ep = Math.max(1, Math.floor(episode) || 1);
  const watermark = seasonWatchedWatermark(mediaType, id, season);
  return watermark > 0 && ep <= watermark;
}

/** Watched episode numbers for one season (1…highest watched). */
export function listWatchedEpisodeNumbers(
  mediaType: CatalogMediaType,
  id: number,
  season: number
): Set<number> {
  const out = new Set<number>();
  const watermark = seasonWatchedWatermark(mediaType, id, season);
  for (let i = 1; i <= watermark; i += 1) out.add(i);
  return out;
}

/**
 * Mark an episode watched. Keeps a per-season watermark (highest episode),
 * so finishing E10 also counts E1–E9 as watched.
 */
export function markEpisodeWatched(
  mediaType: CatalogMediaType,
  id: number,
  season: number,
  episode: number,
  progress = 1
): WatchedEpisodeEntry | null {
  const want = normalizeId(id);
  const s = Math.max(1, Math.floor(season) || 1);
  const ep = Math.max(1, Math.floor(episode) || 1);
  if (!want || !mediaType) return null;

  const watermark = Math.max(ep, seasonWatchedWatermark(mediaType, want, s));
  const entry: WatchedEpisodeEntry = {
    media_type: mediaType,
    id: want,
    season: s,
    episode: watermark,
    progress: Math.min(1, Math.max(0, progress)),
    updatedAt: Date.now(),
  };

  // One row per title+season: the highest watched episode.
  const next = read().filter((e) => !sameSeason(e, mediaType, want, s));
  next.unshift(entry);
  writeLocal(next);
  return entry;
}

export function subscribeEpisodeWatch(cb: () => void): () => void {
  const onStorage = (e: StorageEvent) => {
    if (e.key === storageKey()) cb();
  };
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", onStorage);
  };
}

import type { CatalogItem, CatalogMediaType } from "@/lib/catalog";
import { profileStorageKey } from "@/lib/profiles";

function storageKey() {
  return profileStorageKey("solo_watched");
}
const EVENT = "solo-watched-changed";
const MAX_ITEMS = 300;

export type WatchedSource = "local" | "letterboxd" | "anilist";

export type WatchedEntry = CatalogItem & {
  updatedAt?: number;
  /** Last known progress 0–1 when marked finished. */
  progress?: number;
  /** Where the title was marked watched (local play, Letterboxd, AniList). */
  source?: WatchedSource;
};

function read(): WatchedEntry[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(storageKey());
    if (!raw) return [];
    const parsed = JSON.parse(raw) as WatchedEntry[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocal(items: WatchedEntry[]) {
  if (typeof window === "undefined") return;
  localStorage.setItem(storageKey(), JSON.stringify(items.slice(0, MAX_ITEMS)));
  window.dispatchEvent(new Event(EVENT));
}

function entryKey(e: { media_type: string; id: number }) {
  return `${e.media_type}:${e.id}`;
}

export function listWatched(): WatchedEntry[] {
  return read().sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
}

export function isWatched(mediaType: CatalogMediaType, id: number): boolean {
  return read().some((item) => item.media_type === mediaType && item.id === id);
}

export function removeWatched(mediaType: CatalogMediaType, id: number): void {
  writeLocal(
    read().filter((e) => !(e.media_type === mediaType && e.id === id))
  );
}

/** Mark a title finished (Continue Watching ≥ 95%). Upserts Watched list. */
export function markWatched(
  item: CatalogItem,
  progress = 1
): WatchedEntry | null {
  if (!item?.id || !item.media_type) return null;
  const entry: WatchedEntry = {
    ...item,
    progress: Math.min(1, Math.max(0, progress)),
    updatedAt: Date.now(),
  };
  const next = read().filter(
    (e) => !(e.media_type === item.media_type && e.id === item.id)
  );
  next.unshift(entry);
  writeLocal(next);
  return entry;
}

/**
 * Import a watched title (e.g. Letterboxd diary).
 * Does not overwrite an existing local entry.
 */
export function importWatched(
  item: CatalogItem,
  opts?: {
    updatedAt?: number;
    progress?: number;
    source?: WatchedSource;
  }
): WatchedEntry | null {
  if (!item?.id || !item.media_type) return null;
  if (isWatched(item.media_type, item.id)) {
    return (
      read().find(
        (e) => e.media_type === item.media_type && e.id === item.id
      ) ?? null
    );
  }
  const entry: WatchedEntry = {
    ...item,
    progress: Math.min(1, Math.max(0, opts?.progress ?? 1)),
    updatedAt: opts?.updatedAt ?? Date.now(),
    source: opts?.source,
  };
  const next = read();
  next.unshift(entry);
  writeLocal(next);
  return entry;
}

export function clearWatched(): void {
  writeLocal([]);
}

export function subscribeWatched(cb: () => void): () => void {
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

export { entryKey as watchedEntryKey };

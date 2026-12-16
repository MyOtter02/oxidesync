import {
  fetchCatalogDetail,
  type CatalogItem,
  type CatalogMediaType,
} from "@/lib/catalog";
import { getActiveProfileId, profileStorageKey } from "@/lib/profiles";
import { markEpisodeWatched } from "@/lib/soloEpisodeWatch";
import { resolveNextEpisode } from "@/lib/soloNextEpisode";
import { markWatched } from "@/lib/soloWatched";
import { resolveTvProxyOrigin, tvProxyOriginSync } from "@/lib/tvProxyOrigin";

function storageKey() {
  return profileStorageKey("solo_continue");
}
/** Keys the user removed — survive proxy pull until they watch again. */
function dismissedKey() {
  return profileStorageKey("solo_continue_dismissed");
}
/** Watermark for Clear all — hide remote rows older than this until a fresh upsert. */
function clearedAtKey() {
  return profileStorageKey("solo_continue_cleared_at");
}
const EVENT = "solo-continue-changed";
const MAX_ITEMS = 24;
/** Treat as finished: drop from Continue Watching and add to Watched. */
const COMPLETE_AT = 0.95;
/** Ignore tiny starts so the row stays meaningful. */
const MIN_SAVE_SECONDS = 3;
/** Typical runtime guess when duration unknown (for bar only). */
const TYPICAL_RUNTIME_SEC = 45 * 60;

type DismissedMap = Record<string, number>;

export interface ContinueWatchingEntry {
  id: number;
  media_type: CatalogMediaType;
  title: string;
  overview: string;
  poster_url: string | null;
  backdrop_url: string | null;
  rating: number;
  year: number | null;
  season?: number;
  episode?: number;
  /** 0–1 playback fraction when duration known; else estimated */
  progress: number;
  currentTime: number;
  duration: number;
  /** TV/Mac player playback state when known (cast bar sync). */
  playing?: boolean;
  /** anime | general — keeps TV resolve on the right stream plugin. */
  contentKind?: "anime" | "general";
  updatedAt: number;
}

function read(): ContinueWatchingEntry[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(storageKey());
    if (!raw) return [];
    const parsed = JSON.parse(raw) as ContinueWatchingEntry[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocal(items: ContinueWatchingEntry[]) {
  if (typeof window === "undefined") return;
  localStorage.setItem(storageKey(), JSON.stringify(items.slice(0, MAX_ITEMS)));
  window.dispatchEvent(new Event(EVENT));
}

function readDismissed(): DismissedMap {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(dismissedKey());
    if (!raw) return {};
    const parsed = JSON.parse(raw) as DismissedMap;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function writeDismissed(map: DismissedMap) {
  if (typeof window === "undefined") return;
  localStorage.setItem(dismissedKey(), JSON.stringify(map));
}

function readClearedAt(): number {
  if (typeof window === "undefined") return 0;
  const n = Number(localStorage.getItem(clearedAtKey()) || 0);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function markDismissed(mediaType: CatalogMediaType, id: number) {
  const map = readDismissed();
  map[entryKey({ media_type: mediaType, id })] = Date.now();
  writeDismissed(map);
}

function clearDismissed(mediaType: CatalogMediaType, id: number) {
  const map = readDismissed();
  const k = entryKey({ media_type: mediaType, id });
  if (!(k in map)) return;
  delete map[k];
  writeDismissed(map);
}

function isDismissed(e: { media_type: string; id: number; updatedAt?: number }) {
  const k = entryKey(e);
  if (readDismissed()[k]) return true;
  const clearedAt = readClearedAt();
  if (clearedAt && (e.updatedAt || 0) <= clearedAt) return true;
  return false;
}

function withoutDismissed(items: ContinueWatchingEntry[]): ContinueWatchingEntry[] {
  return items.filter((e) => !isDismissed(e));
}

function profileQuery(): string {
  const id = getActiveProfileId();
  return id ? `?profileId=${encodeURIComponent(id)}` : "";
}

function normalizeId(id: unknown): number {
  const n = typeof id === "number" ? id : Number(id);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function entryKey(e: { media_type: string; id: number | string }) {
  return `${e.media_type}:${normalizeId(e.id)}`;
}

function normalizeEntry(
  e: ContinueWatchingEntry | null | undefined
): ContinueWatchingEntry | null {
  if (!e?.media_type) return null;
  const id = normalizeId(e.id);
  if (!id) return null;
  return {
    ...e,
    id,
    currentTime: Math.max(0, Number(e.currentTime) || 0),
    duration: Math.max(0, Number(e.duration) || 0),
    progress: Math.max(0, Number(e.progress) || 0),
    updatedAt: Number(e.updatedAt) || 0,
  };
}

function mergeByUpdatedAt(
  local: ContinueWatchingEntry[],
  remote: ContinueWatchingEntry[]
): ContinueWatchingEntry[] {
  const map = new Map<string, ContinueWatchingEntry>();
  for (const raw of [...local, ...remote]) {
    const e = normalizeEntry(raw);
    if (!e) continue;
    const k = entryKey(e);
    const prev = map.get(k);
    if (!prev || (e.updatedAt || 0) >= (prev.updatedAt || 0)) {
      map.set(k, e);
    }
  }
  return withoutDismissed(
    [...map.values()]
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, MAX_ITEMS)
  );
}

function computeProgress(currentTime: number, duration: number): number {
  if (duration > 0) {
    return Math.min(1, Math.max(0, currentTime / duration));
  }
  if (currentTime <= 0) return 0;
  // Soft estimate for UI bar only — never hardcode 2%.
  return Math.min(0.85, currentTime / TYPICAL_RUNTIME_SEC);
}

async function pushOp(body: Record<string, unknown>): Promise<void> {
  const origin =
    tvProxyOriginSync() || (await resolveTvProxyOrigin().catch(() => null));
  if (!origin) return;
  try {
    await fetch(`${origin}/tv/continue${profileQuery()}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...body, profileId: getActiveProfileId() }),
      cache: "no-store",
      keepalive: true,
    });
  } catch {
    /* offline / proxy down */
  }
}

export async function pullContinueWatchingFromProxy(): Promise<boolean> {
  const origin =
    tvProxyOriginSync() || (await resolveTvProxyOrigin().catch(() => null));
  if (!origin) return false;
  try {
    const res = await fetch(`${origin}/tv/continue${profileQuery()}`, {
      cache: "no-store",
    });
    if (!res.ok) return false;
    const data = (await res.json()) as { items?: ContinueWatchingEntry[] };
    const remote = Array.isArray(data.items) ? data.items : [];
    const merged = mergeByUpdatedAt(read(), remote);
    writeLocal(merged);
    return true;
  } catch {
    return false;
  }
}

function isFinished(entry: ContinueWatchingEntry): boolean {
  if (entry.duration > 0) {
    return entry.currentTime / entry.duration >= COMPLETE_AT;
  }
  return entry.progress >= COMPLETE_AT;
}

function catalogFromContinue(entry: ContinueWatchingEntry): CatalogItem {
  return {
    id: entry.id,
    media_type: entry.media_type,
    title: entry.title,
    overview: entry.overview,
    poster_url: entry.poster_url,
    backdrop_url: entry.backdrop_url,
    rating: entry.rating,
    year: entry.year,
  };
}

/** Persist a TV continue row pointed at a fresh episode (0% watched). */
function writeContinueAtEpisode(
  item: CatalogItem,
  season: number,
  episode: number,
  contentKind?: "anime" | "general"
): ContinueWatchingEntry {
  const itemId = normalizeId(item.id);
  const entry: ContinueWatchingEntry = {
    id: itemId,
    media_type: item.media_type,
    title: item.title,
    overview: item.overview || "",
    poster_url: item.poster_url,
    backdrop_url: item.backdrop_url,
    rating: item.rating,
    year: item.year,
    season,
    episode,
    progress: 0,
    currentTime: 0,
    duration: 0,
    ...(contentKind === "anime" || contentKind === "general"
      ? { contentKind }
      : {}),
    updatedAt: Date.now(),
  };
  clearDismissed(item.media_type, itemId);
  const next = read().filter(
    (e) =>
      !(e.media_type === item.media_type && normalizeId(e.id) === itemId)
  );
  next.unshift(entry);
  writeLocal(mergeByUpdatedAt(next, []));
  void pushOp({ op: "upsert", entry });
  return entry;
}

/**
 * After finishing a TV episode: keep the series on Continue Watching at the
 * next episode. Removes the row only when the series is actually done.
 */
function advanceContinueAfterTvEpisode(
  item: CatalogItem,
  finishedSeason: number,
  finishedEpisode: number,
  contentKind?: "anime" | "general"
): ContinueWatchingEntry {
  const optimistic = writeContinueAtEpisode(
    item,
    finishedSeason,
    finishedEpisode + 1,
    contentKind
  );

  void (async () => {
    let detail = item;
    try {
      if (!(Number(item.seasons) > 0)) {
        detail = await fetchCatalogDetail("tv", item.id);
      }
    } catch {
      /* thin item is enough for same-season next */
    }
    const next = await resolveNextEpisode(
      detail,
      finishedSeason,
      finishedEpisode
    );
    if (!next) {
      // Truly finished the series — now it belongs in Watched.
      markWatched(detail, 1);
      removeContinueWatching(item.media_type, item.id);
      return;
    }
    writeContinueAtEpisode(detail, next.season, next.episode, contentKind);
  })();

  return optimistic;
}

/** Ongoing only — finished movies move to Watched; TV advances to next ep. */
export function listContinueWatching(): ContinueWatchingEntry[] {
  const all = mergeByUpdatedAt(read(), []).sort(
    (a, b) => b.updatedAt - a.updatedAt
  );
  const ongoing: ContinueWatchingEntry[] = [];
  let cleaned = false;
  for (const entry of all) {
    if (!isFinished(entry)) {
      ongoing.push(entry);
      continue;
    }

    cleaned = true;

    if (entry.media_type === "tv") {
      markEpisodeWatched(
        entry.media_type,
        entry.id,
        entry.season ?? 1,
        entry.episode ?? 1,
        Math.max(entry.progress, COMPLETE_AT)
      );
      ongoing.push(
        advanceContinueAfterTvEpisode(
          catalogFromContinue(entry),
          entry.season ?? 1,
          entry.episode ?? 1,
          entry.contentKind
        )
      );
      continue;
    }

    markWatched(
      catalogFromContinue(entry),
      Math.max(entry.progress, COMPLETE_AT)
    );
    void pushOp({
      op: "remove",
      media_type: entry.media_type,
      id: entry.id,
    });
  }
  if (cleaned) {
    writeLocal(ongoing);
  }
  return ongoing;
}

export function getContinueWatching(
  mediaType: CatalogMediaType,
  id: number
): ContinueWatchingEntry | null {
  const want = normalizeId(id);
  return (
    listContinueWatching().find(
      (e) => e.media_type === mediaType && e.id === want
    ) ?? null
  );
}

export function removeContinueWatching(
  mediaType: CatalogMediaType,
  id: number
): void {
  const want = normalizeId(id);
  markDismissed(mediaType, want);
  writeLocal(
    read().filter(
      (e) => !(e.media_type === mediaType && normalizeId(e.id) === want)
    )
  );
  void pushOp({ op: "remove", media_type: mediaType, id: want });
}

export function clearContinueWatching(): void {
  const now = Date.now();
  const map = readDismissed();
  for (const e of read()) {
    map[entryKey(e)] = now;
  }
  writeDismissed(map);
  if (typeof window !== "undefined") {
    localStorage.setItem(clearedAtKey(), String(now));
  }
  writeLocal([]);
  void pushOp({ op: "clear" });
}

export function continueEntryToCatalogItem(
  entry: ContinueWatchingEntry
): CatalogItem {
  return {
    id: entry.id,
    media_type: entry.media_type,
    title: entry.title,
    overview: entry.overview,
    poster_url: entry.poster_url,
    backdrop_url: entry.backdrop_url,
    rating: entry.rating,
    year: entry.year,
  };
}

/** Format seconds as m:ss or h:mm:ss for continue meta. */
export function formatContinueTime(seconds: number): string {
  const t = Math.max(0, Math.floor(seconds || 0));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = t % 60;
  const p = (n: number) => (n < 10 ? `0${n}` : String(n));
  if (h > 0) return `${h}:${p(m)}:${p(s)}`;
  return `${m}:${p(s)}`;
}

/** Display progress 0–1 for the continue bar. */
export function continueBarProgress(entry: ContinueWatchingEntry): number {
  if (entry.duration > 0) {
    return Math.min(1, Math.max(0.01, entry.currentTime / entry.duration));
  }
  if (entry.currentTime > 0) {
    return Math.min(0.85, Math.max(0.04, entry.currentTime / TYPICAL_RUNTIME_SEC));
  }
  return Math.min(1, Math.max(0, entry.progress || 0));
}

export interface UpsertContinueWatchingInput {
  item: CatalogItem;
  season?: number;
  episode?: number;
  currentTime: number;
  duration: number;
  /** Force keep even under MIN_SAVE_SECONDS (e.g. TV handoff). */
  force?: boolean;
  /**
   * When true (default), never lower currentTime for the same episode
   * unless the new value is meaningfully higher or forceReplaceTime.
   */
  preservePosition?: boolean;
  /** Overwrite time even if lower (explicit seek save). */
  forceReplaceTime?: boolean;
  /** Persist anime/general so TV resolve stays on the right plugin. */
  contentKind?: "anime" | "general";
}

export function upsertContinueWatching(
  input: UpsertContinueWatchingInput
): ContinueWatchingEntry | null {
  const { item, season, episode, force } = input;
  const itemId = normalizeId(item.id);
  if (!itemId || !item.media_type) return null;

  const preservePosition = input.preservePosition !== false;
  let currentTime = Math.max(0, input.currentTime || 0);
  let duration = Math.max(0, input.duration || 0);

  const existing = getContinueWatching(item.media_type, itemId);
  const sameEpisode =
    item.media_type !== "tv" ||
    ((existing?.season ?? 1) === (season ?? 1) &&
      (existing?.episode ?? 1) === (episode ?? 1));

  if (existing && sameEpisode && preservePosition && !input.forceReplaceTime) {
    // Keep the better known mark — do not clobber with 5s / duration 0 seeds.
    if (currentTime < 15 && existing.currentTime > currentTime) {
      currentTime = existing.currentTime;
    }
    if (duration <= 0 && existing.duration > 0) {
      duration = existing.duration;
    }
  }

  // Switching episode must not inherit another mark's clock. Pass
  // forceReplaceTime when the new episode truly has a known position
  // (live progress, seek, or URL ?t=).
  if (existing && !sameEpisode && !input.forceReplaceTime) {
    currentTime = 0;
    duration = 0;
  }

  const progress = computeProgress(currentTime, duration);

  const contentKind =
    input.contentKind === "anime" || input.contentKind === "general"
      ? input.contentKind
      : existing?.contentKind === "anime" || existing?.contentKind === "general"
        ? existing.contentKind
        : undefined;

  if (progress >= COMPLETE_AT && duration > 0) {
    if (item.media_type === "tv") {
      const finishedSeason = season ?? 1;
      const finishedEpisode = episode ?? 1;
      markEpisodeWatched(
        item.media_type,
        itemId,
        finishedSeason,
        finishedEpisode,
        progress
      );
      // Episode done ≠ series done. Only markEpisodeWatched here; the series
      // lands in Bookmarks → Watched when advance finds no next episode.
      return advanceContinueAfterTvEpisode(
        item,
        finishedSeason,
        finishedEpisode,
        contentKind
      );
    }
    markWatched(
      {
        id: itemId,
        media_type: item.media_type,
        title: item.title,
        overview: item.overview || "",
        poster_url: item.poster_url,
        backdrop_url: item.backdrop_url,
        rating: item.rating,
        year: item.year,
      },
      progress
    );
    removeContinueWatching(item.media_type, itemId);
    return null;
  }

  if (!force && currentTime < MIN_SAVE_SECONDS && progress < 0.03) {
    return getContinueWatching(item.media_type, itemId);
  }

  const entry: ContinueWatchingEntry = {
    id: itemId,
    media_type: item.media_type,
    title: item.title,
    overview: item.overview || "",
    poster_url: item.poster_url,
    backdrop_url: item.backdrop_url,
    rating: item.rating,
    year: item.year,
    season: item.media_type === "tv" ? season ?? 1 : undefined,
    episode: item.media_type === "tv" ? episode ?? 1 : undefined,
    progress,
    currentTime,
    duration,
    ...(contentKind ? { contentKind } : {}),
    updatedAt: Date.now(),
  };

  clearDismissed(item.media_type, itemId);
  const next = read().filter(
    (e) =>
      !(e.media_type === item.media_type && normalizeId(e.id) === itemId)
  );
  next.unshift(entry);
  writeLocal(mergeByUpdatedAt(next, []));
  void pushOp({ op: "upsert", entry });
  return entry;
}

export function subscribeContinueWatching(cb: () => void): () => void {
  const onStorage = (e: StorageEvent) => {
    if (e.key === storageKey()) cb();
  };
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", onStorage);
  window.addEventListener("focus", cb);

  void pullContinueWatchingFromProxy().then((ok) => {
    if (ok) cb();
  });
  const interval = window.setInterval(() => {
    void pullContinueWatchingFromProxy().then((ok) => {
      if (ok) cb();
    });
  }, 8000);

  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", onStorage);
    window.removeEventListener("focus", cb);
    window.clearInterval(interval);
  };
}

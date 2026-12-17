import { apiUrl } from "@/lib/backend";
import { apiFetch } from "@/lib/ngrok";
import { normalizeServerMessage } from "@/lib/normalizeServerMessage";
import {
  clientCatalogAnime,
  clientCatalogAnimeTmdb,
  clientCatalogDetail,
  clientCatalogDiscover,
  clientCatalogDiscoverAnime,
  clientCatalogDiscoverAnimeTmdb,
  clientCatalogGenre,
  clientCatalogHome,
  clientCatalogRecommendations,
  clientCatalogSimilar,
  clientSearchAnime,
  clientSearchCatalog,
  clientTitleLogo,
  clientTvSeason,
  hasClientTmdbKey,
  type CatalogAnimeHome,
} from "@/lib/tmdbClient";

export type { CatalogAnimeHome };
import { isWebOsBuild, isWebOsPackaged } from "@/lib/webos";

export { isWebOsBuild, isWebOsPackaged };

export type CatalogMediaType = "movie" | "tv";

export interface CatalogPerson {
  id: number;
  name: string;
  character?: string;
  job?: string;
  profile_url: string | null;
}

export interface CatalogCompany {
  id: number;
  name: string;
  logo_url: string | null;
}

export interface CatalogItem {
  id: number;
  media_type: CatalogMediaType;
  title: string;
  overview: string;
  poster_url: string | null;
  backdrop_url: string | null;
  /** Official title / wordmark logo (TMDB images), when available. */
  logo_url?: string | null;
  rating: number;
  year: number | null;
  imdb_id?: string | null;
  seasons?: number;
  episodes?: number;
  runtime?: number;
  genres?: { id: number; name: string }[];
  tagline?: string;
  status?: string;
  release_date?: string | null;
  original_language?: string | null;
  original_title?: string | null;
  vote_count?: number;
  popularity?: number;
  homepage?: string | null;
  trailer_key?: string | null;
  trailer_name?: string | null;
  cast?: CatalogPerson[];
  crew?: CatalogPerson[];
  production_companies?: CatalogCompany[];
  networks?: CatalogCompany[];
  spoken_languages?: { english_name: string; iso_639_1: string }[];
  budget?: number;
  revenue?: number;
  origin_country?: string[];
}

/** Full TMDB detail payload used by the title modal. */
export type CatalogDetail = CatalogItem;

export interface CatalogRow {
  id: string;
  title: string;
  ranked: boolean;
  items: CatalogItem[];
}

export type Top10Category = "trending" | "movies" | "tv" | "anime";

export interface CatalogHome {
  genres: { id: number; name: string }[];
  hero: CatalogItem | null;
  top10?: {
    /** Mixed movies + TV from TMDB trending/all. */
    trending?: CatalogItem[];
    movies: CatalogItem[];
    tv: CatalogItem[];
    /** Mixed anime series + movies (interleaved). */
    anime: CatalogItem[];
  };
  rows: CatalogRow[];
}

export interface CatalogList {
  page: number;
  total_pages: number;
  total_results?: number;
  results: CatalogItem[];
  genres?: { id: number; name: string }[];
}

export type DiscoverSort =
  | "popular"
  | "trending"
  | "rating"
  | "newest"
  | "revenue";

export interface DiscoverParams {
  media?: CatalogMediaType;
  page?: number;
  sort?: DiscoverSort;
  genre?: number | null;
  /** AniList category name (anime browse). */
  genreName?: string | null;
  year?: number | null;
}

export interface CatalogEpisode {
  episode_number: number;
  name: string;
  overview: string;
  still_url: string | null;
  rating: number;
  /** Episode runtime in minutes when TMDB provides it. */
  runtime?: number;
}

function preferClientCatalog(): boolean {
  if (
    process.env.NEXT_PUBLIC_WEBOS === "1" ||
    process.env.NEXT_PUBLIC_TMDB_CLIENT === "1"
  ) {
    return true;
  }
  if (typeof window !== "undefined") {
    if (window.__OXIDE_TV__) return true;
    if (document.documentElement.classList.contains("webos-tv")) return true;
  }
  return false;
}

async function catalogJson<T>(path: string): Promise<T> {
  const res = await apiFetch(apiUrl(path));
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: "Catalog request failed" }));
    throw new Error(
      normalizeServerMessage(err.error || `Catalog request failed (${res.status})`)
    );
  }
  return res.json();
}

async function withClientFallback<T>(
  backend: () => Promise<T>,
  client: () => Promise<T>
): Promise<T> {
  if (preferClientCatalog() && hasClientTmdbKey()) {
    return client();
  }
  try {
    return await backend();
  } catch (err) {
    if (hasClientTmdbKey()) return client();
    throw err;
  }
}

/** In-memory TTL cache + in-flight dedupe so tab switches reuse catalog payloads. */
const CATALOG_TTL_MS = 10 * 60 * 1000;
const HOME_EVENT = "oxide-catalog-home";

type CacheEntry<T> = {
  data?: T;
  at: number;
  promise?: Promise<T>;
};

const catalogMemory = new Map<string, CacheEntry<unknown>>();

function cachePeek<T>(key: string): T | null {
  const entry = catalogMemory.get(key) as CacheEntry<T> | undefined;
  return entry?.data ?? null;
}

function cacheFresh<T>(key: string): T | null {
  const entry = catalogMemory.get(key) as CacheEntry<T> | undefined;
  if (!entry?.data) return null;
  if (Date.now() - entry.at > CATALOG_TTL_MS) return null;
  return entry.data;
}

function cacheSet<T>(key: string, data: T): void {
  const prev = catalogMemory.get(key) as CacheEntry<T> | undefined;
  catalogMemory.set(key, { data, at: Date.now(), promise: prev?.promise });
}

function cachedLoad<T>(key: string, loader: () => Promise<T>): Promise<T> {
  const fresh = cacheFresh<T>(key);
  if (fresh) return Promise.resolve(fresh);

  const existing = catalogMemory.get(key) as CacheEntry<T> | undefined;
  if (existing?.promise) return existing.promise;

  const promise: Promise<T> = loader()
    .then((data) => {
      catalogMemory.set(key, { data, at: Date.now() });
      return data;
    })
    .catch((err) => {
      const cur = catalogMemory.get(key) as CacheEntry<T> | undefined;
      const stale = cur?.data;
      if (cur && cur.promise === promise) {
        catalogMemory.set(key, {
          data: stale,
          at: cur.at ?? 0,
        });
      }
      // Stale-while-revalidate: keep serving the last good payload on refresh failure.
      if (stale !== undefined) return stale;
      throw err;
    });

  catalogMemory.set(key, {
    data: existing?.data,
    at: existing?.at ?? 0,
    promise,
  });
  return promise;
}

/** Sync peek for instant paint when remounting tabs (may be stale). */
export function peekCatalogHome(): CatalogHome | null {
  return cachePeek<CatalogHome>("home");
}

export function peekCatalogAnime(): CatalogAnimeHome | null {
  return cachePeek<CatalogAnimeHome>("anime");
}

export function subscribeCatalogHome(
  listener: (home: CatalogHome) => void
): () => void {
  if (typeof window === "undefined") return () => undefined;
  const onEvent = (ev: Event) => {
    const detail = (ev as CustomEvent<CatalogHome>).detail;
    if (detail) listener(detail);
  };
  window.addEventListener(HOME_EVENT, onEvent);
  return () => window.removeEventListener(HOME_EVENT, onEvent);
}

function publishCatalogHome(home: CatalogHome): void {
  cacheSet("home", home);
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(HOME_EVENT, { detail: home }));
}

async function loadCatalogHomeUncached(): Promise<CatalogHome> {
  const home = await withClientFallback<CatalogHome>(
    () => catalogJson<CatalogHome>("/catalog/home"),
    () => clientCatalogHome()
  );
  // Prefer AniList for Top 10 Anime, but never block first paint on it.
  void enrichHomeAnimeTop10(home);
  return home;
}

async function enrichHomeAnimeTop10(home: CatalogHome): Promise<void> {
  try {
    const { clientCatalogAnimeTop10 } = await import("@/lib/anilistClient");
    const anime = await Promise.race([
      clientCatalogAnimeTop10(10),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("AniList timeout")), 5000)
      ),
    ]);
    if (anime.length === 0) return;
    const next: CatalogHome = {
      ...home,
      top10: {
        trending: home.top10?.trending ?? [],
        movies: home.top10?.movies ?? [],
        tv: home.top10?.tv ?? [],
        anime,
      },
    };
    publishCatalogHome(next);
  } catch {
    /* keep TMDB / backend anime top10 */
  }
}

export function fetchCatalogHome(): Promise<CatalogHome> {
  return cachedLoad("home", loadCatalogHomeUncached);
}

export function searchCatalog(q: string, page = 1): Promise<CatalogList> {
  return withClientFallback(
    () => {
      const params = new URLSearchParams({ q, page: String(page) });
      return catalogJson(`/catalog/search?${params}`);
    },
    () => clientSearchCatalog(q, page)
  );
}

/** Anime tab search — AniList / animation-only results. */
export function searchCatalogAnime(
  q: string,
  page = 1
): Promise<CatalogList> {
  return clientSearchAnime(q, page);
}

export function fetchCatalogGenre(
  id: number,
  media: CatalogMediaType = "movie",
  page = 1
): Promise<CatalogList> {
  return withClientFallback(
    () => {
      const params = new URLSearchParams({
        id: String(id),
        media,
        page: String(page),
      });
      return catalogJson(`/catalog/genre?${params}`);
    },
    () => clientCatalogGenre(id, media, page)
  );
}

function discoverCacheKey(prefix: string, opts: DiscoverParams): string {
  return [
    prefix,
    opts.media ?? "movie",
    opts.page ?? 1,
    opts.sort ?? "popular",
    opts.genre ?? "",
    opts.genreName ?? "",
    opts.year ?? "",
  ].join(":");
}

export function fetchCatalogDiscover(
  opts: DiscoverParams = {}
): Promise<CatalogList> {
  return cachedLoad(discoverCacheKey("discover", opts), () =>
    withClientFallback(
      () => {
        const params = new URLSearchParams({
          media: opts.media ?? "movie",
          page: String(opts.page ?? 1),
          sort: opts.sort ?? "popular",
        });
        if (opts.genre) params.set("genre", String(opts.genre));
        if (opts.year) params.set("year", String(opts.year));
        return catalogJson(`/catalog/discover?${params}`);
      },
      () => clientCatalogDiscover(opts)
    )
  );
}

/** Anime tab browse — AniList first, TMDB Japanese animation as fallback. */
export function fetchCatalogDiscoverAnime(
  opts: DiscoverParams = {}
): Promise<CatalogList> {
  return cachedLoad(discoverCacheKey("discover-anime", opts), () =>
    clientCatalogDiscoverAnime(opts).catch(() =>
      clientCatalogDiscoverAnimeTmdb(opts)
    )
  );
}

export function fetchCatalogAnime(): Promise<CatalogAnimeHome> {
  // Anime tab prefers AniList rankings (trending / score / popularity).
  // Falls back to backend or TMDB discover if AniList is unreachable.
  return cachedLoad("anime", () =>
    clientCatalogAnime().catch(() =>
      withClientFallback(
        () => catalogJson("/catalog/anime"),
        () => clientCatalogAnimeTmdb()
      )
    )
  );
}

export function fetchCatalogDetail(
  media: CatalogMediaType,
  id: number
): Promise<CatalogDetail> {
  return withClientFallback(
    () => catalogJson(`/catalog/${media}/${id}`),
    () => clientCatalogDetail(media, id)
  );
}

/** TMDB title / wordmark logo for hero (and similar) surfaces. */
export async function fetchTitleLogo(
  media: CatalogMediaType,
  id: number
): Promise<string | null> {
  if (hasClientTmdbKey()) {
    try {
      return await clientTitleLogo(media, id);
    } catch {
      /* fall through to detail */
    }
  }
  try {
    const detail = await fetchCatalogDetail(media, id);
    return detail.logo_url ?? null;
  } catch {
    return null;
  }
}

/** TMDB recommendations based on a finished title. */
export function fetchCatalogRecommendations(
  media: CatalogMediaType,
  id: number,
  page = 1
): Promise<CatalogList> {
  const p = Math.max(1, page);
  return withClientFallback(
    () =>
      catalogJson(
        `/catalog/${media}/${id}/recommendations?page=${encodeURIComponent(String(p))}`
      ),
    () => clientCatalogRecommendations(media, id, p)
  );
}

/** TMDB similar titles (fallback when recommendations are exhausted). */
export function fetchCatalogSimilar(
  media: CatalogMediaType,
  id: number,
  page = 1
): Promise<CatalogList> {
  const p = Math.max(1, page);
  return withClientFallback(
    () =>
      catalogJson(
        `/catalog/${media}/${id}/similar?page=${encodeURIComponent(String(p))}`
      ),
    () => clientCatalogSimilar(media, id, p)
  );
}

export function fetchTvSeason(
  id: number,
  season: number
): Promise<{ season_number: number; name: string; episodes: CatalogEpisode[] }> {
  return withClientFallback(
    () => catalogJson(`/catalog/tv/${id}/season/${season}`),
    () => clientTvSeason(id, season)
  );
}

function isStaticSoloExport(): boolean {
  return (
    process.env.NEXT_PUBLIC_WEBOS === "1" ||
    process.env.NEXT_PUBLIC_DESKTOP === "1" ||
    isWebOsPackaged()
  );
}

export type SoloContentKind = "anime" | "general";

export type SoloPathOptions = {
  contentKind?: SoloContentKind;
};

/** Title detail page (modal fallback that works with native Magic Remote link activation). */
export function soloTitlePath(
  media: CatalogMediaType,
  id: number,
  options?: SoloPathOptions
): string {
  const params = new URLSearchParams({
    media,
    id: String(id),
  });
  if (options?.contentKind === "anime") params.set("content", "anime");
  if (process.env.NEXT_PUBLIC_WEBOS === "1") params.set("tv", "1");
  return `/solo/title/?${params}`;
}

export function soloWatchPath(
  media: CatalogMediaType,
  id: number,
  season?: number,
  episode?: number,
  resumeSeconds?: number,
  options?: SoloPathOptions
): string {
  // Static export (webOS / desktop) has no dynamic /solo/watch/:media/:id routes.
  if (isStaticSoloExport()) {
    const params = new URLSearchParams({
      media,
      id: String(id),
    });
    if (process.env.NEXT_PUBLIC_WEBOS === "1") params.set("tv", "1");
    if (options?.contentKind === "anime") params.set("content", "anime");
    if (media === "tv") {
      params.set("s", String(season ?? 1));
      params.set("e", String(episode ?? 1));
    }
    if (resumeSeconds != null && resumeSeconds >= 5) {
      params.set("t", String(Math.floor(resumeSeconds)));
    }
    try {
      // Lazy import avoided: keep prefs optional so catalog stays isomorphic.
      if (typeof window !== "undefined") {
        const raw = localStorage.getItem("oxide_playback_prefs");
        if (raw) {
          const prefs = JSON.parse(raw) as { audio?: string; subs?: string };
          if (prefs.audio) params.set("audio", prefs.audio);
          if (prefs.subs) params.set("subs", prefs.subs);
        }
      }
    } catch {
      /* ignore */
    }
    return `/solo/watch/?${params}`;
  }

  const base = `/solo/watch/${media}/${id}`;
  const params = new URLSearchParams();
  if (media === "tv") {
    params.set("s", String(season ?? 1));
    params.set("e", String(episode ?? 1));
  }
  if (options?.contentKind === "anime") params.set("content", "anime");
  if (resumeSeconds != null && resumeSeconds >= 5) {
    params.set("t", String(Math.floor(resumeSeconds)));
  }
  const qs = params.toString();
  return qs ? `${base}?${qs}` : base;
}

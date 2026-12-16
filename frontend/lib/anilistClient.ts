import type { CatalogItem, CatalogMediaType } from "@/lib/catalog";

const ANILIST_API = "https://graphql.anilist.co";

function hasTmdbKey(): boolean {
  return (process.env.NEXT_PUBLIC_TMDB_API_KEY || "").trim().length > 0;
}

type AniFormat =
  | "TV"
  | "TV_SHORT"
  | "MOVIE"
  | "SPECIAL"
  | "OVA"
  | "ONA"
  | "MUSIC";

interface AniTitle {
  romaji?: string | null;
  english?: string | null;
  native?: string | null;
}

interface AniMedia {
  id: number;
  idMal?: number | null;
  title?: AniTitle | null;
  format?: AniFormat | null;
  description?: string | null;
  coverImage?: { large?: string | null; extraLarge?: string | null } | null;
  bannerImage?: string | null;
  averageScore?: number | null;
  episodes?: number | null;
  duration?: number | null;
  genres?: string[] | null;
  startDate?: { year?: number | null } | null;
  popularity?: number | null;
  status?: string | null;
}

interface AniPageInfo {
  total?: number | null;
  currentPage?: number | null;
  lastPage?: number | null;
  hasNextPage?: boolean | null;
}

interface AniPage {
  pageInfo?: AniPageInfo | null;
  media?: (AniMedia | null)[] | null;
}

const MEDIA_FIELDS = `
  id
  idMal
  title { romaji english native }
  format
  description(asHtml: false)
  coverImage { large extraLarge }
  bannerImage
  averageScore
  episodes
  duration
  genres
  startDate { year }
  popularity
  status
`;

const HOME_QUERY = `
query AnimeHome(
  $page: Int = 1,
  $perPage: Int = 20,
  $seriesFormats: [MediaFormat],
  $movieFormats: [MediaFormat]
) {
  trending: Page(page: $page, perPage: $perPage) {
    media(type: ANIME, sort: TRENDING_DESC, isAdult: false) {
      ${MEDIA_FIELDS}
    }
  }
  popularSeries: Page(page: $page, perPage: $perPage) {
    media(
      type: ANIME
      sort: POPULARITY_DESC
      isAdult: false
      format_in: $seriesFormats
    ) {
      ${MEDIA_FIELDS}
    }
  }
  topSeries: Page(page: $page, perPage: $perPage) {
    media(
      type: ANIME
      sort: SCORE_DESC
      isAdult: false
      format_in: $seriesFormats
    ) {
      ${MEDIA_FIELDS}
    }
  }
  popularMovies: Page(page: $page, perPage: $perPage) {
    media(
      type: ANIME
      sort: POPULARITY_DESC
      isAdult: false
      format_in: $movieFormats
    ) {
      ${MEDIA_FIELDS}
    }
  }
  topMovies: Page(page: $page, perPage: $perPage) {
    media(
      type: ANIME
      sort: SCORE_DESC
      isAdult: false
      format_in: $movieFormats
    ) {
      ${MEDIA_FIELDS}
    }
  }
  newest: Page(page: $page, perPage: $perPage) {
    media(
      type: ANIME
      sort: START_DATE_DESC
      isAdult: false
      status_in: [RELEASING, FINISHED]
    ) {
      ${MEDIA_FIELDS}
    }
  }
  favourites: Page(page: $page, perPage: $perPage) {
    media(type: ANIME, sort: FAVOURITES_DESC, isAdult: false) {
      ${MEDIA_FIELDS}
    }
  }
}
`;

const SERIES_FORMATS: AniFormat[] = [
  "TV",
  "TV_SHORT",
  "ONA",
  "OVA",
  "SPECIAL",
];
const MOVIE_FORMATS: AniFormat[] = ["MOVIE"];

function stripHtml(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/?[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function pickTitle(title?: AniTitle | null): string {
  return (
    title?.english?.trim() ||
    title?.romaji?.trim() ||
    title?.native?.trim() ||
    "Untitled"
  );
}

function formatToMediaType(format?: AniFormat | null): CatalogMediaType {
  return format === "MOVIE" ? "movie" : "tv";
}

function mapAniMedia(raw: AniMedia): CatalogItem | null {
  const id = Number(raw.id);
  if (!Number.isFinite(id)) return null;
  const media_type = formatToMediaType(raw.format);
  const score = Number(raw.averageScore ?? 0);
  const rating = score > 0 ? Math.round(score) / 10 : 0;
  const poster = raw.coverImage?.extraLarge || raw.coverImage?.large || null;
  const overview = raw.description ? stripHtml(raw.description) : "";

  return {
    // Temporary AniList id — replaced with TMDB id when resolved.
    id,
    media_type,
    title: pickTitle(raw.title),
    overview,
    poster_url: poster,
    backdrop_url: raw.bannerImage || poster,
    rating,
    year: raw.startDate?.year ?? null,
    episodes: raw.episodes ?? undefined,
    runtime: raw.duration ?? undefined,
    genres: (raw.genres || []).map((name, i) => ({ id: i + 1, name })),
    popularity: raw.popularity ?? undefined,
    original_title: raw.title?.romaji || raw.title?.native || null,
    status: raw.status || undefined,
  };
}

async function anilistRequest<T>(
  query: string,
  variables?: Record<string, unknown>,
  timeoutMs = 8_000
): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  let res: Response;
  try {
    res = await fetch(ANILIST_API, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({ query, variables }),
      signal: ctrl.signal,
    });
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) {
    throw new Error(`AniList returned ${res.status}`);
  }
  const json = (await res.json()) as {
    data?: T;
    errors?: { message?: string }[];
  };
  if (json.errors?.length) {
    throw new Error(json.errors[0]?.message || "AniList query failed");
  }
  if (!json.data) throw new Error("AniList returned no data");
  return json.data;
}

async function tmdbSearchRaw(
  path: string,
  query: Record<string, string>
): Promise<Record<string, unknown> | null> {
  try {
    const { canUseTvTmdbProxy, tvTmdbGet } = await import("@/lib/tvTmdbProxy");
    if (canUseTvTmdbProxy()) {
      const proxied = await tvTmdbGet(path, query);
      if (proxied) return proxied;
      if (
        typeof window !== "undefined" &&
        window.location.protocol === "file:"
      ) {
        return null;
      }
    } else if (
      typeof window !== "undefined" &&
      window.location.protocol === "file:"
    ) {
      return null;
    }
  } catch {
    /* fall through to direct TMDB */
  }

  if (!hasTmdbKey()) return null;
  const key = (process.env.NEXT_PUBLIC_TMDB_API_KEY || "").trim();
  const url = new URL(`https://api.themoviedb.org/3${path}`);
  const headers: HeadersInit = { Accept: "application/json" };
  if (key.startsWith("eyJ") || key.length > 40) {
    headers.Authorization = `Bearer ${key}`;
  } else {
    url.searchParams.set("api_key", key);
  }
  for (const [k, v] of Object.entries(query)) {
    url.searchParams.set(k, v);
  }
  const res = await fetch(url.toString());
  if (!res.ok) return null;
  return (await res.json()) as Record<string, unknown>;
}

function yearOf(
  raw: Record<string, unknown>,
  media: CatalogMediaType
): number | null {
  const date =
    media === "movie"
      ? (raw.release_date as string | undefined)
      : (raw.first_air_date as string | undefined);
  if (!date || date.length < 4) return null;
  const y = Number(date.slice(0, 4));
  return Number.isFinite(y) ? y : null;
}

function scoreCandidate(
  raw: Record<string, unknown>,
  media: CatalogMediaType,
  wantTitle: string,
  wantYear: number | null
): number {
  const name = String(
    media === "movie" ? raw.title ?? "" : raw.name ?? ""
  ).toLowerCase();
  const original = String(
    media === "movie" ? raw.original_title ?? "" : raw.original_name ?? ""
  ).toLowerCase();
  const q = wantTitle.toLowerCase();
  let score = 0;
  if (name === q || original === q) score += 50;
  else if (name.includes(q) || q.includes(name)) score += 20;
  const y = yearOf(raw, media);
  if (wantYear && y) {
    if (y === wantYear) score += 30;
    else if (Math.abs(y - wantYear) <= 1) score += 10;
    else score -= 15;
  }
  if (raw.original_language === "ja") score += 15;
  const genreIds = Array.isArray(raw.genre_ids)
    ? (raw.genre_ids as number[])
    : [];
  if (genreIds.includes(16)) score += 10;
  score += Number(raw.popularity ?? 0) / 100;
  return score;
}

const resolveCache = new Map<string, number>();
const RESOLVE_CACHE_KEY = "oxide_anilist_tmdb_map_v1";

function cacheKey(aniId: number, media: CatalogMediaType): string {
  return `${media}:${aniId}`;
}

function readPersistedCache(): void {
  if (typeof sessionStorage === "undefined" || resolveCache.size > 0) return;
  try {
    const raw = sessionStorage.getItem(RESOLVE_CACHE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Record<string, number>;
    for (const [k, v] of Object.entries(parsed)) {
      if (Number.isFinite(v)) resolveCache.set(k, v);
    }
  } catch {
    /* ignore */
  }
}

function persistCache(): void {
  if (typeof sessionStorage === "undefined") return;
  try {
    const obj: Record<string, number> = {};
    for (const [k, v] of resolveCache) obj[k] = v;
    sessionStorage.setItem(RESOLVE_CACHE_KEY, JSON.stringify(obj));
  } catch {
    /* ignore quota */
  }
}

async function resolveTmdbId(
  aniId: number,
  item: CatalogItem,
  titles: string[]
): Promise<number | null> {
  readPersistedCache();
  const key = cacheKey(aniId, item.media_type);
  const cached = resolveCache.get(key);
  if (cached) return cached;

  const media = item.media_type;
  const path = media === "movie" ? "/search/movie" : "/search/tv";
  let best: { id: number; score: number } | null = null;

  for (const title of titles) {
    if (!title.trim()) continue;
    const data = await tmdbSearchRaw(path, {
      query: title,
      include_adult: "false",
      page: "1",
    });
    const results = Array.isArray(data?.results) ? data!.results : [];
    for (const raw of results as Record<string, unknown>[]) {
      const id = Number(raw.id);
      if (!Number.isFinite(id)) continue;
      const s = scoreCandidate(raw, media, title, item.year);
      if (!best || s > best.score) best = { id, score: s };
    }
    if (best && best.score >= 60) break;
  }

  if (!best || best.score < 25) return null;
  resolveCache.set(key, best.id);
  return best.id;
}

async function mapPool<T>(
  items: T[],
  concurrency: number,
  fn: (item: T) => Promise<void>
): Promise<void> {
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      await fn(items[i]);
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(concurrency, items.length || 1) }, () =>
      worker()
    )
  );
}

function pageMedia(page?: AniPage | null): AniMedia[] {
  return (page?.media || []).filter((m): m is AniMedia => !!m);
}

function dedupeById(items: CatalogItem[]): CatalogItem[] {
  const seen = new Set<number>();
  const out: CatalogItem[] = [];
  for (const item of items) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    out.push(item);
  }
  return out;
}

export interface AniListAnimeHome {
  trending: CatalogItem[];
  popular_tv: CatalogItem[];
  top_rated_tv: CatalogItem[];
  popular_movies: CatalogItem[];
  top_rated_movies: CatalogItem[];
  newest: CatalogItem[];
  favourites: CatalogItem[];
}

const SEARCH_QUERY = `
query AnimeSearch($q: String, $page: Int = 1, $perPage: Int = 24) {
  Page(page: $page, perPage: $perPage) {
    pageInfo { total currentPage lastPage hasNextPage }
    media(
      type: ANIME
      search: $q
      isAdult: false
      sort: SEARCH_MATCH
    ) {
      ${MEDIA_FIELDS}
    }
  }
}
`;

const DISCOVER_QUERY = `
query AnimeDiscover(
  $page: Int = 1,
  $perPage: Int = 24,
  $sort: [MediaSort],
  $formats: [MediaFormat],
  $statuses: [MediaStatus],
  $genres: [String]
) {
  Page(page: $page, perPage: $perPage) {
    pageInfo { total currentPage lastPage hasNextPage }
    media(
      type: ANIME
      isAdult: false
      sort: $sort
      format_in: $formats
      status_in: $statuses
      genre_in: $genres
    ) {
      ${MEDIA_FIELDS}
    }
  }
}
`;

const GENRE_QUERY = `
query AnimeGenres {
  GenreCollection
}
`;

/** Stable AniList category list for Filters (fallback if GenreCollection fails). */
const ANIME_GENRE_FALLBACK = [
  "Action",
  "Adventure",
  "Comedy",
  "Drama",
  "Ecchi",
  "Fantasy",
  "Horror",
  "Mahou Shoujo",
  "Mecha",
  "Music",
  "Mystery",
  "Psychological",
  "Romance",
  "Sci-Fi",
  "Slice of Life",
  "Sports",
  "Supernatural",
  "Thriller",
];

type AniDiscoverSort =
  | "POPULARITY_DESC"
  | "SCORE_DESC"
  | "START_DATE_DESC"
  | "TRENDING_DESC";

async function resolveAniPage(
  media: AniMedia[],
  concurrency = 6
): Promise<CatalogItem[]> {
  const byAniId = new Map<number, CatalogItem>();
  await mapPool(media, concurrency, async (src) => {
    const base = mapAniMedia(src);
    if (!base) return;
    const titles = [
      src.title?.english,
      src.title?.romaji,
      src.title?.native,
      base.title,
    ].filter((t): t is string => Boolean(t && t.trim()));
    const uniqueTitles = [...new Set(titles.map((t) => t.trim()))];
    const tmdbId = await resolveTmdbId(src.id, base, uniqueTitles);
    if (!tmdbId) return;
    byAniId.set(src.id, { ...base, id: tmdbId });
  });
  persistCache();
  return dedupeById(
    media
      .map((m) => byAniId.get(m.id) ?? null)
      .filter((item): item is CatalogItem => Boolean(item))
  );
}

function pageMeta(
  page: AniPage | undefined,
  fallbackPage: number,
  perPage: number,
  resultCount: number
): { page: number; total_pages: number; total_results: number } {
  const info = page?.pageInfo;
  const current = Number(info?.currentPage ?? fallbackPage) || fallbackPage;
  const last = Number(info?.lastPage ?? 0);
  const total = Number(info?.total ?? 0);
  const hasNext = Boolean(info?.hasNextPage);
  const totalPages =
    last > 0
      ? last
      : hasNext || resultCount >= perPage
        ? current + 1
        : current;
  return {
    page: current,
    total_pages: Math.max(1, totalPages),
    total_results: total > 0 ? total : resultCount,
  };
}

/** Search anime via AniList, resolved to TMDB ids for playback. */
export async function clientSearchAnimeAniList(
  q: string,
  page = 1
): Promise<{
  results: CatalogItem[];
  page: number;
  total_pages: number;
  total_results?: number;
}> {
  const trimmed = q.trim();
  if (!trimmed) return { results: [], page, total_pages: 0 };

  const perPage = 24;
  const data = await anilistRequest<{ Page: AniPage }>(SEARCH_QUERY, {
    q: trimmed,
    page,
    perPage,
  });
  const media = pageMedia(data.Page);
  const ordered = await resolveAniPage(media);
  const meta = pageMeta(data.Page, page, perPage, ordered.length);
  return { results: ordered, ...meta };
}

/** AniList genre / category names for anime Filters. */
export async function clientAniListGenres(): Promise<
  { id: number; name: string }[]
> {
  try {
    const data = await anilistRequest<{ GenreCollection?: string[] | null }>(
      GENRE_QUERY
    );
    const names = (data.GenreCollection || []).filter(
      (n): n is string => typeof n === "string" && n.trim().length > 0
    );
    if (names.length > 0) {
      return names.map((name, i) => ({ id: i + 1, name }));
    }
  } catch {
    /* use fallback */
  }
  return ANIME_GENRE_FALLBACK.map((name, i) => ({ id: i + 1, name }));
}

/** Paginated anime browse via AniList (series or movies), TMDB ids for playback. */
export async function clientDiscoverAnimeAniList(opts: {
  media?: CatalogMediaType;
  page?: number;
  sort?: "popular" | "trending" | "rating" | "newest" | "revenue";
  genreName?: string | null;
}): Promise<{
  results: CatalogItem[];
  page: number;
  total_pages: number;
  total_results?: number;
  genres?: { id: number; name: string }[];
}> {
  const page = opts.page ?? 1;
  const perPage = 24;
  const media = opts.media ?? "tv";
  const sortMap: Record<string, AniDiscoverSort> = {
    popular: "POPULARITY_DESC",
    trending: "TRENDING_DESC",
    rating: "SCORE_DESC",
    newest: "START_DATE_DESC",
    revenue: "POPULARITY_DESC",
  };
  const sort = sortMap[opts.sort ?? "popular"] ?? "POPULARITY_DESC";
  const formats = media === "movie" ? MOVIE_FORMATS : SERIES_FORMATS;
  const genreName = opts.genreName?.trim() || null;

  const data = await anilistRequest<{ Page: AniPage }>(DISCOVER_QUERY, {
    page,
    perPage,
    sort: [sort],
    formats,
    // Avoid undated TBA titles floating to the top of "Newest".
    statuses:
      sort === "START_DATE_DESC" ? ["RELEASING", "FINISHED"] : undefined,
    genres: genreName ? [genreName] : undefined,
  });
  const raw = pageMedia(data.Page);
  const ordered = await resolveAniPage(raw);
  const meta = pageMeta(data.Page, page, perPage, ordered.length);
  return { results: ordered, ...meta };
}

/** Home Top 10 anime — AniList trending, resolved to TMDB ids. */
export async function clientCatalogAnimeTop10(
  limit = 10
): Promise<CatalogItem[]> {
  const perPage = Math.max(limit * 2, 20);
  const data = await anilistRequest<{ Page: AniPage }>(DISCOVER_QUERY, {
    page: 1,
    perPage,
    sort: ["TRENDING_DESC"],
  });
  const ordered = await resolveAniPage(pageMedia(data.Page));
  return ordered.slice(0, limit);
}

/** Anime home rows ranked via AniList, with TMDB ids for playback. */
export async function clientCatalogAnimeAniList(): Promise<AniListAnimeHome> {
  const data = await anilistRequest<{
    trending: AniPage;
    popularSeries: AniPage;
    topSeries: AniPage;
    popularMovies: AniPage;
    topMovies: AniPage;
    newest: AniPage;
    favourites: AniPage;
  }>(HOME_QUERY, {
    page: 1,
    perPage: 16,
    seriesFormats: SERIES_FORMATS,
    movieFormats: MOVIE_FORMATS,
  });

  const buckets = {
    trending: pageMedia(data.trending),
    popular_tv: pageMedia(data.popularSeries),
    top_rated_tv: pageMedia(data.topSeries),
    popular_movies: pageMedia(data.popularMovies),
    top_rated_movies: pageMedia(data.topMovies),
    newest: pageMedia(data.newest),
    favourites: pageMedia(data.favourites),
  };

  const allMedia = new Map<number, AniMedia>();
  for (const list of Object.values(buckets)) {
    for (const m of list) allMedia.set(m.id, m);
  }

  const aniToItem = new Map<number, CatalogItem>();
  await mapPool([...allMedia.values()], 8, async (src) => {
    const base = mapAniMedia(src);
    if (!base) return;
    const titles = [
      src.title?.english,
      src.title?.romaji,
      src.title?.native,
      base.title,
    ].filter((t): t is string => Boolean(t && t.trim()));
    // Prefer unique titles only (english often equals romaji).
    const uniqueTitles = [...new Set(titles.map((t) => t.trim()))];
    const tmdbId = await resolveTmdbId(src.id, base, uniqueTitles);
    if (!tmdbId) return;
    aniToItem.set(src.id, { ...base, id: tmdbId });
  });
  persistCache();

  const take = (media: AniMedia[], limit = 16) =>
    dedupeById(
      media
        .map((m) => aniToItem.get(m.id))
        .filter((item): item is CatalogItem => !!item)
    ).slice(0, limit);

  return {
    trending: take(buckets.trending),
    popular_tv: take(buckets.popular_tv, 12),
    top_rated_tv: take(buckets.top_rated_tv),
    popular_movies: take(buckets.popular_movies, 12),
    top_rated_movies: take(buckets.top_rated_movies),
    newest: take(buckets.newest),
    favourites: take(buckets.favourites),
  };
}

const USER_COMPLETED_QUERY = `
query UserCompleted($userName: String) {
  MediaListCollection(userName: $userName, type: ANIME, status: COMPLETED) {
    lists {
      entries {
        score
        updatedAt
        completedAt { year month day }
        media {
          ${MEDIA_FIELDS}
        }
      }
    }
  }
}
`;

export type AniListUserCompletedEntry = {
  item: CatalogItem;
  /** AniList user score 0–100. */
  score: number | null;
  completedAtMs: number | null;
};

function completedAtMs(raw?: {
  year?: number | null;
  month?: number | null;
  day?: number | null;
} | null): number | null {
  const y = Number(raw?.year ?? 0);
  if (!Number.isFinite(y) || y < 1900) return null;
  const m = Math.max(1, Math.min(12, Number(raw?.month ?? 1)));
  const d = Math.max(1, Math.min(31, Number(raw?.day ?? 1)));
  const ms = Date.UTC(y, m - 1, d);
  return Number.isFinite(ms) ? ms : null;
}

/**
 * Public AniList COMPLETED list for a username, resolved to TMDB catalog items.
 * No OAuth — same read-only pattern as Letterboxd username sync.
 */
export async function clientFetchAniListUserCompleted(
  userName: string,
  limit = 200
): Promise<AniListUserCompletedEntry[]> {
  const clean = userName.trim().replace(/^@/, "");
  if (!clean) throw new Error("Enter your AniList username");

  type ListEntry = {
    score?: number | null;
    updatedAt?: number | null;
    completedAt?: {
      year?: number | null;
      month?: number | null;
      day?: number | null;
    } | null;
    media?: AniMedia | null;
  };

  const data = await anilistRequest<{
    MediaListCollection?: {
      lists?: Array<{ entries?: (ListEntry | null)[] | null } | null> | null;
    } | null;
  }>(USER_COMPLETED_QUERY, { userName: clean }, 20_000);

  const collection = data.MediaListCollection;
  if (!collection) {
    throw new Error(
      `AniList user “${clean}” not found, or their anime list is private`
    );
  }

  const rawEntries: ListEntry[] = [];
  for (const list of collection.lists || []) {
    for (const entry of list?.entries || []) {
      if (!entry?.media?.id) continue;
      rawEntries.push(entry);
      if (rawEntries.length >= limit) break;
    }
    if (rawEntries.length >= limit) break;
  }

  if (rawEntries.length === 0) {
    throw new Error(`No completed anime found for @${clean}`);
  }

  // Newest completed / updated first so sync prefers recent watches.
  rawEntries.sort((a, b) => {
    const aMs =
      completedAtMs(a.completedAt) ??
      (typeof a.updatedAt === "number" ? a.updatedAt * 1000 : 0);
    const bMs =
      completedAtMs(b.completedAt) ??
      (typeof b.updatedAt === "number" ? b.updatedAt * 1000 : 0);
    return bMs - aMs;
  });

  const media = rawEntries
    .map((e) => e.media)
    .filter((m): m is AniMedia => Boolean(m?.id));

  const mapped = new Map<number, CatalogItem>();
  await mapPool(media, 6, async (src) => {
    const base = mapAniMedia(src);
    if (!base) return;
    const titles = [
      src.title?.english,
      src.title?.romaji,
      src.title?.native,
      base.title,
    ].filter((t): t is string => Boolean(t && t.trim()));
    const uniqueTitles = [...new Set(titles.map((t) => t.trim()))];
    const tmdbId = await resolveTmdbId(src.id, base, uniqueTitles);
    if (!tmdbId) return;
    mapped.set(src.id, { ...base, id: tmdbId });
  });
  persistCache();

  const out: AniListUserCompletedEntry[] = [];
  const seenTmdb = new Set<string>();
  for (const entry of rawEntries) {
    const src = entry.media;
    if (!src?.id) continue;
    const item = mapped.get(src.id);
    if (!item?.id) continue;
    const key = `${item.media_type}:${item.id}`;
    if (seenTmdb.has(key)) continue;
    seenTmdb.add(key);
    const score =
      typeof entry.score === "number" && entry.score > 0 ? entry.score : null;
    out.push({
      item,
      score,
      completedAtMs:
        completedAtMs(entry.completedAt) ??
        (typeof entry.updatedAt === "number"
          ? entry.updatedAt * 1000
          : null),
    });
  }
  return out;
}

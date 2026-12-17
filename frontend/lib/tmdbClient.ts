import type {
  CatalogHome,
  CatalogItem,
  CatalogList,
  CatalogMediaType,
  DiscoverParams,
  DiscoverSort,
} from "@/lib/catalog";

const TMDB_API = "https://api.themoviedb.org/3";
const TMDB_IMG = "https://image.tmdb.org/t/p";

export function getClientTmdbKey(): string {
  return (process.env.NEXT_PUBLIC_TMDB_API_KEY || "").trim();
}

export function hasClientTmdbKey(): boolean {
  return getClientTmdbKey().length > 0;
}

function yearFromDate(date?: string | null): number | null {
  if (!date || date.length < 4) return null;
  const y = Number(date.slice(0, 4));
  return Number.isFinite(y) ? y : null;
}

function mapItem(
  raw: Record<string, unknown>,
  fallbackType?: CatalogMediaType
): CatalogItem | null {
  const mediaType = (raw.media_type as string | undefined) || fallbackType;
  // Multi-search returns people; never treat name-only people as TV.
  if (mediaType === "person") return null;
  const type: CatalogMediaType | null =
    mediaType === "movie"
      ? "movie"
      : mediaType === "tv"
        ? "tv"
        : raw.title
          ? "movie"
          : raw.name
            ? "tv"
            : fallbackType === "movie" || fallbackType === "tv"
              ? fallbackType
              : null;
  if (!type) return null;
  const id = Number(raw.id);
  if (!Number.isFinite(id)) return null;
  const title =
    (type === "movie" ? (raw.title as string) : (raw.name as string)) ||
    "Untitled";
  const date =
    type === "movie"
      ? (raw.release_date as string | undefined)
      : (raw.first_air_date as string | undefined);
  const poster = raw.poster_path as string | null | undefined;
  const backdrop = raw.backdrop_path as string | null | undefined;
  const vote = Number(raw.vote_average ?? 0);

  return {
    id,
    media_type: type,
    title,
    overview: (raw.overview as string) || "",
    poster_url: poster ? `${TMDB_IMG}/w500${poster}` : null,
    backdrop_url: backdrop ? `${TMDB_IMG}/w1280${backdrop}` : null,
    rating: Math.round(vote * 10) / 10,
    year: yearFromDate(date),
  };
}

async function tmdbGet(
  path: string,
  query: Record<string, string> = {}
): Promise<Record<string, unknown>> {
  // Hosted TV UI (http://Mac:3005) talks to TMDB directly — same path as before
  // Letterboxd. Packaged file:// search still uses /tv/tmdb via tvTmdbProxy.
  const key = getClientTmdbKey();
  if (!key) throw new Error("Missing NEXT_PUBLIC_TMDB_API_KEY");

  const url = new URL(`${TMDB_API}${path}`);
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
  if (!res.ok) {
    throw new Error(`TMDB returned ${res.status}`);
  }
  return (await res.json()) as Record<string, unknown>;
}

function mapList(
  data: Record<string, unknown>,
  fallbackType?: CatalogMediaType
): CatalogList {
  const results = Array.isArray(data.results)
    ? data.results
        .map((item) => mapItem(item as Record<string, unknown>, fallbackType))
        .filter((item): item is CatalogItem => !!item)
    : [];
  return {
    page: Number(data.page ?? 1),
    total_pages: Number(data.total_pages ?? 1),
    total_results: Number(data.total_results ?? results.length),
    results,
  };
}

function discoverSort(media: CatalogMediaType, sort?: DiscoverSort): string {
  switch (sort) {
    case "rating":
      return "vote_average.desc";
    case "newest":
      return media === "tv" ? "first_air_date.desc" : "primary_release_date.desc";
    case "revenue":
      return media === "movie" ? "revenue.desc" : "popularity.desc";
    case "trending":
    case "popular":
    default:
      return "popularity.desc";
  }
}

/** Alternate anime series and movies into a Top 10 list. */
function mixAnimeTop10(
  series: CatalogItem[],
  movies: CatalogItem[],
  limit = 10
): CatalogItem[] {
  const out: CatalogItem[] = [];
  const seen = new Set<string>();
  let i = 0;
  let j = 0;
  while (out.length < limit && (i < series.length || j < movies.length)) {
    if (i < series.length) {
      const item = series[i++];
      const key = `${item.media_type}-${item.id}`;
      if (!seen.has(key)) {
        seen.add(key);
        out.push(item);
      }
    }
    if (out.length >= limit) break;
    if (j < movies.length) {
      const item = movies[j++];
      const key = `${item.media_type}-${item.id}`;
      if (!seen.has(key)) {
        seen.add(key);
        out.push(item);
      }
    }
  }
  return out;
}

export async function clientCatalogHome(): Promise<CatalogHome> {
  const page = { page: "1" };
  const [
    trendingAll,
    trendingMovies,
    trendingTv,
    nowPlaying,
    popular,
    topRated,
    tvPopular,
    genres,
    animeTv,
    animeMovies,
  ] = await Promise.all([
    tmdbGet("/trending/all/week", page),
    tmdbGet("/trending/movie/week", page),
    tmdbGet("/trending/tv/week", page),
    tmdbGet("/movie/now_playing", page),
    tmdbGet("/movie/popular", page),
    tmdbGet("/movie/top_rated", page),
    tmdbGet("/tv/popular", page),
    tmdbGet("/genre/movie/list"),
    // TMDB anime is fallback only — fetchCatalogHome prefers AniList Top 10.
    discoverAnime("tv", "popularity.desc"),
    discoverAnime("movie", "popularity.desc"),
  ]);

  const trending = mapList(trendingAll).results;
  // SoloHero lazy-loads title logos — don't block home on 10 extra /images calls.
  const movies = mapList(trendingMovies, "movie").results;
  const tv = mapList(trendingTv, "tv").results;
  const anime = mixAnimeTop10(animeTv.results, animeMovies.results, 10);

  return {
    genres: Array.isArray(genres.genres)
      ? (genres.genres as { id: number; name: string }[])
      : [],
    hero: movies[0] ?? null,
    top10: { trending, movies, tv, anime },
    rows: [
      {
        id: "in_cinemas",
        title: "In Cinemas",
        ranked: false,
        items: mapList(nowPlaying, "movie").results,
      },
      {
        id: "popular",
        title: "Popular This Week",
        ranked: false,
        items: mapList(popular, "movie").results,
      },
      {
        id: "top_rated",
        title: "Top Rated",
        ranked: false,
        items: mapList(topRated, "movie").results,
      },
      {
        id: "tv_popular",
        title: "Popular TV",
        ranked: false,
        items: mapList(tvPopular, "tv").results,
      },
    ],
  };
}

export async function clientSearchCatalog(
  q: string,
  page = 1
): Promise<CatalogList> {
  const query = { query: q, page: String(page) };
  // Packaged TV (file://): Mac LAN proxy is required — direct TMDB is blocked.
  try {
    const { canUseTvTmdbProxy, tvTmdbGet } = await import("@/lib/tvTmdbProxy");
    if (canUseTvTmdbProxy()) {
      const proxied = await tvTmdbGet("/search/multi", query);
      if (proxied) return mapList(proxied);
      if (
        typeof window !== "undefined" &&
        window.location.protocol === "file:"
      ) {
        throw new Error(
          "Search proxy failed — keep Mac serve-tv running on :3005"
        );
      }
    } else if (
      typeof window !== "undefined" &&
      window.location.protocol === "file:"
    ) {
      throw new Error(
        "Search needs Mac serve-tv on :3005 (NEXT_PUBLIC_TV_ORIGIN)"
      );
    }
  } catch (err) {
    if (
      typeof window !== "undefined" &&
      window.location.protocol === "file:"
    ) {
      throw err instanceof Error
        ? err
        : new Error("Search proxy unavailable");
    }
  }
  const data = await tmdbGet("/search/multi", query);
  return mapList(data);
}

function isLikelyAnimeRaw(raw: Record<string, unknown>): boolean {
  const genreIds = Array.isArray(raw.genre_ids)
    ? (raw.genre_ids as number[])
    : [];
  const lang = String(raw.original_language || "").toLowerCase();
  // Animation genre + Japanese original language is the TMDB anime heuristic.
  return genreIds.includes(16) && (lang === "ja" || lang === "zh");
}

/** Anime-only search (AniList first, TMDB animation+JA filter as fallback). */
export async function clientSearchAnime(
  q: string,
  page = 1
): Promise<CatalogList> {
  try {
    const { clientSearchAnimeAniList } = await import("@/lib/anilistClient");
    const data = await clientSearchAnimeAniList(q, page);
    if (data.results.length > 0) {
      return {
        results: data.results,
        page: data.page,
        total_pages: data.total_pages,
      };
    }
  } catch {
    /* fall through to TMDB filter */
  }

  // Prefer filtering the raw multi response so we can read genre_ids / language.
  const query = { query: q, page: String(page) };
  let raw: Record<string, unknown> | null = null;
  try {
    const { canUseTvTmdbProxy, tvTmdbGet } = await import("@/lib/tvTmdbProxy");
    if (canUseTvTmdbProxy()) {
      raw = await tvTmdbGet("/search/multi", query);
    }
  } catch {
    /* ignore */
  }
  if (!raw) {
    raw = await tmdbGet("/search/multi", query);
  }
  const rows = Array.isArray(raw.results)
    ? (raw.results as Record<string, unknown>[])
    : [];
  const mapped = rows
    .filter(isLikelyAnimeRaw)
    .map((r) => mapItem(r))
    .filter((item): item is CatalogItem => !!item);
  return {
    results: mapped,
    page: Number(raw.page ?? page) || page,
    total_pages: Number(raw.total_pages ?? 1) || 1,
  };
}

export async function clientCatalogGenre(
  id: number,
  media: CatalogMediaType = "movie",
  page = 1
): Promise<CatalogList> {
  const data = await tmdbGet(`/discover/${media}`, {
    with_genres: String(id),
    sort_by: "popularity.desc",
    page: String(page),
  });
  return mapList(data, media);
}

const ANIME_GENRE = "16"; // TMDB Animation
const ANIME_LANG = "ja";

async function discoverAnime(
  media: CatalogMediaType,
  sortBy: string,
  page = 1
): Promise<CatalogList> {
  const data = await tmdbGet(`/discover/${media}`, {
    with_genres: ANIME_GENRE,
    with_original_language: ANIME_LANG,
    sort_by: sortBy,
    include_adult: "false",
    "vote_count.gte": "20",
    page: String(page),
  });
  return mapList(data, media);
}

/** TMDB anime-only discover (Animation + Japanese). Fallback when AniList is down. */
export async function clientCatalogDiscoverAnimeTmdb(
  opts: DiscoverParams = {}
): Promise<CatalogList> {
  const media = opts.media ?? "tv";
  return discoverAnime(
    media,
    discoverSort(media, opts.sort),
    opts.page ?? 1
  );
}

/** Anime browse: AniList rankings first, then TMDB ja+animation. */
export async function clientCatalogDiscoverAnime(
  opts: DiscoverParams = {}
): Promise<CatalogList> {
  try {
    const { clientDiscoverAnimeAniList } = await import("@/lib/anilistClient");
    const data = await clientDiscoverAnimeAniList({
      media: opts.media ?? "tv",
      page: opts.page ?? 1,
      sort: opts.sort,
      genreName: opts.genreName ?? null,
    });
    if (data.results.length > 0) {
      return {
        results: data.results,
        page: data.page,
        total_pages: data.total_pages,
        total_results: data.total_results,
      };
    }
  } catch {
    /* AniList unavailable — use TMDB anime discover below */
  }
  return clientCatalogDiscoverAnimeTmdb(opts);
}

export interface CatalogAnimeHome {
  trending?: CatalogItem[];
  popular_tv: CatalogItem[];
  top_rated_tv: CatalogItem[];
  popular_movies: CatalogItem[];
  top_rated_movies: CatalogItem[];
  newest?: CatalogItem[];
  favourites?: CatalogItem[];
}

/** TMDB discover fallback when AniList is unavailable. */
export async function clientCatalogAnimeTmdb(): Promise<CatalogAnimeHome> {
  const [popularTv, topTv, popularMovies, topMovies] = await Promise.all([
    discoverAnime("tv", "popularity.desc"),
    discoverAnime("tv", "vote_average.desc"),
    discoverAnime("movie", "popularity.desc"),
    discoverAnime("movie", "vote_average.desc"),
  ]);
  return {
    popular_tv: popularTv.results,
    top_rated_tv: topTv.results,
    popular_movies: popularMovies.results,
    top_rated_movies: topMovies.results,
  };
}

export async function clientCatalogAnime(): Promise<CatalogAnimeHome> {
  try {
    const { clientCatalogAnimeAniList } = await import("@/lib/anilistClient");
    const data = await clientCatalogAnimeAniList();
    const filled =
      (data.trending?.length ?? 0) +
      data.popular_tv.length +
      data.popular_movies.length;
    if (filled > 0) return data;
  } catch {
    /* AniList unavailable — use TMDB discover below */
  }
  return clientCatalogAnimeTmdb();
}

export async function clientCatalogDiscover(
  opts: DiscoverParams = {}
): Promise<CatalogList> {
  const media = opts.media ?? "movie";
  const query: Record<string, string> = {
    sort_by: discoverSort(media, opts.sort),
    page: String(opts.page ?? 1),
    include_adult: "false",
    "vote_count.gte": "50",
  };
  if (opts.genre) query.with_genres = String(opts.genre);
  if (opts.year) {
    query[media === "tv" ? "first_air_date_year" : "primary_release_year"] =
      String(opts.year);
  }
  const data = await tmdbGet(`/discover/${media}`, query);
  const list = mapList(data, media);
  const genres = await tmdbGet(`/genre/${media}/list`).catch(() => ({
    genres: [],
  }));
  list.genres = Array.isArray(genres.genres)
    ? (genres.genres as { id: number; name: string }[])
    : [];
  return list;
}

function profileUrl(path: unknown): string | null {
  return typeof path === "string" && path
    ? `${TMDB_IMG}/w185${path}`
    : null;
}

function logoUrl(path: unknown): string | null {
  return typeof path === "string" && path
    ? `${TMDB_IMG}/w154${path}`
    : null;
}

function titleLogoUrl(path: unknown): string | null {
  return typeof path === "string" && path
    ? `${TMDB_IMG}/w500${path}`
    : null;
}

/** Prefer English title logos, then language-agnostic, by vote. */
function pickTitleLogo(images: unknown): string | null {
  if (!images || typeof images !== "object") return null;
  const logos = (images as { logos?: unknown }).logos;
  if (!Array.isArray(logos) || logos.length === 0) return null;

  type LogoRow = {
    file_path?: string;
    iso_639_1?: string | null;
    vote_average?: number;
  };
  const rows = logos as LogoRow[];
  const score = (row: LogoRow) => {
    const lang = row.iso_639_1;
    const langScore =
      lang === "en" ? 3 : lang == null || lang === "" ? 2 : 0;
    return langScore * 1000 + (Number(row.vote_average) || 0);
  };
  const best = [...rows]
    .filter((row) => typeof row.file_path === "string" && row.file_path)
    .sort((a, b) => score(b) - score(a))[0];
  return titleLogoUrl(best?.file_path);
}

/** Fetch a single title logo (hero fallback when home payload has none). */
export async function clientTitleLogo(
  media: CatalogMediaType,
  id: number
): Promise<string | null> {
  const data = await tmdbGet(`/${media}/${id}/images`, {
    include_image_language: "en,null",
  });
  return pickTitleLogo(data);
}

function pickTrailer(
  videos: unknown
): { key: string; name: string } | null {
  if (!videos || typeof videos !== "object") return null;
  const results = (videos as { results?: unknown }).results;
  if (!Array.isArray(results)) return null;

  const youtube = results.filter((row) => {
    const v = row as Record<string, unknown>;
    return v.site === "YouTube" && typeof v.key === "string" && v.key;
  }) as Record<string, unknown>[];

  const prefer = (type: string, official = false) =>
    youtube.find(
      (v) =>
        v.type === type && (!official || v.official === true)
    );

  const pick =
    prefer("Trailer", true) ||
    prefer("Trailer") ||
    prefer("Teaser", true) ||
    prefer("Teaser") ||
    youtube[0];

  if (!pick || typeof pick.key !== "string") return null;
  return {
    key: pick.key,
    name: typeof pick.name === "string" ? pick.name : "Trailer",
  };
}

/** TMDB recommendations for a title (“Because you watched …”). */
export async function clientCatalogRecommendations(
  media: CatalogMediaType,
  id: number,
  page = 1
): Promise<CatalogList> {
  const data = await tmdbGet(`/${media}/${id}/recommendations`, {
    page: String(Math.max(1, page)),
  });
  return mapList(data, media);
}

/** TMDB similar titles — used when recommendations pages run out. */
export async function clientCatalogSimilar(
  media: CatalogMediaType,
  id: number,
  page = 1
): Promise<CatalogList> {
  const data = await tmdbGet(`/${media}/${id}/similar`, {
    page: String(Math.max(1, page)),
  });
  return mapList(data, media);
}

export async function clientCatalogDetail(
  media: CatalogMediaType,
  id: number
): Promise<CatalogItem> {
  const data = await tmdbGet(`/${media}/${id}`, {
    append_to_response: "external_ids,videos,credits,images",
    include_image_language: "en,null",
  });
  const item = mapItem(data, media);
  if (!item) throw new Error("Not found");
  const logo = pickTitleLogo(data.images);
  if (logo) item.logo_url = logo;
  const external = data.external_ids as { imdb_id?: string } | undefined;
  if (external?.imdb_id) item.imdb_id = external.imdb_id;
  if (media === "tv") {
    item.seasons = Number(data.number_of_seasons ?? 0) || undefined;
    item.episodes = Number(data.number_of_episodes ?? 0) || undefined;
    const epRuntime = Array.isArray(data.episode_run_time)
      ? Number(data.episode_run_time[0] ?? 0)
      : 0;
    item.runtime = epRuntime || undefined;
  } else {
    item.runtime = Number(data.runtime ?? 0) || undefined;
  }
  if (Array.isArray(data.genres)) {
    item.genres = data.genres as { id: number; name: string }[];
  }

  item.tagline = (data.tagline as string) || undefined;
  item.status = (data.status as string) || undefined;
  item.release_date =
    (media === "movie"
      ? (data.release_date as string | undefined)
      : (data.first_air_date as string | undefined)) || null;
  item.original_language = (data.original_language as string) || null;
  item.original_title =
    (media === "movie"
      ? (data.original_title as string | undefined)
      : (data.original_name as string | undefined)) || null;
  item.vote_count = Number(data.vote_count ?? 0) || undefined;
  item.popularity = Number(data.popularity ?? 0) || undefined;
  item.homepage = (data.homepage as string) || null;
  item.budget = Number(data.budget ?? 0) || undefined;
  item.revenue = Number(data.revenue ?? 0) || undefined;
  if (Array.isArray(data.origin_country)) {
    item.origin_country = data.origin_country as string[];
  }
  if (Array.isArray(data.spoken_languages)) {
    item.spoken_languages = (
      data.spoken_languages as { english_name?: string; iso_639_1?: string }[]
    )
      .filter((l) => l.english_name || l.iso_639_1)
      .map((l) => ({
        english_name: l.english_name || l.iso_639_1 || "",
        iso_639_1: l.iso_639_1 || "",
      }));
  }

  const trailer = pickTrailer(data.videos);
  if (trailer) {
    item.trailer_key = trailer.key;
    item.trailer_name = trailer.name;
  }

  const credits = data.credits as
    | {
        cast?: Record<string, unknown>[];
        crew?: Record<string, unknown>[];
      }
    | undefined;

  if (Array.isArray(credits?.cast)) {
    item.cast = credits.cast.slice(0, 12).map((row) => ({
      id: Number(row.id ?? 0),
      name: String(row.name ?? ""),
      character: typeof row.character === "string" ? row.character : undefined,
      profile_url: profileUrl(row.profile_path),
    }));
  }

  if (Array.isArray(credits?.crew)) {
    const jobs = new Set(["Director", "Creator", "Executive Producer", "Writer"]);
    const crew = credits.crew
      .filter((row) => jobs.has(String(row.job ?? "")))
      .slice(0, 8)
      .map((row) => ({
        id: Number(row.id ?? 0),
        name: String(row.name ?? ""),
        job: typeof row.job === "string" ? row.job : undefined,
        profile_url: profileUrl(row.profile_path),
      }));
    item.crew = crew.length
      ? crew
      : credits.crew.slice(0, 4).map((row) => ({
          id: Number(row.id ?? 0),
          name: String(row.name ?? ""),
          job: typeof row.job === "string" ? row.job : undefined,
          profile_url: profileUrl(row.profile_path),
        }));
  }

  if (Array.isArray(data.production_companies)) {
    item.production_companies = (
      data.production_companies as Record<string, unknown>[]
    ).map((c) => ({
      id: Number(c.id ?? 0),
      name: String(c.name ?? ""),
      logo_url: logoUrl(c.logo_path),
    }));
  }

  if (Array.isArray(data.networks)) {
    item.networks = (data.networks as Record<string, unknown>[]).map((n) => ({
      id: Number(n.id ?? 0),
      name: String(n.name ?? ""),
      logo_url: logoUrl(n.logo_path),
    }));
  }

  return item;
}

export async function clientTvSeason(
  id: number,
  season: number
): Promise<{
  season_number: number;
  name: string;
  episodes: {
    episode_number: number;
    name: string;
    overview: string;
    still_url: string | null;
    rating: number;
    runtime?: number;
  }[];
}> {
  const data = await tmdbGet(`/tv/${id}/season/${season}`);
  const episodes = Array.isArray(data.episodes)
    ? data.episodes.map((ep) => {
        const row = ep as Record<string, unknown>;
        const still = row.still_path as string | null | undefined;
        const runtimeMin = Number(row.runtime ?? 0) || undefined;
        return {
          episode_number: Number(row.episode_number ?? 0),
          name: (row.name as string) || "",
          overview: (row.overview as string) || "",
          still_url: still ? `${TMDB_IMG}/w300${still}` : null,
          rating: Number(row.vote_average ?? 0),
          runtime: runtimeMin,
        };
      })
    : [];
  return {
    season_number: season,
    name: (data.name as string) || "",
    episodes,
  };
}

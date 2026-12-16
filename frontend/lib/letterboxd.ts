import type { CatalogItem, CatalogMediaType } from "@/lib/catalog";
import { apiUrl } from "@/lib/backend";
import { apiFetch } from "@/lib/ngrok";
import { profileStorageKey } from "@/lib/profiles";
import {
  clientCatalogDetail,
  clientSearchCatalog,
  hasClientTmdbKey,
} from "@/lib/tmdbClient";
import { listReviews, upsertReview } from "@/lib/soloReviews";
import { importWatched, isWatched } from "@/lib/soloWatched";

function userKey() {
  return profileStorageKey("letterboxd_username");
}
function metaKey() {
  return profileStorageKey("letterboxd_meta");
}
const LB_NS = "https://letterboxd.com";
const TMDB_NS = "https://themoviedb.org";

export type LetterboxdEntry = {
  guid: string;
  title: string;
  year: number | null;
  watchedDate: string | null;
  rating: number | null;
  /** Written review from diary RSS description, when present. */
  reviewText: string | null;
  tmdbId: number | null;
  mediaType: CatalogMediaType;
  link: string;
};

export type LetterboxdSyncResult = {
  fetched: number;
  imported: number;
  skipped: number;
  failed: number;
  fromFilms: number;
  fromDiary: number;
  fromRatings: number;
  reviewsImported: number;
  truncated?: boolean;
};

type LetterboxdMeta = {
  username: string;
  lastSyncAt: number | null;
  lastImported: number;
};

type FilmsApiFilm = {
  title?: string;
  year?: number | null;
  slug?: string;
  link?: string;
  rating?: number | null;
};

function readMeta(): LetterboxdMeta {
  if (typeof window === "undefined") {
    return { username: "", lastSyncAt: null, lastImported: 0 };
  }
  try {
    const raw = localStorage.getItem(metaKey());
    if (!raw) {
      return {
        username: getLetterboxdUsername(),
        lastSyncAt: null,
        lastImported: 0,
      };
    }
    const parsed = JSON.parse(raw) as Partial<LetterboxdMeta>;
    return {
      username: String(parsed.username || getLetterboxdUsername()),
      lastSyncAt:
        typeof parsed.lastSyncAt === "number" ? parsed.lastSyncAt : null,
      lastImported:
        typeof parsed.lastImported === "number" ? parsed.lastImported : 0,
    };
  } catch {
    return {
      username: getLetterboxdUsername(),
      lastSyncAt: null,
      lastImported: 0,
    };
  }
}

function writeMeta(meta: LetterboxdMeta) {
  if (typeof window === "undefined") return;
  localStorage.setItem(metaKey(), JSON.stringify(meta));
}

export function getLetterboxdUsername(): string {
  if (typeof window === "undefined") return "";
  return (localStorage.getItem(userKey()) || "").trim();
}

export function setLetterboxdUsername(username: string): void {
  if (typeof window === "undefined") return;
  const clean = username.trim().replace(/^@/, "").toLowerCase();
  if (clean) localStorage.setItem(userKey(), clean);
  else localStorage.removeItem(userKey());
  const meta = readMeta();
  writeMeta({ ...meta, username: clean });
}

export function getLetterboxdMeta(): LetterboxdMeta {
  return readMeta();
}

function nsText(
  item: Element,
  namespace: string,
  local: string,
  prefixed: string
): string {
  const byNs = item.getElementsByTagNameNS(namespace, local)[0];
  if (byNs?.textContent) return byNs.textContent.trim();
  const byPrefix = item.getElementsByTagName(prefixed)[0];
  if (byPrefix?.textContent) return byPrefix.textContent.trim();
  const plain = item.getElementsByTagName(local)[0];
  return plain?.textContent?.trim() || "";
}

/** True for Letterboxd’s auto “Watched on …” diary stub (not a written review). */
function isWatchedOnStub(text: string): boolean {
  return /^watched on\b/i.test(text.trim());
}

/** Pull written review copy from Letterboxd diary description HTML. */
export function extractReviewText(descriptionHtml: string): string | null {
  const raw = descriptionHtml.trim();
  if (!raw) return null;

  // Prefer paragraph tags; fall back to stripping all tags.
  let parts: string[] = [];
  const pMatches = raw.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi);
  for (const m of pMatches) {
    const stripped = m[1]
      .replace(/<img\b[^>]*>/gi, "")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<[^>]+>/g, " ")
      .replace(/&nbsp;/gi, " ")
      .replace(/&amp;/gi, "&")
      .replace(/&quot;/gi, '"')
      .replace(/&#39;|&apos;/gi, "'")
      .replace(/&lt;/gi, "<")
      .replace(/&gt;/gi, ">")
      .replace(/\s+/g, " ")
      .trim();
    if (stripped) parts.push(stripped);
  }

  if (parts.length === 0) {
    const fallback = raw
      .replace(/<img\b[^>]*>/gi, "")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    parts = fallback ? [fallback] : [];
  }

  // Drop automatic “Watched on …” stubs — those are not written reviews.
  parts = parts.filter((p) => !isWatchedOnStub(p));
  const joined = parts.join("\n\n").trim();
  return joined || null;
}

function parseDiaryXml(xml: string): LetterboxdEntry[] {
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  if (doc.querySelector("parsererror")) {
    throw new Error("Could not parse Letterboxd feed");
  }

  const items = Array.from(doc.getElementsByTagName("item"));
  const out: LetterboxdEntry[] = [];

  for (const item of items) {
    const guid = item.getElementsByTagName("guid")[0]?.textContent?.trim() || "";
    if (guid.startsWith("letterboxd-list-")) continue;

    const filmTitle = nsText(item, LB_NS, "filmTitle", "letterboxd:filmTitle");
    if (!filmTitle) continue;

    const yearRaw = nsText(item, LB_NS, "filmYear", "letterboxd:filmYear");
    const year = Number(yearRaw);
    const ratingRaw = nsText(
      item,
      LB_NS,
      "memberRating",
      "letterboxd:memberRating"
    );
    const rating = Number(ratingRaw);
    const movieId = Number(nsText(item, TMDB_NS, "movieId", "tmdb:movieId"));
    const tvId = Number(nsText(item, TMDB_NS, "tvId", "tmdb:tvId"));

    let mediaType: CatalogMediaType = "movie";
    let tmdbId: number | null = null;
    if (Number.isFinite(movieId) && movieId > 0) {
      mediaType = "movie";
      tmdbId = movieId;
    } else if (Number.isFinite(tvId) && tvId > 0) {
      mediaType = "tv";
      tmdbId = tvId;
    }

    const description =
      item.getElementsByTagName("description")[0]?.textContent || "";

    out.push({
      guid,
      title: filmTitle,
      year: Number.isFinite(year) && year > 0 ? year : null,
      watchedDate:
        nsText(item, LB_NS, "watchedDate", "letterboxd:watchedDate") || null,
      rating: Number.isFinite(rating) && rating > 0 ? rating : null,
      reviewText: extractReviewText(description),
      tmdbId,
      mediaType,
      link: item.getElementsByTagName("link")[0]?.textContent?.trim() || "",
    });
  }

  return out;
}

async function fetchDiaryXml(username: string): Promise<string> {
  const params = new URLSearchParams({ u: username });
  const res = await apiFetch(apiUrl(`/letterboxd/rss?${params}`));
  const json = (await res.json().catch(() => ({}))) as {
    xml?: string;
    error?: string;
  };
  if (!res.ok) {
    throw new Error(json.error || `Letterboxd diary sync failed (${res.status})`);
  }
  if (!json.xml) throw new Error("Letterboxd diary feed was empty");
  return json.xml;
}

function mapFilmsApi(
  films: FilmsApiFilm[],
  guidPrefix: string
): LetterboxdEntry[] {
  return films
    .map((f, i): LetterboxdEntry | null => {
      const title = String(f.title || "").trim();
      if (!title) return null;
      const slug = String(f.slug || title).trim();
      const year =
        typeof f.year === "number" && Number.isFinite(f.year) ? f.year : null;
      const ratingRaw =
        typeof f.rating === "number" && Number.isFinite(f.rating)
          ? f.rating
          : null;
      const rating =
        ratingRaw != null && ratingRaw >= 0.5 && ratingRaw <= 5
          ? ratingRaw
          : null;
      return {
        guid: `${guidPrefix}-${slug || i}`,
        title,
        year,
        watchedDate: null,
        rating,
        reviewText: null,
        tmdbId: null,
        mediaType: "movie",
        link: String(f.link || `https://letterboxd.com/film/${slug}/`),
      };
    })
    .filter((e): e is LetterboxdEntry => !!e);
}

async function fetchFilmsList(username: string): Promise<{
  films: LetterboxdEntry[];
  truncated: boolean;
}> {
  const params = new URLSearchParams({ u: username });
  const res = await apiFetch(apiUrl(`/letterboxd/films?${params}`));
  const json = (await res.json().catch(() => ({}))) as {
    films?: FilmsApiFilm[];
    truncated?: boolean;
    error?: string;
  };
  if (!res.ok) {
    throw new Error(json.error || `Letterboxd films sync failed (${res.status})`);
  }

  return {
    films: mapFilmsApi(json.films || [], "letterboxd-film"),
    truncated: Boolean(json.truncated),
  };
}

async function fetchRatingsList(username: string): Promise<{
  films: LetterboxdEntry[];
  truncated: boolean;
}> {
  const params = new URLSearchParams({ u: username });
  const res = await apiFetch(apiUrl(`/letterboxd/ratings?${params}`));
  const json = (await res.json().catch(() => ({}))) as {
    films?: FilmsApiFilm[];
    truncated?: boolean;
    error?: string;
  };
  if (!res.ok) {
    // Same CF issue as reviews — diary + films still cover most syncs.
    return { films: [], truncated: true };
  }

  return {
    films: mapFilmsApi(json.films || [], "letterboxd-rating").filter(
      (e) => e.rating != null && e.rating > 0
    ),
    truncated: Boolean(json.truncated),
  };
}

type ReviewsApiItem = FilmsApiFilm & { review_text?: string | null };

async function fetchWrittenReviewsList(username: string): Promise<{
  films: LetterboxdEntry[];
  truncated: boolean;
}> {
  const params = new URLSearchParams({ u: username });
  const res = await apiFetch(apiUrl(`/letterboxd/reviews?${params}`));
  const json = (await res.json().catch(() => ({}))) as {
    reviews?: ReviewsApiItem[];
    truncated?: boolean;
    error?: string;
  };
  // Letterboxd often Cloudflare-blocks the HTML reviews page; diary RSS is
  // the reliable source for written text. Treat scrape failures as empty.
  if (!res.ok) {
    return { films: [], truncated: true };
  }

  const films = (json.reviews || [])
    .map((f, i): LetterboxdEntry | null => {
      const title = String(f.title || "").trim();
      const reviewText = String(f.review_text || "").trim();
      if (!title || !reviewText) return null;
      const slug = String(f.slug || title).trim();
      const year =
        typeof f.year === "number" && Number.isFinite(f.year) ? f.year : null;
      const ratingRaw =
        typeof f.rating === "number" && Number.isFinite(f.rating)
          ? f.rating
          : null;
      const rating =
        ratingRaw != null && ratingRaw >= 0.5 && ratingRaw <= 5
          ? ratingRaw
          : null;
      return {
        guid: `letterboxd-written-${slug || i}`,
        title,
        year,
        watchedDate: null,
        rating,
        reviewText,
        tmdbId: null,
        mediaType: "movie",
        link: String(f.link || `https://letterboxd.com/film/${slug}/`),
      };
    })
    .filter((e): e is LetterboxdEntry => !!e);

  return { films, truncated: Boolean(json.truncated) };
}

function entryKey(e: LetterboxdEntry): string {
  if (e.tmdbId) return `${e.mediaType}:${e.tmdbId}`;
  return `slug:${e.guid}|${e.title.toLowerCase()}|${e.year ?? ""}`;
}

function mergeEntries(
  diary: LetterboxdEntry[],
  films: LetterboxdEntry[],
  ratings: LetterboxdEntry[] = [],
  writtenReviews: LetterboxdEntry[] = []
): LetterboxdEntry[] {
  const map = new Map<string, LetterboxdEntry>();

  const upsert = (e: LetterboxdEntry) => {
    const byTmdb = e.tmdbId ? `${e.mediaType}:${e.tmdbId}` : null;
    const byTitle = `${e.title.toLowerCase()}|${e.year ?? ""}`;

    for (const [k, prev] of map) {
      const sameTitle =
        prev.title.toLowerCase() === e.title.toLowerCase() &&
        (prev.year == null || e.year == null || prev.year === e.year);
      if (!sameTitle && !(byTmdb && k === byTmdb)) continue;
      map.delete(k);
      map.set(byTmdb ?? `title:${byTitle}`, {
        ...prev,
        ...e,
        rating: e.rating ?? prev.rating,
        reviewText: e.reviewText || prev.reviewText,
        tmdbId: e.tmdbId ?? prev.tmdbId,
        mediaType: e.tmdbId ? e.mediaType : prev.mediaType,
        watchedDate: e.watchedDate ?? prev.watchedDate,
        link: e.link || prev.link,
      });
      return;
    }
    map.set(byTmdb ?? `title:${byTitle}`, e);
  };

  // Films/ratings first; written reviews + diary last so review text wins.
  for (const e of films) upsert(e);
  for (const e of ratings) upsert(e);
  for (const e of writtenReviews) upsert(e);
  for (const e of diary) upsert(e);
  return [...map.values()];
}

function watchedAtMs(isoDate: string | null): number {
  if (!isoDate) return Date.now();
  const t = Date.parse(`${isoDate}T12:00:00Z`);
  return Number.isFinite(t) ? t : Date.now();
}

function titlesClose(a: string, b: string): boolean {
  const norm = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  return norm(a) === norm(b);
}

async function resolveViaSearch(
  entry: LetterboxdEntry
): Promise<CatalogItem | null> {
  if (!hasClientTmdbKey()) return null;
  try {
    const list = await clientSearchCatalog(entry.title, 1);
    const movies = list.results.filter((r) => r.media_type === "movie");
    if (entry.year != null) {
      const exact = movies.find(
        (m) => m.year === entry.year && titlesClose(m.title, entry.title)
      );
      if (exact) return exact;
      const yearHit = movies.find((m) => m.year === entry.year);
      if (yearHit) return yearHit;
      const year = entry.year;
      const near = movies.find(
        (m) =>
          year != null &&
          m.year != null &&
          Math.abs(m.year - year) <= 1 &&
          titlesClose(m.title, entry.title)
      );
      if (near) return near;
    }
    const titled = movies.find((m) => titlesClose(m.title, entry.title));
    return titled ?? movies[0] ?? null;
  } catch {
    return null;
  }
}

async function resolveCatalogItem(
  entry: LetterboxdEntry
): Promise<CatalogItem | null> {
  if (entry.tmdbId) {
    if (hasClientTmdbKey()) {
      try {
        return await clientCatalogDetail(entry.mediaType, entry.tmdbId);
      } catch {
        /* stub below */
      }
    }
    return {
      id: entry.tmdbId,
      media_type: entry.mediaType,
      title: entry.title,
      overview: "",
      poster_url: null,
      backdrop_url: null,
      rating: entry.rating ?? 0,
      year: entry.year,
    };
  }
  return resolveViaSearch(entry);
}

/**
 * Pull Letterboxd watched films + diary + ratings → Watched + Reviews.
 * Read-only: never writes back to Letterboxd.
 * Sources: /{user}/films/, /{user}/films/ratings/, /{user}/rss/
 */
export async function syncLetterboxdWatched(
  username = getLetterboxdUsername()
): Promise<LetterboxdSyncResult> {
  const clean = username.trim().replace(/^@/, "").toLowerCase();
  if (!clean) throw new Error("Enter your Letterboxd username");

  setLetterboxdUsername(clean);

  let diary: LetterboxdEntry[] = [];
  let films: LetterboxdEntry[] = [];
  let ratings: LetterboxdEntry[] = [];
  let writtenReviews: LetterboxdEntry[] = [];
  let truncated = false;
  let diaryErr: string | null = null;
  let filmsErr: string | null = null;
  let ratingsErr: string | null = null;
  let reviewsErr: string | null = null;

  try {
    const xml = await fetchDiaryXml(clean);
    diary = parseDiaryXml(xml);
  } catch (e) {
    diaryErr = e instanceof Error ? e.message : "Diary sync failed";
  }

  try {
    const packed = await fetchFilmsList(clean);
    films = packed.films;
    truncated = packed.truncated;
  } catch (e) {
    filmsErr = e instanceof Error ? e.message : "Films sync failed";
  }

  try {
    const packed = await fetchRatingsList(clean);
    ratings = packed.films;
    truncated = truncated || packed.truncated;
  } catch (e) {
    ratingsErr = e instanceof Error ? e.message : "Ratings sync failed";
  }

  try {
    const packed = await fetchWrittenReviewsList(clean);
    writtenReviews = packed.films;
    truncated = truncated || packed.truncated;
  } catch (e) {
    reviewsErr = e instanceof Error ? e.message : "Reviews sync failed";
  }

  if (
    diary.length === 0 &&
    films.length === 0 &&
    ratings.length === 0 &&
    writtenReviews.length === 0
  ) {
    throw new Error(
      filmsErr ||
        ratingsErr ||
        reviewsErr ||
        diaryErr ||
        "No Letterboxd titles found"
    );
  }

  const merged = mergeEntries(diary, films, ratings, writtenReviews);

  let imported = 0;
  let skipped = 0;
  let failed = 0;
  let reviewsImported = 0;

  for (const entry of merged) {
    let item: CatalogItem | null = null;
    try {
      item = await resolveCatalogItem(entry);
    } catch {
      item = null;
    }
    if (!item?.id) {
      failed += 1;
      continue;
    }

    // Keep ratings and/or written review text in Reviews.
    if (
      (entry.rating != null && entry.rating > 0) ||
      (entry.reviewText && entry.reviewText.trim())
    ) {
      const review = upsertReview(item, entry.rating ?? 0.5, {
        reviewText: entry.reviewText,
        watchedDate: entry.watchedDate,
        letterboxdLink: entry.link || null,
        updatedAt: watchedAtMs(entry.watchedDate),
      });
      if (review) reviewsImported += 1;
    }

    if (isWatched(item.media_type, item.id)) {
      skipped += 1;
      continue;
    }
    const marked = importWatched(item, {
      progress: 1,
      updatedAt: watchedAtMs(entry.watchedDate),
      source: "letterboxd",
    });
    if (!marked) {
      failed += 1;
      continue;
    }
    imported += 1;
  }

  writeMeta({
    username: clean,
    lastSyncAt: Date.now(),
    lastImported: imported,
  });

  return {
    fetched: merged.length,
    imported,
    skipped,
    failed,
    fromFilms: films.length,
    fromDiary: diary.length,
    fromRatings: ratings.length,
    reviewsImported,
    truncated,
  };
}

/**
 * Pull written review bodies from the public diary RSS and patch them onto
 * existing Reviews entries (and create entries when a diary item has text).
 * Safe to call on the Reviews tab — does not require a full films sync.
 */
export async function hydrateReviewTextsFromDiary(
  username = getLetterboxdUsername()
): Promise<number> {
  const clean = username.trim().replace(/^@/, "").toLowerCase();
  if (!clean) return 0;

  let diary: LetterboxdEntry[] = [];
  try {
    const xml = await fetchDiaryXml(clean);
    diary = parseDiaryXml(xml);
  } catch {
    return 0;
  }

  const withText = diary.filter((e) => e.reviewText?.trim());
  if (withText.length === 0) return 0;

  const existing = listReviews();
  let updated = 0;

  for (const entry of withText) {
    const text = entry.reviewText!.trim();
    let item: CatalogItem | null = null;

    if (entry.tmdbId) {
      const hit = existing.find(
        (r) => r.media_type === entry.mediaType && r.id === entry.tmdbId
      );
      if (hit) {
        item = hit;
      } else {
        try {
          item = await resolveCatalogItem(entry);
        } catch {
          item = null;
        }
      }
    } else {
      const byTitle = existing.find(
        (r) =>
          titlesClose(r.title, entry.title) &&
          (entry.year == null || r.year == null || r.year === entry.year)
      );
      item = byTitle ?? (await resolveCatalogItem(entry).catch(() => null));
    }

    if (!item?.id) continue;

    const prev = existing.find(
      (r) => r.media_type === item!.media_type && r.id === item!.id
    );
    if (prev?.reviewText?.trim() === text) continue;

    const review = upsertReview(item, entry.rating ?? prev?.userRating ?? 0.5, {
      reviewText: text,
      watchedDate: entry.watchedDate,
      letterboxdLink: entry.link || prev?.letterboxdLink || null,
      updatedAt: watchedAtMs(entry.watchedDate),
    });
    if (review) updated += 1;
  }

  return updated;
}

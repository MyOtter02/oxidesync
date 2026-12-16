import type { CatalogItem, CatalogMediaType, CatalogRow } from "@/lib/catalog";
import { fetchCatalogRecommendations } from "@/lib/catalog";
import { listContinueWatching } from "@/lib/soloContinueWatching";
import { getReview } from "@/lib/soloReviews";
import { listWatched, type WatchedEntry } from "@/lib/soloWatched";

const MAX_ROWS = 3;
const MAX_ITEMS = 16;
const MIN_ITEMS = 4;
/** Never seed home “Because you watched” from Letterboxd ratings below this. */
const MIN_SEED_STARS = 3;

export type BecauseYouWatchedRow = CatalogRow & {
  seed: CatalogItem;
};

/** Scope recommendations to a catalog surface. */
export type BecauseScope = "all" | "movie" | "tv" | "anime";

function itemKey(media: CatalogMediaType, id: number) {
  return `${media}:${id}`;
}

/** Skip Letterboxd titles you rated under 3 stars. Unrated watched stays eligible. */
function isEligibleBecauseYouWatchedSeed(e: WatchedEntry): boolean {
  const review = getReview(e.media_type, e.id);
  if (review && review.userRating < MIN_SEED_STARS) return false;
  return true;
}

function isAnimeish(e: WatchedEntry): boolean {
  if (e.source === "anilist") return true;
  return (e.genres || []).some((g) =>
    /animation|anime/i.test(String(g?.name || ""))
  );
}

function matchesScope(e: WatchedEntry, scope: BecauseScope): boolean {
  if (scope === "all") return true;
  if (scope === "anime") return isAnimeish(e);
  if (scope === "movie") {
    return e.media_type === "movie" && !isAnimeish(e);
  }
  if (scope === "tv") {
    return e.media_type === "tv" && !isAnimeish(e);
  }
  return true;
}

/** Prefer recent finishes matching the catalog scope. */
export function pickBecauseYouWatchedSeeds(
  limit = MAX_ROWS,
  scope: BecauseScope = "all"
): WatchedEntry[] {
  const watched = listWatched().filter(
    (e) =>
      e?.id &&
      e.media_type &&
      isEligibleBecauseYouWatchedSeed(e) &&
      matchesScope(e, scope)
  );

  if (scope === "anime" || scope === "movie" || scope === "tv") {
    return watched.slice(0, limit);
  }

  const tv = watched.filter((e) => e.media_type === "tv");
  const movies = watched.filter((e) => e.media_type === "movie");
  const out: WatchedEntry[] = [];
  const seen = new Set<string>();

  for (const list of [tv, movies, watched]) {
    for (const e of list) {
      const k = itemKey(e.media_type, e.id);
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(e);
      if (out.length >= limit) return out;
    }
  }
  return out;
}

function excludeKeys(): Set<string> {
  const keys = new Set<string>();
  for (const e of listWatched()) {
    keys.add(itemKey(e.media_type, e.id));
  }
  for (const e of listContinueWatching()) {
    keys.add(itemKey(e.media_type, e.id));
  }
  return keys;
}

/**
 * Build “Because you watched X” rows from latest finished titles
 * using TMDB /recommendations.
 */
export async function fetchBecauseYouWatchedRows(
  scope: BecauseScope = "all"
): Promise<BecauseYouWatchedRow[]> {
  const seeds = pickBecauseYouWatchedSeeds(MAX_ROWS, scope);
  if (seeds.length === 0) return [];

  const blocked = excludeKeys();
  const usedRecs = new Set<string>();
  const rows: BecauseYouWatchedRow[] = [];

  const settled = await Promise.allSettled(
    seeds.map(async (seed) => {
      const list = await fetchCatalogRecommendations(
        seed.media_type,
        seed.id
      );
      return { seed, results: list.results ?? [] };
    })
  );

  for (const result of settled) {
    if (result.status !== "fulfilled") continue;
    const { seed, results } = result.value;
    const items: CatalogItem[] = [];

    for (const item of results) {
      if (!item?.id || !item.media_type) continue;
      if (!item.poster_url) continue;
      const k = itemKey(item.media_type, item.id);
      if (blocked.has(k) || usedRecs.has(k)) continue;
      // Prefer same media type as the seed (shows → shows).
      if (item.media_type !== seed.media_type) continue;
      usedRecs.add(k);
      items.push(item);
      if (items.length >= MAX_ITEMS) break;
    }

    if (items.length < MIN_ITEMS) continue;

    rows.push({
      id: `because-${seed.media_type}-${seed.id}`,
      title: `Because you watched ${seed.title}`,
      ranked: false,
      items,
      seed: {
        id: seed.id,
        media_type: seed.media_type,
        title: seed.title,
        overview: seed.overview,
        poster_url: seed.poster_url,
        backdrop_url: seed.backdrop_url,
        rating: seed.rating,
        year: seed.year,
      },
    });
  }

  return rows;
}

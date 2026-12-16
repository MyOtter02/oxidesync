import {
  fetchTvSeason,
  type CatalogEpisode,
  type CatalogItem,
} from "@/lib/catalog";

export type NextEpisodeRef = {
  season: number;
  episode: number;
  name: string;
  stillUrl: string | null;
};

/**
 * Next episode in the series (same season, else S+1E1).
 * Returns null at the end of the last known season.
 */
export async function resolveNextEpisode(
  detail: CatalogItem,
  season: number,
  episode: number
): Promise<NextEpisodeRef | null> {
  if (detail.media_type !== "tv" || !detail.id) return null;
  const s = Math.max(1, Math.floor(season) || 1);
  const e = Math.max(1, Math.floor(episode) || 1);

  const pick = (seasonNumber: number, ep: CatalogEpisode): NextEpisodeRef => ({
    season: seasonNumber,
    episode: ep.episode_number,
    name: ep.name || `Episode ${ep.episode_number}`,
    stillUrl: ep.still_url,
  });

  try {
    const current = await fetchTvSeason(detail.id, s);
    const sorted = [...current.episodes].sort(
      (a, b) => a.episode_number - b.episode_number
    );
    const nextInSeason = sorted.find((ep) => ep.episode_number > e);
    if (nextInSeason) return pick(s, nextInSeason);

    // Prefer TMDB season count, but always probe at least the next season
    // (Continue Watching often only has a thin CatalogItem without seasons).
    const maxSeasons = Math.max(detail.seasons ?? 0, s + 1);
    for (let nextSeason = s + 1; nextSeason <= maxSeasons; nextSeason += 1) {
      try {
        const seasonData = await fetchTvSeason(detail.id, nextSeason);
        const first = [...seasonData.episodes].sort(
          (a, b) => a.episode_number - b.episode_number
        )[0];
        if (first) return pick(nextSeason, first);
      } catch {
        /* try following season / end of series */
      }
    }
  } catch {
    return null;
  }
  return null;
}

import type { CatalogMediaType } from "@/lib/catalog";

export type TvEmbedSourceId = string;

export interface TvEmbedSource {
  id: TvEmbedSourceId;
  label: string;
  url: string;
  controllable: boolean;
}

/**
 * Generic public embed fallbacks for TV. Prefer the active stream plugin’s
 * `resolvePlay` / Mac watch path for the primary source.
 */
export function buildTvEmbedSources(
  media: CatalogMediaType,
  id: number,
  season = 1,
  episode = 1
): TvEmbedSource[] {
  const tmdb = String(id);
  const s = String(season);
  const e = String(episode);

  const movieOrTv =
    media === "tv"
      ? {
          vidsrc: `https://vidsrc.to/embed/tv/${tmdb}/${s}/${e}`,
          vidsrcbiz: `https://vidsrc.biz/embed/tv/${tmdb}/${s}-${e}`,
          embed2: `https://www.2embed.cc/embedtv/${tmdb}?s=${s}&e=${e}`,
        }
      : {
          vidsrc: `https://vidsrc.to/embed/movie/${tmdb}`,
          vidsrcbiz: `https://vidsrc.biz/embed/movie/${tmdb}`,
          embed2: `https://www.2embed.cc/embed/${tmdb}`,
        };

  return [
    {
      id: "vidsrc",
      label: "VidSrc",
      controllable: false,
      url: movieOrTv.vidsrc,
    },
    {
      id: "vidsrcbiz",
      label: "VidSrc Biz",
      controllable: false,
      url: movieOrTv.vidsrcbiz,
    },
    {
      id: "embed2",
      label: "2Embed",
      controllable: false,
      url: movieOrTv.embed2,
    },
  ];
}

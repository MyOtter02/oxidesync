/** CineSrc host helpers — private to this community plugin. */

export const CINESRC_ORIGIN = "https://cinesrc.st";

export function isEmbedUrl(url: string): boolean {
  return /cinesrc\.st\/embed\//i.test(url);
}

function buildTvEmbed(id: string, season = "1", episode = "1"): string {
  const url = new URL(`${CINESRC_ORIGIN}/embed/tv/${id}`);
  url.searchParams.set("s", season);
  url.searchParams.set("e", episode);
  return url.toString();
}

function extractUrlFromInput(input: string): string {
  const trimmed = input.trim();
  const srcMatch = trimmed.match(/src=["']([^"']+)["']/i);
  if (srcMatch) return srcMatch[1];
  const urlMatch = trimmed.match(/https?:\/\/[^\s"'<>]+/i);
  if (urlMatch) return urlMatch[0];
  return trimmed;
}

/** TMDB codes/URLs or this plugin's embed URLs → playable embed. */
export function parseInput(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  const url = extractUrlFromInput(trimmed);
  if (isEmbedUrl(url)) return url;

  const tmdbMovie = url.match(
    /themoviedb\.org\/movie\/(\d+)(?:-[^/?#]+)?/i
  );
  if (tmdbMovie) {
    return `${CINESRC_ORIGIN}/embed/movie/${tmdbMovie[1]}`;
  }

  const tmdbTv = url.match(
    /themoviedb\.org\/tv\/(\d+)(?:-[^/]+)?(?:\/season\/(\d+)(?:\/episode\/(\d+))?)?/i
  );
  if (tmdbTv) {
    return buildTvEmbed(tmdbTv[1], tmdbTv[2] ?? "1", tmdbTv[3] ?? "1");
  }

  const tvMatch = trimmed.match(
    /^tv[:\s/]+(\d+)(?:[:\s/]+(\d+))?(?:[:\s/]+(\d+))?$/i
  );
  if (tvMatch) {
    return buildTvEmbed(tvMatch[1], tvMatch[2] ?? "1", tvMatch[3] ?? "1");
  }

  const movieMatch = trimmed.match(/^movie[:\s/]+(\d+)$/i);
  if (movieMatch) {
    return `${CINESRC_ORIGIN}/embed/movie/${movieMatch[1]}`;
  }

  if (/^\d{4,10}$/.test(trimmed)) {
    return `${CINESRC_ORIGIN}/embed/movie/${trimmed}`;
  }

  return null;
}

export function normalizeEmbedUrl(
  url: string,
  options?: {
    quality?: string;
    controlsEnabled?: boolean;
    autoplay?: boolean;
    lastServer?: string;
    prioritizeLastServer?: boolean;
    autoSkipIntro?: boolean;
  }
): string {
  const parsed = new URL(url);
  parsed.searchParams.set(
    "autoplay",
    options?.autoplay === false ? "false" : "true"
  );
  parsed.searchParams.set(
    "controls",
    options?.controlsEnabled ? "true" : "false"
  );
  parsed.searchParams.set("autonext", "false");
  parsed.searchParams.set(
    "autoskip",
    options?.autoSkipIntro === false ? "false" : "true"
  );
  const q = options?.quality?.trim();
  if (q) parsed.searchParams.set("quality", q);
  else parsed.searchParams.delete("quality");
  const server = options?.lastServer?.trim();
  if (server) parsed.searchParams.set("lastserver", server);
  else parsed.searchParams.delete("lastserver");
  if (typeof options?.prioritizeLastServer === "boolean") {
    parsed.searchParams.set(
      "prioritize",
      options.prioritizeLastServer ? "true" : "false"
    );
  }
  return parsed.toString();
}

export function embedFromTmdb(
  mediaType: "movie" | "tv",
  id: number | string,
  season = 1,
  episode = 1,
  options?: {
    lastServer?: string | null;
    prioritizeLastServer?: boolean;
    autoplay?: boolean;
    controlsEnabled?: boolean;
  }
): string {
  const raw =
    mediaType === "tv"
      ? buildTvEmbed(String(id), String(season), String(episode))
      : `${CINESRC_ORIGIN}/embed/movie/${id}`;
  return normalizeEmbedUrl(raw, {
    autoplay: options?.autoplay !== false,
    controlsEnabled: options?.controlsEnabled ?? false,
    lastServer: options?.lastServer || undefined,
    prioritizeLastServer:
      options?.prioritizeLastServer ?? Boolean(options?.lastServer),
  });
}

export function embedTitle(url: string): string {
  const movie = url.match(/\/embed\/movie\/(\d+)/i);
  if (movie) return `Movie ${movie[1]}`;
  const tv = url.match(/\/embed\/tv\/(\d+)/i);
  if (tv) {
    const s = url.match(/[?&](?:s|season)=(\d+)/i)?.[1] ?? "1";
    const e = url.match(/[?&](?:e|episode)=(\d+)/i)?.[1] ?? "1";
    return `Series ${tv[1]} S${s}E${e}`;
  }
  return "Stream video";
}

export function sendEmbedHostCommand(
  iframe: HTMLIFrameElement | null,
  command: string,
  args: unknown[] = []
) {
  iframe?.contentWindow?.postMessage(
    { type: "cinesrc:command", command, args },
    CINESRC_ORIGIN
  );
}

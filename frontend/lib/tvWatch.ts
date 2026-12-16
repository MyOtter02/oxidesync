import type { CatalogMediaType } from "@/lib/catalog";
import {
  getActivePluginPreferredServer,
  getActiveStreamPlugin,
  getBuiltinManifest,
} from "@/lib/plugins";
import {
  appendPlaybackPrefs,
  getPlaybackPrefs,
  getRememberedAnimeServer,
} from "@/lib/playbackPrefs";
import { getContinueWatching } from "@/lib/soloContinueWatching";
import { bakedTvOrigin, storedTvMacOrigin } from "@/lib/tvProxyOrigin";
import { packagedSoloHomeUrl } from "@/lib/webos";

export type TvWatchOptions = {
  resumeSeconds?: number;
  contentKind?: "anime" | "general" | null;
  pluginId?: string | null;
  /** Explicit Sub/Dub or CDN server from Mac launch params. */
  server?: string | null;
  /**
   * Playback mode on Mac TV proxy.
   * Pass `"relay"` when the active plugin needs Mac capture→WebM
   * (encrypted / non-sniffable embeds). Default is HLS.
   */
  mode?: "hls" | "relay" | null;
};

/**
 * Mac-hosted stream watch page.
 * TV always plays through the Mac proxy (HLS or capture relay).
 * Direct provider iframes fail on webOS — never use mode=embed.
 * Callers that need capture must pass `mode: "relay"` (do not key off plugin id).
 */
export function tvMacWatchPath(
  media: CatalogMediaType,
  id: number,
  season = 1,
  episode = 1,
  resumeOrOpts?: number | TvWatchOptions,
  maybeOpts?: TvWatchOptions
): string {
  const opts: TvWatchOptions =
    typeof resumeOrOpts === "number"
      ? { ...(maybeOpts || {}), resumeSeconds: resumeOrOpts }
      : resumeOrOpts || maybeOpts || {};

  const params = new URLSearchParams({
    media,
    id: String(id),
    tv: "1",
  });
  if (media === "tv") {
    params.set("s", String(season));
    params.set("e", String(episode));
  }
  appendPlaybackPrefs(params, getPlaybackPrefs());
  const pluginId = opts.pluginId || null;
  const fromLaunch =
    typeof opts.server === "string" && opts.server.trim()
      ? opts.server.trim().toLowerCase()
      : null;
  let server =
    fromLaunch && fromLaunch !== "auto" && fromLaunch !== "null"
      ? fromLaunch
      : null;
  // Sub/Dub preference only for anime — never force server=sub onto general.
  if (!server && opts.contentKind !== "general") {
    server = getActivePluginPreferredServer(pluginId);
    if (!server) {
      const remembered = getRememberedAnimeServer();
      if (remembered === "dub" || remembered === "sub") server = remembered;
    }
  }
  if (server) params.set("server", server);
  else params.delete("server");
  // Sub/Dub: keep audio pref aligned with server when the plugin uses those ids.
  if (server === "dub") params.set("audio", "dub");
  else if (server === "sub") params.set("audio", "original");
  if (opts.contentKind === "anime" || opts.contentKind === "general") {
    params.set("content", opts.contentKind);
  } else if (server === "sub" || server === "dub") {
    params.set("content", "anime");
  }
  // Always Mac proxy — never open provider UI on the TV.
  // Capture relay when the caller asks, or when the stream plugin declares it.
  const streamManifest =
    (pluginId ? getBuiltinManifest(pluginId) : null) ||
    getActiveStreamPlugin()?.manifest ||
    null;
  const wantsRelay =
    opts.mode === "relay" || streamManifest?.tv?.captureRelay === true;
  params.set("mode", wantsRelay ? "relay" : "hls");

  let t = opts.resumeSeconds;
  if (t == null) {
    const saved = getContinueWatching(media, id);
    const sameEpisode =
      media !== "tv" ||
      ((saved?.season ?? 1) === season && (saved?.episode ?? 1) === episode);
    if (sameEpisode && saved && saved.currentTime > 5) {
      t = saved.currentTime;
    }
  }
  if (t != null && t >= 5) {
    params.set("t", String(Math.floor(t)));
  }
  if (typeof window !== "undefined") {
    const saved = getContinueWatching(media, id);
    if (saved?.title) params.set("title", saved.title);
    if (saved?.poster_url) params.set("poster", saved.poster_url);
  }

  // Default (packaged) IPK: return to Solo UI, not Mac light /tv/home.
  const packagedBack = packagedSoloHomeUrl();
  if (packagedBack) params.set("back", packagedBack);

  const path = `/tv/watch?${params}`;

  // Packaged file:// apps need an absolute LAN Mac origin (keypad or bake).
  const baked = bakedTvOrigin();
  const stored = typeof window !== "undefined" ? storedTvMacOrigin() : null;
  const origin = stored || baked;
  if (typeof window === "undefined") {
    return origin ? `${origin}${path}` : path;
  }

  if (window.location.protocol === "file:") {
    if (origin) return `${origin}${path}`;
    return path;
  }

  // Already on the Mac static server (or same LAN host).
  return path;
}

/** True when we can navigate to the Mac HLS player. */
export function canUseTvMacWatch(): boolean {
  if (typeof window === "undefined") return false;
  if (window.location.protocol === "file:") {
    return Boolean(storedTvMacOrigin() || bakedTvOrigin());
  }
  return window.location.protocol === "http:" || window.location.protocol === "https:";
}

/**
 * TV Mac-resolve profile for the CineSrc community plugin.
 * Loaded by webos/scripts/resolve-stream-embed.mjs (no provider code in core scripts).
 */

/** @type {import('../../webos/scripts/resolve-stream-embed.mjs').StreamResolveProfile} */
const profile = {
  id: "cinesrc",
  label: "CineSrc",
  playContent: "general",
  origin: "https://cinesrc.st",
  /** postMessage origin substring + event prefix for Mac embed iframe on TV */
  messageOriginIncludes: "cinesrc.st",
  messagePrefix: "cinesrc:",
  serverStorageKey: "oxidesync_stream_server_cinesrc",
  servers: [
    null,
    "nebula",
    "lisbon",
    "wave",
    "orbit",
    "storm",
    "aurora",
    "light",
  ],
  playerGlobals: ["__cinesrcHls"],
  playSelectors: [
    ".notflix-center-play",
    "button",
    "[role='button']",
    ".play",
    "#play",
  ],
  preferUrlSubstrings: [
    "cinesrc.st/api/playlist/",
    "cinesrc.st",
    "/api/playlist/",
    "bright67.online",
    "/stream/m3u8",
    "lightspeed.st",
  ],
  deprioritizeUrlSubstrings: ["cheaptruckrepairs"],
  buildEmbedUrl({
    media,
    id,
    season = 1,
    episode = 1,
    server = null,
    audio,
    subs,
  }) {
    let path;
    if (media === "tv") {
      path = `https://cinesrc.st/embed/tv/${id}?s=${season}&e=${episode}&autoplay=true&controls=true`;
    } else {
      path = `https://cinesrc.st/embed/movie/${id}?autoplay=true&controls=true`;
    }
    const url = new URL(path);
    if (server) {
      url.searchParams.set("lastserver", server);
      url.searchParams.set("prioritize", "true");
    }
    if (audio === "dub") url.searchParams.set("audio", "dub");
    if (subs === "off") url.searchParams.set("subtitles", "false");
    else if (subs === "en") {
      url.searchParams.set("subtitles", "auto");
      url.searchParams.set("subtitlelang", "English");
    } else if (subs === "auto") {
      url.searchParams.set("subtitles", "auto");
    }
    return url.toString();
  },
};

export default profile;

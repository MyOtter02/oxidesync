#!/usr/bin/env node
/**
 * Serve OxideSolo static export for LG webOS + resolve stream embeds on Mac.
 *
 * TV Chromium often cannot finish anti-bot / MSE players inside an iframe.
 * Play routes through /tv/play which resolves HLS on the Mac and proxies it.
 * Provider details come from stream resolve profiles (see resolve-stream-embed.mjs).
 */
import { createServer } from "node:http";
import { execSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  renameSync,
  unlinkSync,
  statSync,
  createReadStream,
} from "node:fs";
import { dirname, extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { homedir, networkInterfaces } from "node:os";
import {
  getDefaultStreamResolveProfileId,
  getStreamResolveProfile,
  loadPluginStreamResolveProfiles,
  listStreamResolveProfiles,
  resolveStreamEmbedPlaylist,
} from "./resolve-stream-embed.mjs";
import {
  captureRelayPlayerHtml,
  getCaptureRelaySession,
  readCaptureRelayChunks,
  startCaptureRelay,
  stopCaptureRelay,
} from "./stream-capture-relay.mjs";
import {
  egressFetch,
  sanitizeUpstreamReferer,
} from "./egress.mjs";
import { renderTvLiteHome } from "./tv-lite-home.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, "../..");
const frontendDir = join(root, "frontend");
const outDir = join(frontendDir, "out");
const webosDir = join(root, "webos");
const pluginsDir = join(root, "plugins", "catalog");
const port = Number(process.env.TV_PORT || 3005);
const skipBuild = process.argv.includes("--no-build");

// Provider fronts behind DDoS-Guard often use self-signed TLS.
// This process only runs on the user's Mac as a LAN stream proxy.
process.env.NODE_TLS_REJECT_UNAUTHORIZED ??= "0";
// Cursor sandboxes inject a broken PLAYWRIGHT_BROWSERS_PATH — use the real cache
// so resolve never falls through to Dia/Chrome (welcome intro).
{
  const pw = process.env.PLAYWRIGHT_BROWSERS_PATH || "";
  if (!pw || pw.includes("cursor-sandbox-cache")) {
    process.env.PLAYWRIGHT_BROWSERS_PATH = join(
      homedir(),
      "Library/Caches/ms-playwright"
    );
  }
}

await loadPluginStreamResolveProfiles(pluginsDir);

/** Live resolve status for the TV loading screen (rid → step). */
const resolveProgressByRid = new Map();

/**
 * Playwright dumps full Chromium argv (--headless, /var/folders, pid=…) into
 * Error.message. Never show that wall of text on the TV.
 */
function friendlyTvError(err, fallback = "Could not fetch the stream. Try again.") {
  const raw = String(err?.message || err || "").trim();
  if (!raw) return fallback;
  if (
    /<launching>|hide-scrollbars|blink-settings|user-data-dir=\/var\/folders|primaryHoverType|--headless|--mute-audio|Call log:|ms-playwright|Chromium\.app\/Contents|Chrome for Testing/i.test(
      raw
    )
  ) {
    return "Mac stream browser failed. On the proxy Mac: install Playwright Chromium in Oxidesync TV setup, then restart TV proxy.";
  }
  if (/Executable doesn't exist|Failed to launch|browserType\.launch|stream browser failed/i.test(raw)) {
    return "Mac stream browser missing. On the proxy Mac: Oxidesync → Settings → TV setup → Install Playwright Chromium, restart TV proxy.";
  }
  if (/Timed out|timeout/i.test(raw)) {
    return "Timed out fetching media. Keep the Mac awake with TV proxy on, then try again.";
  }
  if (/DDoS-Guard|503/i.test(raw)) {
    return "Stream provider is blocking this Mac right now. Try again in a bit.";
  }
  if (/ERR_CERT|certificate|SSL/i.test(raw)) {
    return "Stream site certificate error on the Mac. Restart TV proxy, then try again.";
  }
  if (/ECONNREFUSED|ENOTFOUND|network|fetch failed/i.test(raw)) {
    return "Mac could not reach the stream provider. Check Wi‑Fi / VPN, then try again.";
  }
  // Keep short UI copy only — never dump stacks / argv.
  const oneLine = raw.split(/\n/)[0].replace(/\s+/g, " ").trim();
  if (oneLine.length > 140) return `${oneLine.slice(0, 137)}…`;
  return oneLine || fallback;
}

function setResolveProgress(rid, title, detail = "") {
  if (!rid || typeof rid !== "string") return;
  const key = rid.slice(0, 64);
  resolveProgressByRid.set(key, {
    title: String(title || "Fetching media…"),
    detail: friendlyTvError(detail, ""),
    at: Date.now(),
  });
  // Drop stale jobs so the map cannot grow forever.
  if (resolveProgressByRid.size > 40) {
    const cutoff = Date.now() - 5 * 60 * 1000;
    for (const [k, v] of resolveProgressByRid) {
      if (!v || v.at < cutoff) resolveProgressByRid.delete(k);
    }
  }
}

function getResolveProgress(rid) {
  if (!rid) return null;
  return resolveProgressByRid.get(String(rid).slice(0, 64)) || null;
}

function clearResolveProgress(rid) {
  if (!rid) return;
  resolveProgressByRid.delete(String(rid).slice(0, 64));
}

function formatTvServerLabel(server) {
  if (!server) return "Auto";
  const raw = String(server);
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

function readPluginsStore() {
  try {
    if (!existsSync(pluginsPathFor())) {
      return { installed: [], activeStreamPluginId: null, updatedAt: 0 };
    }
    const parsed = JSON.parse(readFileSync(pluginsPathFor(), "utf8"));
    const installed = Array.isArray(parsed?.installed) ? parsed.installed : [];
    return {
      installed: installed.filter((p) => p && typeof p.id === "string"),
      activeStreamPluginId:
        typeof parsed?.activeStreamPluginId === "string"
          ? parsed.activeStreamPluginId
          : null,
      updatedAt: Number(parsed?.updatedAt) || 0,
    };
  } catch {
    return { installed: [], activeStreamPluginId: null, updatedAt: 0 };
  }
}

function writePluginsStore(body) {
  const installed = (Array.isArray(body?.installed) ? body.installed : [])
    .filter((p) => p && typeof p.id === "string")
    .map((p) => ({
      id: String(p.id),
      enabled: Boolean(p.enabled),
      installedAt:
        typeof p.installedAt === "string"
          ? p.installedAt
          : new Date().toISOString(),
      ...(p.manifest && typeof p.manifest === "object"
        ? { manifest: p.manifest }
        : {}),
    }));
  let activeStreamPluginId =
    typeof body?.activeStreamPluginId === "string"
      ? body.activeStreamPluginId
      : null;
  if (
    activeStreamPluginId &&
    !installed.some((p) => p.id === activeStreamPluginId && p.enabled)
  ) {
    activeStreamPluginId =
      installed.find((p) => p.enabled)?.id ?? null;
  }
  const store = {
    installed,
    activeStreamPluginId,
    updatedAt: Date.now(),
  };
  writeFileSync(pluginsPathFor(), JSON.stringify(store, null, 2) + "\n");
  return store;
}

function profileIsAnime(profile) {
  const raw = profile?.playContent;
  if (raw === "anime") return true;
  if (Array.isArray(raw)) return raw.includes("anime") && !raw.includes("general");
  return false;
}

function looksLikeAnimeTitle(title) {
  const t = String(title || "");
  if (!t.trim()) return false;
  // Hiragana / katakana / CJK in the display title.
  if (/[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff]/.test(t)) return true;
  if (/\b(anime|ova|ona)\b/i.test(t)) return true;
  return false;
}

function looksAnimeFromTmdb(data) {
  if (!data || typeof data !== "object") return false;
  const genres = (data.genres || []).map((g) =>
    String(g?.name || "").toLowerCase()
  );
  const lang = String(data.original_language || "").toLowerCase();
  if (genres.some((g) => g.includes("anime"))) return true;
  if (
    genres.includes("animation") &&
    (lang === "ja" || lang === "zh" || lang === "ko")
  ) {
    return true;
  }
  const name = String(data.original_name || data.original_title || data.name || data.title || "");
  return looksLikeAnimeTitle(name);
}

/** Cache TMDB anime probes so watch + resolve do not double-fetch. */
const tmdbAnimeCache = new Map();

async function tmdbLooksAnime(media, id) {
  const key = `${media}:${id}`;
  if (tmdbAnimeCache.has(key)) return tmdbAnimeCache.get(key);
  let looks = false;
  try {
    const apiKey = readTmdbKey();
    const path = media === "tv" ? `/tv/${id}` : `/movie/${id}`;
    const tmdb = new URL(`https://api.themoviedb.org/3${path}`);
    const headers = { Accept: "application/json" };
    if (apiKey.startsWith("eyJ") || apiKey.length > 40) {
      headers.Authorization = `Bearer ${apiKey}`;
    } else {
      tmdb.searchParams.set("api_key", apiKey);
    }
    const res = await fetch(tmdb.toString(), { headers });
    if (res.ok) {
      const data = await res.json();
      looks = looksAnimeFromTmdb(data);
    }
  } catch {
    looks = false;
  }
  tmdbAnimeCache.set(key, looks);
  return looks;
}

/**
 * Resolve anime vs general for TV routing. Missing content probes continue
 * meta, title, then TMDB before falling back to null (active profile ranking).
 * @returns {Promise<"anime"|"general"|null>}
 */
async function resolveTvContentKind({
  contentRaw = "",
  serverParam = "",
  title = "",
  media = "movie",
  id = 0,
  continueEntry = null,
} = {}) {
  const raw = String(contentRaw || "").trim().toLowerCase();
  if (raw === "anime" || raw === "general") return raw;
  const server = String(serverParam || "").trim().toLowerCase();
  if (server === "sub" || server === "dub") return "anime";
  const fromContinue =
    continueEntry?.contentKind || continueEntry?.content_kind || null;
  if (fromContinue === "anime" || fromContinue === "general") return fromContinue;
  if (looksLikeAnimeTitle(title) || looksLikeAnimeTitle(continueEntry?.title)) {
    return "anime";
  }
  if (id > 0) {
    if (await tmdbLooksAnime(media === "tv" ? "tv" : "movie", id)) {
      return "anime";
    }
  }
  return null;
}

/**
 * Rank enabled resolve profiles for a content kind (anime first when anime).
 * @param {"anime"|"general"|string|null|undefined} contentKind
 */
function listStreamProfilesForKind(contentKind = null) {
  const store = readPluginsStore();
  const enabledIds = (store.installed || [])
    .filter((p) => p && p.enabled && p.id)
    .map((p) => String(p.id));
  const kind = contentKind === "anime" ? "anime" : "general";
  const profiles = enabledIds
    .map((id) => getStreamResolveProfile(id))
    .filter(Boolean);
  if (!profiles.length) {
    const hostId = store.activeStreamPluginId;
    if (hostId) {
      const fromHost = getStreamResolveProfile(hostId);
      if (fromHost) return [fromHost];
    }
    const id = getDefaultStreamResolveProfileId();
    const fallback = id ? getStreamResolveProfile(id) : null;
    return fallback ? [fallback] : [];
  }
  const ranked = [...profiles].sort((a, b) => {
    const aAnime = profileIsAnime(a) ? 1 : 0;
    const bAnime = profileIsAnime(b) ? 1 : 0;
    if (kind === "anime") return bAnime - aAnime;
    return aAnime - bAnime;
  });
  const hostId = store.activeStreamPluginId;
  if (hostId) {
    const preferred = ranked.find((p) => p.id === hostId);
    // Elevate active plugin when it fits the content kind.
    if (
      preferred &&
      (kind !== "anime" ||
        profileIsAnime(preferred) ||
        !ranked.some((p) => profileIsAnime(p)))
    ) {
      return [preferred, ...ranked.filter((p) => p.id !== preferred.id)];
    }
  }
  return ranked;
}

/**
 * Pick a resolve profile among enabled host plugins.
 * Anime-focused profiles win for content=anime; otherwise prefer activeStreamPluginId.
 * @param {"anime"|"general"|string|null|undefined} contentKind
 */
function activeStreamProfile(contentKind = null) {
  return listStreamProfilesForKind(contentKind)[0] || null;
}

function preferredServerForProfile(
  profile,
  preferredServer,
  audio = "original"
) {
  const servers = profile?.servers?.length ? profile.servers : [null];
  const audioMode =
    profile?.serverMode === "audio" ||
    (servers.length === 2 &&
      servers.includes("sub") &&
      servers.includes("dub"));
  const audioAsServer = audio === "dub" ? "dub" : "sub";
  if (!preferredServer) {
    // Honor last audio pref (playback starts Dub) — do not always search Sub first.
    return audioMode ? audioAsServer : null;
  }
  if (servers.includes(preferredServer)) return preferredServer;
  // Don't pass CDN host names into audio-mode profiles, or Sub/Dub into CDN profiles.
  if (audioMode) {
    return preferredServer === "dub" || audio === "dub" ? "dub" : "sub";
  }
  if (preferredServer === "sub" || preferredServer === "dub") return null;
  return null;
}

/** @type {Map<string, {playlistUrl:string, cookieHeader:string, referer:string, embedUrl:string, at:number}>} */
const sessionCache = new Map();

/** Desktop → TV remote control queue (in-memory). */
let remoteSeq = 0;
/** @type {{seq:number,action:string,delta?:number,time?:number,server?:string|null,at:number}[]} */
const remoteQueue = [];
const REMOTE_KEEP = 40;

const dataDir = join(webosDir, "data");
mkdirSync(dataDir, { recursive: true });
const profilesMetaPath = join(dataDir, ".profiles.json");
const themeMetaPath = join(dataDir, ".theme.json");
const playbackPrefsPath = join(dataDir, ".playback-prefs.json");
const profileAssetsDir = join(dataDir, "profile-assets");
mkdirSync(profileAssetsDir, { recursive: true });

/** Default Oxidesync cobalt — used by TV launcher when Mac is offline. */
const DEFAULT_THEME_ACCENT = "#2b50c0";

/** Desktop Sub/Dub preference mirrored for TV resolve when URL omits server=. */
function readPlaybackPrefsStore() {
  try {
    if (!existsSync(playbackPrefsPath)) {
      return { audio: "original", subs: "auto", servers: {}, updatedAt: 0 };
    }
    const parsed = JSON.parse(readFileSync(playbackPrefsPath, "utf8"));
    const audio = parsed?.audio === "dub" ? "dub" : "original";
    const subsRaw = String(parsed?.subs || "auto").toLowerCase();
    const subs =
      subsRaw === "off" || subsRaw === "en" || subsRaw === "auto"
        ? subsRaw
        : "auto";
    const servers = {};
    if (parsed?.servers && typeof parsed.servers === "object") {
      for (const [id, value] of Object.entries(parsed.servers)) {
        const raw = String(value || "")
          .trim()
          .toLowerCase();
        if (!raw || raw === "auto" || raw === "null") continue;
        servers[String(id)] = raw;
      }
    }
    return {
      audio,
      subs,
      servers,
      updatedAt: Number(parsed?.updatedAt) || 0,
    };
  } catch {
    return { audio: "original", subs: "auto", servers: {}, updatedAt: 0 };
  }
}

function writePlaybackPrefsStore(body) {
  const prev = readPlaybackPrefsStore();
  const hasAudio = Object.prototype.hasOwnProperty.call(body || {}, "audio");
  const hasSubs = Object.prototype.hasOwnProperty.call(body || {}, "subs");
  const audio = hasAudio
    ? body?.audio === "dub"
      ? "dub"
      : "original"
    : prev.audio;
  const subsRaw = hasSubs
    ? String(body?.subs || "auto").toLowerCase()
    : prev.subs;
  const subs =
    subsRaw === "off" || subsRaw === "en" || subsRaw === "auto"
      ? subsRaw
      : "auto";
  const servers = { ...(prev.servers || {}) };
  if (body?.servers && typeof body.servers === "object") {
    for (const [id, value] of Object.entries(body.servers)) {
      const raw = String(value || "")
        .trim()
        .toLowerCase();
      const key = String(id).slice(0, 64);
      if (!raw || raw === "auto" || raw === "null") {
        delete servers[key];
        continue;
      }
      servers[key] = raw.slice(0, 32);
    }
  }
  const store = {
    audio,
    subs,
    servers,
    updatedAt: Date.now(),
  };
  writeFileSync(playbackPrefsPath, JSON.stringify(store, null, 2) + "\n");
  return store;
}

/**
 * Prefer URL params; fall back to desktop-mirrored Sub/Dub on the Mac proxy.
 * Only inject stored Sub/Dub when the watch is already anime-bound — never force
 * server=sub on general titles (that routes resolve into a failing anime loop).
 * @returns {{ audio: string, server: string|null, subs: string }}
 */
function resolveWatchAudioPrefs(url) {
  const stored = readPlaybackPrefsStore();
  const hasAudioParam = url.searchParams.has("audio");
  const audioParam = (url.searchParams.get("audio") || "").trim().toLowerCase();
  const contentRaw = (url.searchParams.get("content") || "").trim().toLowerCase();
  const animeBound =
    contentRaw === "anime" ||
    audioParam === "dub" ||
    (url.searchParams.get("server") || "").trim().toLowerCase() === "dub" ||
    (url.searchParams.get("server") || "").trim().toLowerCase() === "sub";
  let audio = hasAudioParam
    ? audioParam === "dub"
      ? "dub"
      : "original"
    : animeBound && stored.audio === "dub"
      ? "dub"
      : "original";
  const subsRaw = (url.searchParams.get("subs") || stored.subs || "auto").toLowerCase();
  const subs =
    subsRaw === "off" || subsRaw === "en" || subsRaw === "auto"
      ? subsRaw
      : "auto";
  let server =
    (url.searchParams.get("server") || "").trim().toLowerCase() || null;
  if (server === "auto" || server === "null" || server === "") server = null;
  if (!server && animeBound) {
    const fromPlugin = Object.values(stored.servers || {}).find(
      (v) => v === "dub" || v === "sub"
    );
    if (fromPlugin) server = fromPlugin;
    else if (audio === "dub" || stored.audio === "dub") server = "dub";
  }
  // Align audio with explicit Sub/Dub server preference when URL omitted audio=.
  if (!hasAudioParam && (server === "dub" || server === "sub")) {
    audio = server === "dub" ? "dub" : "original";
  }
  return { audio, server, subs };
}

function readThemeStore() {
  try {
    if (!existsSync(themeMetaPath)) {
      return {
        accent: DEFAULT_THEME_ACCENT,
        accentHover: null,
        themeId: "default",
        updatedAt: 0,
      };
    }
    const parsed = JSON.parse(readFileSync(themeMetaPath, "utf8"));
    const accent =
      typeof parsed?.accent === "string" && /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(
        parsed.accent.trim()
      )
        ? parsed.accent.trim()
        : DEFAULT_THEME_ACCENT;
    return {
      accent,
      accentHover:
        typeof parsed?.accentHover === "string" ? parsed.accentHover.trim() : null,
      themeId: typeof parsed?.themeId === "string" ? parsed.themeId : null,
      updatedAt: Number(parsed?.updatedAt) || 0,
    };
  } catch {
    return {
      accent: DEFAULT_THEME_ACCENT,
      accentHover: null,
      themeId: "default",
      updatedAt: 0,
    };
  }
}

function writeThemeStore(body) {
  const accentRaw = String(body?.accent || "").trim();
  const accent = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(accentRaw)
    ? accentRaw
    : DEFAULT_THEME_ACCENT;
  const hoverRaw = String(body?.accentHover || "").trim();
  const store = {
    accent,
    accentHover: /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(hoverRaw)
      ? hoverRaw
      : null,
    themeId: typeof body?.themeId === "string" ? body.themeId.slice(0, 64) : null,
    updatedAt: Date.now(),
  };
  writeFileSync(themeMetaPath, JSON.stringify(store, null, 2) + "\n");
  return store;
}
const CONTINUE_MAX = 24;
const BOOKMARKS_MAX = 200;
/** Active profile for the current HTTP handler (continue/bookmarks/plugins). */
let requestProfileId = "default";

function sanitizeProfileId(id) {
  const raw = String(id || "").trim();
  if (!raw) return "default";
  return raw.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64) || "default";
}

function mimeToExt(mime) {
  const m = String(mime || "").toLowerCase();
  if (m.includes("png")) return "png";
  if (m.includes("gif")) return "gif";
  if (m.includes("webp")) return "webp";
  return "jpg";
}

/** data:image/...;base64,... → { buf, ext } or null */
function decodeDataUrl(dataUrl) {
  if (typeof dataUrl !== "string" || !dataUrl.startsWith("data:")) return null;
  const comma = dataUrl.indexOf(",");
  if (comma < 0) return null;
  const header = dataUrl.slice(0, comma);
  const payload = dataUrl.slice(comma + 1);
  const mime = (/data:([^;,]+)/i.exec(header) || [])[1] || "image/jpeg";
  const isBase64 = /;base64/i.test(header);
  try {
    const buf = isBase64
      ? Buffer.from(payload, "base64")
      : Buffer.from(decodeURIComponent(payload), "utf8");
    if (!buf.length) return null;
    return { buf, ext: mimeToExt(mime), mime };
  } catch {
    return null;
  }
}

function profileAssetDir(profileId) {
  const dir = join(profileAssetsDir, sanitizeProfileId(profileId));
  mkdirSync(dir, { recursive: true });
  return dir;
}

/** Persist huge hover/avatar data-URLs as files so LG TV can load via HTTP. */
function persistProfileMedia(profiles) {
  const out = [];
  for (const p of profiles || []) {
    if (!p || typeof p.id !== "string") continue;
    const next = { ...p };
    const dir = profileAssetDir(p.id);
    if (typeof p.hoverBgDataUrl === "string" && p.hoverBgDataUrl.startsWith("data:")) {
      const decoded = decodeDataUrl(p.hoverBgDataUrl);
      if (decoded) {
        // Clear previous hover.* variants
        for (const ext of ["jpg", "jpeg", "png", "gif", "webp"]) {
          const prev = join(dir, `hover.${ext}`);
          if (existsSync(prev)) {
            try {
              unlinkSync(prev);
            } catch {
              /* ignore */
            }
          }
        }
        writeFileSync(join(dir, `hover.${decoded.ext}`), decoded.buf);
        next.hoverBgDataUrl = null;
        next.hoverBgExt = decoded.ext;
      }
    }
    if (typeof p.avatarDataUrl === "string" && p.avatarDataUrl.startsWith("data:")) {
      const decoded = decodeDataUrl(p.avatarDataUrl);
      if (decoded && decoded.buf.length > 8_000) {
        writeFileSync(join(dir, `avatar.${decoded.ext}`), decoded.buf);
        // Keep a small still in JSON for desktop; TV prefers HTTP when present.
        next.avatarExt = decoded.ext;
      }
    }
    out.push(next);
  }
  return out;
}

function findAssetFile(profileId, stem) {
  const dir = join(profileAssetsDir, sanitizeProfileId(profileId));
  for (const ext of ["jpg", "jpeg", "png", "gif", "webp"]) {
    const file = join(dir, `${stem}.${ext}`);
    if (existsSync(file)) return { file, ext };
  }
  return null;
}

function isPrivateLanIp(ip) {
  const s = String(ip || "");
  if (s.startsWith("192.168.")) return true;
  if (/^10\./.test(s)) return true;
  // RFC1918 172.16.0.0/12 — iPhone hotspot is often 172.20.10.x
  const m = s.match(/^172\.(\d+)\./);
  if (m) {
    const n = Number(m[1]);
    return n >= 16 && n <= 31;
  }
  return false;
}

function isUsableLanOrigin(origin) {
  try {
    const u = new URL(origin);
    const host = u.hostname;
    // Never advertise loopback to TVs / LAN clients.
    if (host === "127.0.0.1" || host === "localhost") return false;
    return isPrivateLanIp(host);
  } catch {
    return false;
  }
}

function publicProxyOrigin(req) {
  // Prefer the Host the TV/desktop actually used — that IP already works.
  const host = req?.headers?.host;
  if (host) {
    const candidate = `http://${host}`.replace(/\/$/, "");
    if (isUsableLanOrigin(candidate)) return candidate;
  }
  const lan = detectLanIp();
  if (lan && lan !== "127.0.0.1") {
    const candidate = `http://${lan}:${port}`;
    if (isUsableLanOrigin(candidate)) return candidate;
  }
  try {
    const localPath = join(webosDir, "data", "config.local.json");
    if (existsSync(localPath)) {
      const json = JSON.parse(readFileSync(localPath, "utf8"));
      const hosted = String(json.HOSTED_ORIGIN || "").trim().replace(/\/$/, "");
      if (hosted && isUsableLanOrigin(hosted)) return hosted;
    }
  } catch {
    /* ignore */
  }
  return `http://127.0.0.1:${port}`;
}

/** Rewrite stored profiles so TV gets http://…/tv/profile-media/… URLs. */
function hydrateProfilesForClient(profiles, origin) {
  const base = String(origin || "").replace(/\/$/, "");
  return (Array.isArray(profiles) ? profiles : []).map((p) => {
    if (!p || typeof p.id !== "string") return p;
    const next = { ...p };
    const hover = findAssetFile(p.id, "hover");
    if (hover) {
      let ver = 0;
      try {
        ver = statSync(hover.file).mtimeMs | 0;
      } catch {
        /* ignore */
      }
      next.hoverBgDataUrl = `${base}/tv/profile-media/${encodeURIComponent(p.id)}/hover.${hover.ext}?v=${ver}`;
    }
    // Avatars: prefer embedded data: URLs (reliable on webOS). Only fall back to
    // HTTP when JSON has no still (file-only). Never replace a working data: still
    // with a VPN-routed http URL.
    if (
      !next.avatarDataUrl ||
      typeof next.avatarDataUrl !== "string" ||
      !next.avatarDataUrl.startsWith("data:")
    ) {
      const avatar = findAssetFile(p.id, "avatar");
      if (avatar) {
        let ver = 0;
        try {
          ver = statSync(avatar.file).mtimeMs | 0;
        } catch {
          /* ignore */
        }
        next.avatarDataUrl = `${base}/tv/profile-media/${encodeURIComponent(p.id)}/avatar.${avatar.ext}?v=${ver}`;
      }
    }
    return next;
  });
}

function setRequestProfile(id) {
  requestProfileId = sanitizeProfileId(id);
  return requestProfileId;
}

function profileDataDir(profileId = requestProfileId) {
  const dir = join(dataDir, "profiles", sanitizeProfileId(profileId));
  mkdirSync(dir, { recursive: true });
  return dir;
}

function continuePathFor(profileId = requestProfileId) {
  return join(profileDataDir(profileId), ".continue-watching.json");
}
function bookmarksPathFor(profileId = requestProfileId) {
  return join(profileDataDir(profileId), ".bookmarks.json");
}
function pluginsPathFor(profileId = requestProfileId) {
  return join(profileDataDir(profileId), ".plugins.json");
}

function readContinueItems() {
  try {
    if (!existsSync(continuePathFor())) return [];
    const parsed = JSON.parse(readFileSync(continuePathFor(), "utf8"));
    const items = Array.isArray(parsed?.items)
      ? parsed.items
      : Array.isArray(parsed)
        ? parsed
        : [];
    const map = new Map();
    for (const raw of items) {
      const e = normalizeContinueEntry(raw);
      if (!e) continue;
      const k = entryKey(e);
      const prev = map.get(k);
      if (!prev || (e.updatedAt || 0) >= (prev.updatedAt || 0)) map.set(k, e);
    }
    return [...map.values()];
  } catch {
    return [];
  }
}

function writeContinueItems(items) {
  const map = new Map();
  for (const raw of Array.isArray(items) ? items : []) {
    const e = normalizeContinueEntry(raw);
    if (!e) continue;
    map.set(entryKey(e), e);
  }
  const next = [...map.values()]
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
    .slice(0, CONTINUE_MAX);
  writeFileSync(
    continuePathFor(),
    JSON.stringify({ items: next, updatedAt: Date.now() }, null, 2) + "\n"
  );
  return next;
}

function normalizeContinueId(id) {
  const n = typeof id === "number" ? id : Number(id);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function entryKey(e) {
  return `${e.media_type}:${normalizeContinueId(e.id)}`;
}

function normalizeContinueEntry(entry) {
  if (!entry?.media_type) return null;
  const id = normalizeContinueId(entry.id);
  if (!id) return null;
  return {
    ...entry,
    id,
    currentTime: Math.max(0, Number(entry.currentTime) || 0),
    duration: Math.max(0, Number(entry.duration) || 0),
    progress: Math.max(0, Number(entry.progress) || 0),
    updatedAt: Number(entry.updatedAt) || 0,
  };
}

function mergeContinueEntry(existing, incoming) {
  if (!existing) return incoming;
  if (!incoming) return existing;
  // Never let another title's clock bleed in — keys already match.
  return (incoming.updatedAt || 0) >= (existing.updatedAt || 0)
    ? { ...existing, ...incoming, id: incoming.id, media_type: incoming.media_type }
    : { ...incoming, ...existing, ...pickNewerProgress(existing, incoming), id: existing.id, media_type: existing.media_type };
}

function pickNewerProgress(a, b) {
  const useB = (b.updatedAt || 0) >= (a.updatedAt || 0);
  const src = useB ? b : a;
  const contentKind =
    src.contentKind ||
    src.content_kind ||
    a.contentKind ||
    a.content_kind ||
    b.contentKind ||
    b.content_kind;
  return {
    currentTime: src.currentTime,
    duration: src.duration,
    progress: src.progress,
    playing: src.playing,
    season: src.season,
    episode: src.episode,
    updatedAt: src.updatedAt,
    ...(contentKind === "anime" || contentKind === "general"
      ? { contentKind }
      : {}),
  };
}

function upsertContinueEntry(entry) {
  const normalized = normalizeContinueEntry(entry);
  if (!normalized) return readContinueItems();
  const items = readContinueItems();
  const key = entryKey(normalized);
  const map = new Map(
    items
      .map((e) => normalizeContinueEntry(e))
      .filter(Boolean)
      .map((e) => [entryKey(e), e])
  );
  map.set(key, mergeContinueEntry(map.get(key), normalized));
  return writeContinueItems([...map.values()]);
}

function removeContinueEntry(media_type, id) {
  return writeContinueItems(
    readContinueItems().filter(
      (e) => !(e.media_type === media_type && Number(e.id) === Number(id))
    )
  );
}

function readBookmarksStore() {
  try {
    if (!existsSync(bookmarksPathFor())) {
      return { items: [], updatedAt: 0 };
    }
    const parsed = JSON.parse(readFileSync(bookmarksPathFor(), "utf8"));
    const items = Array.isArray(parsed?.items)
      ? parsed.items
      : Array.isArray(parsed)
        ? parsed
        : [];
    return {
      items: items.filter((e) => e && e.id && e.media_type),
      updatedAt: Number(parsed?.updatedAt) || 0,
    };
  } catch {
    return { items: [], updatedAt: 0 };
  }
}

function readBookmarkItems() {
  return readBookmarksStore().items;
}

function writeBookmarkItems(items) {
  const next = (Array.isArray(items) ? items : [])
    .filter((e) => e && e.id && e.media_type)
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
    .slice(0, BOOKMARKS_MAX);
  const updatedAt = Date.now();
  writeFileSync(
    bookmarksPathFor(),
    JSON.stringify({ items: next, updatedAt }, null, 2) + "\n"
  );
  return next;
}

function upsertBookmarkEntry(entry) {
  if (!entry?.id || !entry?.media_type) return readBookmarkItems();
  const items = readBookmarkItems();
  const key = entryKey(entry);
  const map = new Map(items.map((e) => [entryKey(e), e]));
  const prev = map.get(key);
  const incoming = {
    ...entry,
    updatedAt: entry.updatedAt || Date.now(),
  };
  if (!prev || (incoming.updatedAt || 0) >= (prev.updatedAt || 0)) {
    map.set(key, { ...prev, ...incoming });
  }
  return writeBookmarkItems([...map.values()]);
}

function removeBookmarkEntry(media_type, id) {
  return writeBookmarkItems(
    readBookmarkItems().filter(
      (e) => !(e.media_type === media_type && Number(e.id) === Number(id))
    )
  );
}

function pushRemoteCommand(cmd) {
  remoteSeq += 1;
  const item = {
    seq: remoteSeq,
    action: String(cmd.action || ""),
    at: Date.now(),
  };
  if (typeof cmd.delta === "number") item.delta = cmd.delta;
  if (typeof cmd.time === "number") item.time = cmd.time;
  if (typeof cmd.season === "number") item.season = cmd.season;
  if (typeof cmd.episode === "number") item.episode = cmd.episode;
  if (cmd.server !== undefined) {
    item.server = cmd.server == null || cmd.server === "" ? null : String(cmd.server);
  }
  remoteQueue.push(item);
  while (remoteQueue.length > REMOTE_KEEP) remoteQueue.shift();
  return item;
}

function pollRemoteCommands(after) {
  const n = Number(after) || 0;
  return remoteQueue.filter((c) => c.seq > n);
}

function remoteLatestSeq() {
  return remoteSeq;
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      try {
        const raw = Buffer.concat(chunks).toString("utf8");
        resolve(raw ? JSON.parse(raw) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on("error", reject);
  });
}

function corsHeaders(extra = {}) {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET,POST,PUT,OPTIONS",
    "Access-Control-Allow-Headers":
      "Content-Type, Access-Control-Request-Private-Network",
    "Access-Control-Allow-Private-Network": "true",
    ...extra,
  };
}

function corsJson(res, status, body) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    ...corsHeaders(),
  });
  res.end(JSON.stringify(body));
}

function isHomeLanIp(ip) {
  return isPrivateLanIp(ip);
}

function isPhysicalLanIface(name) {
  return /^(en|eth|wlan)\d+$/i.test(String(name || ""));
}

function listHomeLanIps() {
  // Prefer Wi‑Fi/Ethernet (en0…) over utun/VPN which can also be 172.x.
  const preferred = [];
  const other = [];
  try {
    const nets = networkInterfaces();
    for (const [name, entries] of Object.entries(nets)) {
      for (const net of entries || []) {
        const family = net.family === "IPv4" || net.family === 4;
        if (family && !net.internal && net.address && isHomeLanIp(net.address)) {
          if (isPhysicalLanIface(name)) preferred.push(net.address);
          else other.push(net.address);
        }
      }
    }
  } catch {
    /* sandbox / restricted environments */
  }
  return preferred.length ? preferred : other;
}

function detectLanIp() {
  // Live home LAN first (DHCP changes often). Only keep HOSTED_ORIGIN if that
  // host is still one of this Mac's active ifaces — never sticky-stale VPN/LAN.
  const live = listHomeLanIps();
  try {
    const localPath = join(webosDir, "data", "config.local.json");
    if (existsSync(localPath)) {
      const json = JSON.parse(readFileSync(localPath, "utf8"));
      const origin = String(json.HOSTED_ORIGIN || "").trim();
      const m = origin.match(/^https?:\/\/([^/:]+)/i);
      if (m?.[1] && isHomeLanIp(m[1]) && live.includes(m[1])) return m[1];
    }
  } catch {
    /* ignore */
  }
  if (live[0]) return live[0];
  return process.env.TV_HOST || "127.0.0.1";
}

function readTmdbKey() {
  if (process.env.TMDB_API_KEY?.trim()) return process.env.TMDB_API_KEY.trim();
  if (process.env.NEXT_PUBLIC_TMDB_API_KEY?.trim()) {
    return process.env.NEXT_PUBLIC_TMDB_API_KEY.trim();
  }
  const localPath = join(webosDir, "data", "config.local.json");
  if (existsSync(localPath)) {
    const json = JSON.parse(readFileSync(localPath, "utf8"));
    if (json.TMDB_API_KEY?.trim()) return json.TMDB_API_KEY.trim();
  }
  throw new Error("Missing TMDB API key in env or webos/data/config.local.json");
}

if (!skipBuild) {
  const tmdbKey = readTmdbKey();
  console.log("Building static TV export…");
  execSync("npm install", { cwd: frontendDir, stdio: "inherit" });
  const hostedOrigin = `http://${detectLanIp()}:${port}`;
  execSync("npx next build", {
    cwd: frontendDir,
    stdio: "inherit",
    env: {
      ...process.env,
      WEBOS_BUILD: "1",
      NEXT_PUBLIC_WEBOS: "1",
      NEXT_PUBLIC_TMDB_CLIENT: "1",
      NEXT_PUBLIC_TMDB_API_KEY: tmdbKey,
      NEXT_PUBLIC_APP_NAME: "OxideSolo",
      NEXT_PUBLIC_API_URL: "",
      NEXT_PUBLIC_WS_URL: "",
      NEXT_PUBLIC_TV_ORIGIN: hostedOrigin,
    },
  });
}

if (!existsSync(outDir)) {
  throw new Error("frontend/out missing after build");
}

function isDesktopExport(dir) {
  try {
    const html = readFileSync(join(dir, "index.html"), "utf8");
    return (
      html.includes('remove("webos-tv")') ||
      html.includes('remove(\\"webos-tv\\")') ||
      html.includes("delete window.__OXIDE_TV__")
    );
  } catch {
    return false;
  }
}

if (skipBuild && isDesktopExport(outDir)) {
  throw new Error(
    "frontend/out is a desktop export (desktop npm run dev overwrote TV assets). " +
      "Rebuild TV UI: node webos/scripts/serve-tv.mjs   (omit --no-build)"
  );
}

// Ensure local HLS.js for TV (CDN often blocked / slow on webOS).
{
  const hlsOut = join(outDir, "tv-assets");
  const hlsFile = join(hlsOut, "hls.min.js");
  const hlsSrc = join(webosDir, "assets/hls.min.js");
  if (!existsSync(hlsFile) && existsSync(hlsSrc)) {
    execSync(`mkdir -p "${hlsOut}" && cp "${hlsSrc}" "${hlsFile}"`);
  }
}

const mime = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".ico": "image/x-icon",
  ".mp4": "video/mp4",
  ".m3u8": "application/vnd.apple.mpegurl",
  ".ts": "video/mp2t",
  ".txt": "text/plain; charset=utf-8",
};

function resolveFile(urlPath) {
  let path = decodeURIComponent((urlPath || "/").split("?")[0]);
  if (path.endsWith("/")) path += "index.html";
  if (path === "" || path === "/") path = "/index.html";
  if (/^\/solo\/watch\/(movie|tv)\/\d+\/?$/i.test(path)) {
    path = "/solo/watch/index.html";
  }
  const file = normalize(join(outDir, path));
  if (!file.startsWith(outDir)) return null;
  if (existsSync(file) && statSync(file).isFile()) return file;
  const asIndex = normalize(join(outDir, path, "index.html"));
  if (asIndex.startsWith(outDir) && existsSync(asIndex)) return asIndex;
  return null;
}

function cacheKey(media, id, season, episode) {
  return `${media}:${id}:${season}:${episode}`;
}

async function streamEmbedUrl(
  media,
  id,
  season,
  episode,
  server = null,
  title = "",
  contentKind = null
) {
  const kind =
    contentKind === "anime"
      ? "anime"
      : contentKind === "general"
        ? "general"
        : null;
  // Uses listStreamProfilesForKind (active / ranked registry profiles).
  const ranked = listStreamProfilesForKind(kind);
  if (!ranked.length) {
    throw new Error(
      "No stream resolve profile loaded (plugins/catalog/*/tv-resolve-profile.mjs)"
    );
  }
  const audio =
    server === "dub" ? "dub" : server === "sub" ? "sub" : "original";
  const args = {
    media,
    id,
    season,
    episode,
    server,
    audio,
    subs: "auto",
    title,
  };
  let lastErr = null;
  for (const profile of ranked) {
    try {
      if (typeof profile.resolveEmbedUrl === "function") {
        const url = await profile.resolveEmbedUrl(args);
        if (url) return url;
      } else if (typeof profile.buildEmbedUrl === "function") {
        const url = profile.buildEmbedUrl(args);
        if (url) return url;
      }
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr || new Error("No stream URL from enabled plugins");
}

/**
 * Match a resolve profile to an embed URL via origin hints (no brand ids).
 */
function profileForEmbedUrl(embedUrl, contentKind = null) {
  const u = String(embedUrl || "");
  const ranked = listStreamProfilesForKind(contentKind);
  const seen = new Set(ranked.map((p) => p.id));
  /** @type {any[]} */
  const candidates = [...ranked];
  for (const stub of listStreamResolveProfiles()) {
    if (!stub?.id || seen.has(stub.id)) continue;
    const full = getStreamResolveProfile(stub.id);
    if (full) candidates.push(full);
  }
  for (const profile of candidates) {
    const needle = String(profile?.messageOriginIncludes || "").trim();
    if (needle && u.includes(needle)) return profile;
    try {
      const host = profile?.origin ? new URL(profile.origin).hostname : "";
      if (host && u.includes(host)) return profile;
    } catch {
      /* ignore */
    }
  }
  return activeStreamProfile(contentKind);
}

/**
 * Desktop-style player: iframe the active stream profile directly (instant).
 * Served from the Mac HTTP origin so webOS is not stuck on file:// iframes.
 * Play/sync bridges use profile messageProtocol / command templates when set;
 * otherwise generic postMessage { type:"video_control", action }.
 */
function embedPlayerHtml({ title, embedUrl, backHref, hlsFallbackHref }) {
  const profile = profileForEmbedUrl(embedUrl);
  const originNeedle = JSON.stringify(
    profile?.messageOriginIncludes ||
      (() => {
        try {
          return profile?.origin ? new URL(profile.origin).hostname : "";
        } catch {
          return "";
        }
      })()
  );
  const msgPrefix = JSON.stringify(profile?.messagePrefix || "");
  const messageProtocol = JSON.stringify(profile?.messageProtocol || "");
  const messageTargetOrigin = JSON.stringify(
    profile?.messageTargetOrigin || "*"
  );
  const useMessageChannel = Boolean(profile?.useMessageChannel);
  const playCommand = JSON.stringify(
    profile?.messagePlayCommand ||
      (profile?.messageProtocol
        ? {
            protocol: profile.messageProtocol,
            type: "command",
            command: "play",
          }
        : { type: "video_control", action: "play" })
  );
  const connectCommand = JSON.stringify(
    profile?.messageConnectCommand ||
      (profile?.messageProtocol
        ? { protocol: profile.messageProtocol, type: "connect" }
        : null)
  );
  const playerTitle = JSON.stringify(profile?.label || "Stream");
  const referrerPolicy = profile?.iframeReferrerPolicy || "no-referrer";
  // webOS often paints a black provider iframe — auto-fall back to Mac HLS.
  const autoHlsMs =
    typeof profile?.embedAutoHlsMs === "number"
      ? profile.embedAutoHlsMs
      : 10000;
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
  <title>${title}</title>
  <style>
    * { box-sizing: border-box; }
    html, body {
      margin: 0; padding: 0; width: 100%; height: 100%;
      background: #000; color: #fff;
      font-family: system-ui, -apple-system, sans-serif;
      overflow: hidden;
    }
    #frame {
      position: fixed; inset: 0; width: 100vw; height: 100vh;
      border: 0; background: #000; z-index: 1;
    }
    #veil {
      position: fixed; inset: 0; z-index: 5;
      display: flex; flex-direction: column;
      align-items: center; justify-content: center;
      background: #000; text-align: center; padding: 4vh;
      transition: opacity 200ms ease;
    }
    #veil.is-gone { opacity: 0; pointer-events: none; }
    #veil .spin {
      width: 5vh; height: 5vh; margin: 0 auto 2vh;
      border: .45vh solid rgba(255,255,255,.2);
      border-top-color: #fff; border-radius: 50%;
      animation: spin .9s linear infinite;
    }
    @keyframes spin { to { transform: rotate(360deg); } }
    #veil .title { font-size: 3.6vh; font-weight: 600; margin: 0; }
    #veil .muted { margin-top: 1.2vh; font-size: 2vh; opacity: .65; }
    #back {
      position: fixed; top: 2.2vh; left: 2.2vw; z-index: 10;
      width: 5.2vh; height: 5.2vh; padding: 0;
      display: inline-flex; align-items: center; justify-content: center;
      border-radius: 50%;
      background: rgba(0,0,0,.55); border: 1px solid rgba(255,255,255,.18);
      color: #fff; text-decoration: none;
    }
    #back svg { width: 2.8vh; height: 2.8vh; display: block; pointer-events: none; }
    #back:focus, #back.is-tv-focused {
      outline: none;
      background: rgba(255,255,255,.14);
      box-shadow: 0 0 0 .35vh #000, 0 0 0 .7vh #fff;
    }
    #fallback {
      position: fixed; right: 2.2vw; bottom: 2.8vh; z-index: 10;
      padding: 1.1vh 1.8vw; border-radius: 999px;
      background: rgba(255,255,255,.12); border: 1px solid rgba(255,255,255,.22);
      color: #fff; text-decoration: none; font-size: 1.9vh;
      opacity: 0; pointer-events: none; transition: opacity 160ms ease;
    }
    #fallback.is-on { opacity: 1; pointer-events: auto; }
  </style>
</head>
<body>
  <a id="back" href="${backHref}" aria-label="Home" title="Home"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg></a>
  <div id="veil">
    <div class="spin" aria-hidden="true"></div>
    <p class="title" id="veilTitle">Starting ${profile?.label || "stream"}…</p>
    <p class="muted" id="veilMuted">If this stays black on TV, switching to Mac stream…</p>
  </div>
  <iframe
    id="frame"
    src="${String(embedUrl).replace(/"/g, "&quot;")}"
    title=${playerTitle}
    allow="autoplay; fullscreen; picture-in-picture; encrypted-media; clipboard-write"
    allowfullscreen
    referrerpolicy="${referrerPolicy}"
  ></iframe>
  <a id="fallback" href="${hlsFallbackHref}">Use Mac stream</a>
  <script>
    (function () {
      var veil = document.getElementById("veil");
      var veilTitle = document.getElementById("veilTitle");
      var veilMuted = document.getElementById("veilMuted");
      var fallback = document.getElementById("fallback");
      var originNeedle = ${originNeedle};
      var msgPrefix = ${msgPrefix};
      var messageProtocol = ${messageProtocol};
      var messageTargetOrigin = ${messageTargetOrigin};
      var useMessageChannel = ${useMessageChannel ? "true" : "false"};
      var playCommand = ${playCommand};
      var connectCommand = ${connectCommand};
      var hlsFallback = ${JSON.stringify(hlsFallbackHref)};
      var autoHlsMs = ${JSON.stringify(autoHlsMs)};
      var ready = false;
      var redirected = false;
      var embedPort = null;
      function hideVeil() {
        ready = true;
        veil.classList.add("is-gone");
      }
      function postToEmbed(payload) {
        var frame = document.getElementById("frame");
        if (!frame || !frame.contentWindow) return;
        try {
          if (useMessageChannel && embedPort) {
            embedPort.postMessage(payload);
            return;
          }
        } catch (e) {}
        try {
          frame.contentWindow.postMessage(payload, messageTargetOrigin || "*");
        } catch (e) {}
      }
      function kickEmbedPlay() {
        if (playCommand) postToEmbed(playCommand);
      }
      function goHls(reason) {
        if (ready || redirected || !hlsFallback) return;
        redirected = true;
        if (veilTitle) veilTitle.textContent = "Switching to Mac stream…";
        if (veilMuted) veilMuted.textContent = reason || "Embed blank on this TV";
        fallback.classList.add("is-on");
        window.setTimeout(function () {
          window.location.replace(hlsFallback);
        }, 900);
      }
      function onHostEvent(data) {
        if (!data || typeof data !== "object") return;
        var kind = data.type || data.event || data.command || data.action || "";
        if (!kind) return;
        if (
          messageProtocol &&
          data.protocol === messageProtocol &&
          data.type === "event"
        ) {
          kind = data.event || kind;
        }
        if (
          kind === msgPrefix + "ready" ||
          kind === msgPrefix + "play" ||
          kind === msgPrefix + "loadedmetadata" ||
          kind === msgPrefix + "timeupdate" ||
          kind === "player_ready" ||
          kind === "tf_ready" ||
          kind === "tf_play" ||
          kind === "time" ||
          kind === "complete" ||
          kind === "play" ||
          kind === "playerStatus" ||
          kind === "video_control"
        ) {
          hideVeil();
          if (
            kind === msgPrefix + "ready" ||
            kind === "player_ready" ||
            kind === "tf_ready"
          ) {
            kickEmbedPlay();
          }
          if (data.payload && data.payload.state === "playing") hideVeil();
        }
      }
      // Stream plugin postMessage (profile protocol or generic video_control).
      window.addEventListener("message", function (ev) {
        if (!ev || !ev.origin) return;
        if (originNeedle && ev.origin.indexOf(originNeedle) === -1) return;
        var data = ev.data || {};
        if (typeof data === "string") {
          try { data = JSON.parse(data); } catch (e) { return; }
        }
        onHostEvent(data);
      });
      function connectEmbedChannel() {
        if (!useMessageChannel || !connectCommand) return;
        var frame = document.getElementById("frame");
        if (!frame || !frame.contentWindow) return;
        try {
          if (embedPort) embedPort.close();
        } catch (e) {}
        var ch = new MessageChannel();
        embedPort = ch.port1;
        embedPort.onmessage = function (e) { onHostEvent(e.data); };
        try { embedPort.start(); } catch (e) {}
        try {
          frame.contentWindow.postMessage(
            connectCommand,
            messageTargetOrigin || "*",
            [ch.port2]
          );
        } catch (e) {
          try {
            frame.contentWindow.postMessage(connectCommand, "*", [ch.port2]);
          } catch (err) {}
        }
        window.setTimeout(function () {
          try { kickEmbedPlay(); } catch (e) {}
        }, 400);
      }
      var frameEl = document.getElementById("frame");
      if (frameEl) {
        frameEl.addEventListener("load", function () {
          if (useMessageChannel) {
            window.setTimeout(connectEmbedChannel, 200);
            window.setTimeout(connectEmbedChannel, 1200);
            window.setTimeout(function () {
              if (!ready) hideVeil();
            }, 3500);
          } else {
            window.setTimeout(kickEmbedPlay, 400);
            window.setTimeout(kickEmbedPlay, 1400);
            window.setTimeout(kickEmbedPlay, 2800);
            window.setTimeout(function () {
              if (!ready) hideVeil();
            }, 3500);
          }
        });
      }
      fallback.classList.add("is-on");
      if (autoHlsMs > 0) {
        window.setTimeout(function () {
          goHls("No playback from embed");
        }, autoHlsMs);
      }
      var goBack = ${JSON.stringify(backHref)};
      try {
        var backParam = new URLSearchParams(location.search).get("back");
        if (backParam) goBack = backParam;
      } catch (err) {}
      var backEl = document.getElementById("back");
      if (backEl && goBack) backEl.setAttribute("href", goBack);
      window.addEventListener("keydown", function (e) {
        if (e.key === "Backspace" || e.keyCode === 461 || e.keyCode === 8) {
          e.preventDefault();
          window.location.href = goBack;
        }
      }, true);
    })();
  </script>
</body>
</html>`;
}

/**
 * First enabled installed plugin whose capabilities include intro-skip.
 * Caps come from stored manifest or catalog plugin.json (not a fixed plugin id).
 */
function introSkipPluginEntry() {
  const store = readPluginsStore();
  for (const p of store.installed || []) {
    if (!p || !p.enabled || !p.id) continue;
    let caps = Array.isArray(p.manifest?.capabilities)
      ? p.manifest.capabilities
      : null;
    if (!caps) {
      try {
        const json = JSON.parse(
          readFileSync(join(pluginsDir, String(p.id), "plugin.json"), "utf8")
        );
        caps = Array.isArray(json?.capabilities) ? json.capabilities : [];
      } catch {
        caps = [];
      }
    }
    if (caps.includes("intro-skip")) return { entry: p, caps };
  }
  return null;
}

function introSkipEnabled() {
  return Boolean(introSkipPluginEntry());
}

/**
 * Upstream intro-skip API base from plugin manifest / tv profile.
 * Empty string → handler returns empty segments (no hardcoded host).
 */
function introSkipApiBase() {
  const hit = introSkipPluginEntry();
  if (!hit) return "";
  const { entry } = hit;
  const fromManifest =
    entry.manifest?.introSkipApiBase ||
    entry.manifest?.tv?.introSkipApiBase ||
    entry.manifest?.implementation?.introSkipApiBase;
  if (fromManifest) return String(fromManifest).replace(/\/$/, "");
  try {
    const json = JSON.parse(
      readFileSync(join(pluginsDir, String(entry.id), "plugin.json"), "utf8")
    );
    const base =
      json.introSkipApiBase ||
      json.tv?.introSkipApiBase ||
      json.implementation?.introSkipApiBase;
    if (base) return String(base).replace(/\/$/, "");
  } catch {
    /* ignore */
  }
  const profile = getStreamResolveProfile(entry.id);
  if (profile?.introSkipApiBase) {
    return String(profile.introSkipApiBase).replace(/\/$/, "");
  }
  return "";
}

/**
 * Back target for /tv/watch.
 * Light IPK → /tv/home. Default (packaged) IPK passes ?back=file://…/solo/index.html
 * so Back returns to the full Solo UI instead of the Mac light home.
 */
function resolveWatchBackHref(reqUrl, fallback = "/tv/home") {
  const raw = String(reqUrl?.searchParams?.get("back") || "").trim();
  if (!raw) return fallback;
  try {
    // Absolute file:// (packaged Solo) or http(s) Mac/local paths only.
    if (/^file:\/\//i.test(raw)) return raw;
    if (/^https?:\/\//i.test(raw)) return raw;
    if (raw.startsWith("/") && !raw.startsWith("//")) return raw;
  } catch {
    /* ignore */
  }
  return fallback;
}

function playerHtml({
  title,
  resolvePath,
  backHref,
  audio = "original",
  subs = "auto",
  resumeAt = 0,
  continueMeta = null,
  introMeta = null,
  contentKind = null,
  preferredServer = null,
}) {
  const profile = activeStreamProfile(contentKind);
  const serverChoicesJson = JSON.stringify(profile?.servers?.length ? profile.servers : [null]);
  const serverStorageKeyJson = JSON.stringify(
    profile?.serverStorageKey ||
      (profile?.id ? `oxidesync_stream_server_${profile.id}` : "oxidesync_stream_server")
  );
  const preferred = preferredServer
    ? String(preferredServer).trim().toLowerCase() || null
    : null;
  const preferredLabel = formatTvServerLabel(preferred);
  const providerLabel = profile?.label || "stream";
  const mediaTitle = String(title || "").trim();
  const initialStatusTitle =
    preferred === "sub" || preferred === "dub"
      ? `Looking at ${preferredLabel}…`
      : preferred
        ? `Looking at ${preferredLabel}…`
        : "Looking for a server…";
  const initialStatusDetail =
    contentKind === "anime"
      ? `${providerLabel} · resolving anime on Mac`
      : `${providerLabel} · same steps as desktop`;
  const resolveStatusTitleJson = JSON.stringify(initialStatusTitle);
  const resolveStatusDetailJson = JSON.stringify(initialStatusDetail);
  const mediaTitleJson = JSON.stringify(mediaTitle);
  const preferredServerJson = JSON.stringify(preferred);
  const introMetaJson = JSON.stringify(introMeta);
  const introSkipOn = introSkipEnabled() && introMeta && introMeta.id;
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
  <title>${title}</title>
  <style>
    * { box-sizing: border-box; }
    html, body {
      margin: 0; padding: 0; width: 100%; height: 100%;
      background: #000; color: #fff;
      font-family: system-ui, -apple-system, sans-serif;
      overflow: hidden;
      cursor: none;
    }
    #stage {
      position: fixed; inset: 0; width: 100vw; height: 100vh;
      background: #000;
    }
    video#v {
      display: block;
      position: absolute; inset: 0;
      width: 100vw; height: 100vh;
      object-fit: contain;
      object-position: center center;
      background: #000;
      -webkit-transform: translateZ(0);
      transform: translateZ(0);
      z-index: 1;
    }
    video#v::-webkit-media-controls,
    video#v::-webkit-media-controls-enclosure,
    video#v::-webkit-media-controls-panel { display: none !important; }

    #status {
      position: fixed;
      top: 0; right: 0; bottom: 0; left: 0;
      width: 100vw; height: 100vh;
      z-index: 30;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      text-align: center;
      margin: 0;
      padding: 0;
      background:
        radial-gradient(ellipse 70% 50% at 50% 42%, rgba(62,166,255,.12), transparent 70%),
        #000;
    }
    #status[hidden] { display: none !important; }
    #status .card {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      text-align: center;
      max-width: 78vw;
      margin: 0 auto;
      padding: 3vh 4vw;
    }
    #status .eyebrow {
      margin: 0 0 1.8vh;
      max-width: 70vw;
      font-size: 2vh;
      font-weight: 500;
      letter-spacing: .04em;
      text-transform: uppercase;
      opacity: .55;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    #status .eyebrow:empty { display: none; }
    #status .title {
      margin: 0;
      font-size: 4.4vh;
      font-weight: 650;
      line-height: 1.2;
      text-align: center;
      transition: opacity 160ms ease;
    }
    #status .muted {
      margin: 1.6vh 0 0;
      font-size: 2.2vh;
      opacity: .72;
      text-align: center;
      line-height: 1.35;
      max-width: 64vw;
      transition: opacity 160ms ease;
    }
    #status .spin {
      width: 5.4vh; height: 5.4vh;
      margin: 0 auto 2.8vh;
      border: .5vh solid rgba(255,255,255,.18);
      border-top-color: #3ea6ff;
      border-radius: 50%;
      animation: spin .85s linear infinite;
    }
    #status .dots {
      margin-top: 2.4vh;
      display: flex;
      gap: .8vh;
      align-items: center;
      justify-content: center;
    }
    #status .dots span {
      width: .9vh; height: .9vh;
      border-radius: 50%;
      background: rgba(255,255,255,.35);
      animation: statusPulse 1.2s ease-in-out infinite;
    }
    #status .dots span:nth-child(2) { animation-delay: .2s; }
    #status .dots span:nth-child(3) { animation-delay: .4s; }
    @keyframes spin { to { transform: rotate(360deg); } }
    @keyframes statusPulse {
      0%, 80%, 100% { opacity: .28; transform: scale(.85); }
      40% { opacity: 1; transform: scale(1); }
    }

    #hud {
      position: fixed; left: 0; right: 0; bottom: 0; z-index: 20;
      padding: 0 2.2vw 2.8vh;
      background: linear-gradient(transparent, rgba(0,0,0,.88) 35%, rgba(0,0,0,.95));
      opacity: 0; pointer-events: none;
      transition: opacity 160ms ease;
    }
    #hud.is-on { opacity: 1; pointer-events: auto; }

    #seekWrap {
      position: relative;
      height: 2.2vh;
      display: flex; align-items: center;
      margin-bottom: 1.6vh;
    }
    #seek {
      -webkit-appearance: none; appearance: none;
      width: 100%; height: .45vh;
      border-radius: 999px;
      background: rgba(255,255,255,.28);
      outline: none; cursor: pointer;
    }
    #seek::-webkit-slider-thumb {
      -webkit-appearance: none; appearance: none;
      width: 1.6vh; height: 1.6vh; border-radius: 50%;
      background: #3ea6ff; border: 0;
      box-shadow: 0 0 0 .35vh rgba(62,166,255,.25);
    }
    #seek.is-tv-focused {
      outline: none;
      box-shadow: 0 0 0 .35vh #000, 0 0 0 .7vh #fff;
      border-radius: 999px;
    }

    #bar {
      display: flex;
      align-items: center;
      gap: 1.2vw;
      min-height: 6.5vh;
    }
    #left, #right {
      display: flex;
      align-items: center;
      gap: 1.1vw;
    }
    #left { flex: 1; }
    #right { margin-left: auto; }

    .ctrl {
      width: 5.2vh; height: 5.2vh;
      display: inline-flex; align-items: center; justify-content: center;
      border: 0; border-radius: 50%;
      background: transparent; color: #fff;
      padding: 0; cursor: pointer;
      text-decoration: none;
      outline: none;
      -webkit-tap-highlight-color: transparent;
    }
    .ctrl svg { width: 3.1vh; height: 3.1vh; display: block; pointer-events: none; }
    .ctrl.is-tv-focused, .ctrl:focus {
      background: rgba(255,255,255,.14);
      box-shadow: 0 0 0 .35vh #000, 0 0 0 .7vh #fff;
    }

    #timePill {
      display: inline-flex; align-items: center;
      margin-left: .6vw;
      padding: .7vh 1.4vw;
      border-radius: 999px;
      background: rgba(40,40,40,.92);
      font-size: 2vh;
      font-variant-numeric: tabular-nums;
      letter-spacing: .02em;
      white-space: nowrap;
      color: rgba(255,255,255,.92);
      pointer-events: none;
    }

    #brand {
      position: fixed; top: 2.2vh; left: 2.2vw; z-index: 21;
      width: 5.2vh; height: 5.2vh;
      padding: 0;
      display: inline-flex; align-items: center; justify-content: center;
      border-radius: 50%;
      background: rgba(0,0,0,.55);
      border: 1px solid rgba(255,255,255,.18);
      color: #fff; text-decoration: none;
      opacity: 0; pointer-events: none;
      transition: opacity 160ms ease;
      -webkit-tap-highlight-color: transparent;
    }
    #brand svg { width: 2.8vh; height: 2.8vh; display: block; pointer-events: none; }
    #hud.is-on ~ #brand, #brand.is-on { opacity: 1; pointer-events: auto; }
    #brand.is-tv-focused, #brand:focus {
      outline: none;
      background: rgba(255,255,255,.14);
      box-shadow: 0 0 0 .35vh #000, 0 0 0 .7vh #fff;
    }

    /* Same role as desktop SoloWatchExtras server pill — in the transport bar. */
    #serverBtn {
      height: 5.2vh;
      min-width: 7vw;
      max-width: 14vw;
      padding: 0 1.4vw;
      border-radius: 999px;
      border: 1px solid rgba(255,255,255,.18);
      background: rgba(255,255,255,.08);
      color: rgba(255,255,255,.92);
      font-size: 1.9vh;
      font-weight: 700;
      letter-spacing: .02em;
      text-align: center;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      cursor: pointer;
    }
    #serverBtn.is-tv-focused, #serverBtn:focus {
      outline: none;
      background: rgba(255,255,255,.16);
      box-shadow: 0 0 0 .35vh #000, 0 0 0 .7vh #fff;
    }

    #skipBtn {
      position: fixed; right: 2.2vw; bottom: 14vh; z-index: 28;
      min-height: 5.2vh;
      padding: 0 1.8vw;
      border-radius: 999px;
      border: 1px solid rgba(255,255,255,.28);
      background: rgba(0,0,0,.72);
      color: #fff;
      font-size: 2.1vh;
      font-weight: 700;
      letter-spacing: .02em;
      cursor: pointer;
      display: none;
    }
    #skipBtn.is-on { display: inline-flex; align-items: center; }
    #skipBtn.is-tv-focused, #skipBtn:focus {
      outline: none;
      background: rgba(255,255,255,.16);
      box-shadow: 0 0 0 .35vh #000, 0 0 0 .7vh #fff;
    }

    #menu {
      position: fixed; right: 2.2vw; bottom: 12vh; z-index: 40;
      min-width: 28vw; max-width: 42vw; max-height: 55vh;
      overflow: auto;
      padding: 1.4vh 0;
      border-radius: 1.4vh;
      background: rgba(18, 18, 22, .96);
      border: 1px solid rgba(255,255,255,.18);
      box-shadow: 0 1.2vh 3vh rgba(0,0,0,.55);
      display: none;
    }
    #menu.is-on { display: block; }
    #menu h3 {
      margin: 0 1.4vw .8vh;
      font-size: 1.8vh;
      font-weight: 700;
      letter-spacing: .04em;
      text-transform: uppercase;
      opacity: .7;
    }
    .menu-item {
      display: block; width: 100%;
      text-align: left;
      border: 0; background: transparent; color: #fff;
      padding: 1.3vh 1.6vw;
      font-size: 2.2vh;
      cursor: pointer;
    }
    .menu-item.is-active { color: #3ea6ff; font-weight: 700; }
    .menu-item.is-tv-focused, .menu-item:focus {
      background: rgba(255,255,255,.12);
      outline: none;
      box-shadow: inset 0 0 0 .25vh #fff;
    }
    #toast {
      position: fixed; left: 50%; bottom: 14vh; z-index: 45;
      transform: translateX(-50%);
      padding: 1vh 1.8vw;
      border-radius: 999px;
      background: rgba(0,0,0,.78);
      border: 1px solid rgba(255,255,255,.2);
      font-size: 2vh;
      opacity: 0; pointer-events: none;
      transition: opacity 160ms ease;
    }
    #toast.is-on { opacity: 1; }

    /* Match desktop .oxide-pause-overlay 1:1 (bottom panel + dark scrim). */
    #pauseOverlay {
      position: fixed;
      inset: 0;
      z-index: 10;
      display: flex;
      align-items: flex-end;
      pointer-events: none;
      overflow: hidden;
      opacity: 0;
      transition: opacity 0.14s ease-out;
    }
    #pauseOverlay.is-visible {
      opacity: 1;
      transition: opacity 0.22s cubic-bezier(0.22, 1, 0.36, 1);
    }
    #pauseOverlay[hidden] { display: none !important; }
    #pauseArt {
      position: absolute;
      inset: -8%;
      background-position: center;
      background-size: cover;
      background-repeat: no-repeat;
      filter: blur(32px) saturate(1.05);
      transform: scale(1.14);
      opacity: 0;
      transition:
        opacity 0.14s ease-out,
        transform 0.14s ease-out;
    }
    #pauseOverlay.is-visible #pauseArt {
      /* Keep art faint — scrim must hide the frame behind. */
      opacity: 0.28;
      transform: scale(1.08);
      transition:
        opacity 0.28s cubic-bezier(0.22, 1, 0.36, 1),
        transform 0.36s cubic-bezier(0.22, 1, 0.36, 1);
    }
    #pauseScrim {
      position: absolute;
      inset: 0;
      /* Dark enough that paused video / backdrop is not readable. */
      background:
        linear-gradient(
          180deg,
          rgba(0, 0, 0, 0.72) 0%,
          rgba(0, 0, 0, 0.82) 38%,
          rgba(0, 0, 0, 0.94) 72%,
          rgba(0, 0, 0, 0.98) 100%
        ),
        rgba(6, 8, 14, 0.72);
      opacity: 0;
      transition: opacity 0.14s ease-out;
    }
    #pauseOverlay.is-visible #pauseScrim {
      opacity: 1;
      transition: opacity 0.24s cubic-bezier(0.22, 1, 0.36, 1);
    }
    #pausePanel {
      position: relative;
      z-index: 1;
      display: flex;
      align-items: flex-end;
      gap: 1.6rem;
      width: min(100%, 58rem);
      /* Bottom clearance above transport HUD — same idea as desktop 7.75rem */
      padding: 1.6rem 2rem 7.75rem;
      margin: 0 0 0 1.25rem;
      color: #fff;
      opacity: 0;
      transform: translateY(0.85rem);
      transition:
        opacity 0.12s ease-out,
        transform 0.12s ease-out;
    }
    #pauseOverlay.is-visible #pausePanel {
      opacity: 1;
      transform: translateY(0);
      transition:
        opacity 0.26s cubic-bezier(0.22, 1, 0.36, 1) 0.03s,
        transform 0.32s cubic-bezier(0.22, 1, 0.36, 1) 0.03s;
    }
    #pausePoster {
      flex: 0 0 auto;
      width: 10.5rem;
      aspect-ratio: 2 / 3;
      overflow: hidden;
      border: 1px solid rgba(255, 255, 255, 0.22);
      background: rgba(255, 255, 255, 0.08);
      box-shadow:
        0 16px 44px rgba(0, 0, 0, 0.55),
        0 0 28px rgba(0, 0, 0, 0.25);
      opacity: 0;
      transform: translateY(0.55rem) scale(0.96);
      transition:
        opacity 0.12s ease-out,
        transform 0.12s ease-out;
    }
    #pauseOverlay.is-visible #pausePoster {
      opacity: 1;
      transform: translateY(0) scale(1);
      transition:
        opacity 0.28s cubic-bezier(0.22, 1, 0.36, 1) 0.05s,
        transform 0.34s cubic-bezier(0.22, 1, 0.36, 1) 0.05s;
    }
    #pausePoster[hidden] { display: none !important; }
    #pausePoster img {
      display: block;
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
    #pauseCopy {
      min-width: 0;
      flex: 1;
      padding-bottom: 0.15rem;
    }
    #pauseKicker {
      margin: 0 0 0.55rem;
      font-size: 0.9rem;
      font-weight: 700;
      letter-spacing: 0.16em;
      text-transform: uppercase;
      color: rgba(255, 255, 255, 0.72);
    }
    #pauseTitle {
      margin: 0;
      font-size: clamp(1.7rem, 2.4vw, 2.45rem);
      font-weight: 700;
      letter-spacing: 0.04em;
      line-height: 1.15;
      text-shadow: 0 2px 18px rgba(0, 0, 0, 0.65);
    }
    #pauseSub {
      margin: 0.75rem 0 0;
      font-size: 1.2rem;
      font-weight: 600;
      color: rgba(255, 255, 255, 0.82);
    }
    #pauseSub:empty { display: none; }
    #pauseDesc {
      margin: 1.05rem 0 0;
      max-width: 46rem;
      font-size: 1.1rem;
      line-height: 1.55;
      font-weight: 500;
      color: rgba(255, 255, 255, 0.72);
      display: -webkit-box;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 5;
      overflow: hidden;
    }
    #pauseDesc:empty { display: none; }
  </style>
  <script src="/tv-assets/hls.min.js"></script>
</head>
<body>
  <div id="status" role="status" aria-live="polite">
    <div class="card">
      <div class="spin" aria-hidden="true"></div>
      <div class="eyebrow" id="statusEyebrow"></div>
      <div class="title" id="statusTitle">Looking for a server…</div>
      <div class="muted" id="statusMuted">Connecting to streaming servers</div>
      <div class="dots" aria-hidden="true"><span></span><span></span><span></span></div>
    </div>
  </div>
  <div id="stage">
    <video id="v" playsinline webkit-playsinline autoplay preload="auto"></video>
  </div>
  <div id="pauseOverlay" hidden aria-live="polite" aria-hidden="true">
    <div id="pauseArt" aria-hidden="true"></div>
    <div id="pauseScrim" aria-hidden="true"></div>
    <div id="pausePanel">
      <div id="pausePoster" hidden><img id="pausePosterImg" alt="" /></div>
      <div id="pauseCopy">
        <p id="pauseKicker">Paused</p>
        <h2 id="pauseTitle"></h2>
        <p id="pauseSub"></p>
        <p id="pauseDesc"></p>
      </div>
    </div>
  </div>
  <div id="hud" data-tv-zone="transport">
    <div id="seekWrap">
      <input id="seek" class="ctrl-seek" type="range" min="0" max="1000" value="0" step="1" data-tv-card="1" tabindex="0" aria-label="Seek" />
    </div>
    <div id="bar">
      <div id="left">
        <button type="button" class="ctrl" id="play" data-tv-card="1" tabindex="0" aria-label="Play or pause"></button>
        <button type="button" class="ctrl" id="skipBack" data-tv-card="1" tabindex="0" aria-label="Back 10 seconds"></button>
        <button type="button" class="ctrl" id="skipFwd" data-tv-card="1" tabindex="0" aria-label="Forward 10 seconds"></button>
        <button type="button" class="ctrl" id="mute" data-tv-card="1" tabindex="0" aria-label="Mute"></button>
        <span id="timePill"><span id="cur">0:00:00</span> / <span id="dur">0:00:00</span></span>
      </div>
      <div id="right">
        <button type="button" class="ctrl" id="cc" data-tv-card="1" tabindex="0" aria-label="Subtitles" title="Subtitles"></button>
        <button type="button" class="ctrl" id="settings" data-tv-card="1" tabindex="0" aria-label="Settings" title="Settings"></button>
        <button type="button" class="ctrl" id="fs" data-tv-card="1" tabindex="0" aria-label="Fullscreen" title="Fullscreen"></button>
        <button type="button" id="serverBtn" data-tv-card="1" tabindex="0" aria-label="Change server" title="Change server">Auto</button>
      </div>
    </div>
  </div>
  <button type="button" id="skipBtn" data-tv-card="1" tabindex="0" aria-label="Skip segment">Skip Intro</button>
  <a id="brand" href="${backHref}" data-tv-card="1" tabindex="0" aria-label="Home" title="Home"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg></a>
  <div id="menu" role="menu" aria-hidden="true"></div>
  <div id="toast" aria-live="polite"></div>
  <script>
    (function () {
      var backHref = ${JSON.stringify(backHref)};
      try {
        var backParam = new URLSearchParams(location.search).get("back");
        if (backParam) backHref = backParam;
      } catch (e) {}
      var video = document.getElementById("v");
      var status = document.getElementById("status");
      var titleEl = document.getElementById("statusTitle");
      var mutedEl = document.getElementById("statusMuted");
      var eyebrowEl = document.getElementById("statusEyebrow");
      var hud = document.getElementById("hud");
      var brand = document.getElementById("brand");
      if (brand && backHref) brand.setAttribute("href", backHref);
      var serverBtn = document.getElementById("serverBtn");
      var skipBtn = document.getElementById("skipBtn");
      var playBtn = document.getElementById("play");
      var introMeta = ${introMetaJson};
      var introSkipOn = ${introSkipOn ? "true" : "false"};
      var skipSegments = null;
      var skipAction = null;
      var skipFetched = false;
      var muteBtn = document.getElementById("mute");
      var seek = document.getElementById("seek");
      var curEl = document.getElementById("cur");
      var durEl = document.getElementById("dur");
      var menuEl = document.getElementById("menu");
      var toastEl = document.getElementById("toast");
      var resolvePath = ${JSON.stringify(resolvePath)};
      var mediaTitle = ${mediaTitleJson};
      var preferredServerBoot = ${preferredServerJson};
      var prefAudio = ${JSON.stringify(audio)};
      var prefSubs = ${JSON.stringify(subs)};
      var resumeAt = ${JSON.stringify(Number(resumeAt) || 0)};
      var continueMeta = ${JSON.stringify(continueMeta)};
      var remoteAfter = 0;
      var serverSwitching = false;
      var resolveProgressTimer = null;
      var resumeApplied = false;
      var lastProgressPost = 0;
      var hls = null;
      var hudTimer = null;
      var toastTimer = null;
      var pauseArtTimer = null;
      var seeking = false;
      var focusables = [];
      var menuMode = null;
      var menuItems = [];
      var menuIndex = 0;
      var pauseOverlay = document.getElementById("pauseOverlay");
      var pauseArtEl = document.getElementById("pauseArt");
      var pausePosterEl = document.getElementById("pausePoster");
      var pausePosterImg = document.getElementById("pausePosterImg");
      var pauseTitleEl = document.getElementById("pauseTitle");
      var pauseSubEl = document.getElementById("pauseSub");
      var pauseDescEl = document.getElementById("pauseDesc");
      var pauseMeta = {
        title: (continueMeta && continueMeta.title) || mediaTitle || "",
        subtitle: "",
        description: (continueMeta && continueMeta.overview) || "",
        posterUrl: (continueMeta && continueMeta.poster_url) || "",
        backdropUrl: (continueMeta && continueMeta.backdrop_url) || "",
        episodeName: "",
      };

      var ICON_PAUSE = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 5h4v14H6V5zm8 0h4v14h-4V5z"/></svg>';
      var ICON_PLAY = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7L8 5z"/></svg>';
      var ICON_BACK10 = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M12 5V2L7 6l5 4V7a6 6 0 1 1-6 6" stroke-linecap="round" stroke-linejoin="round"/><text x="12" y="15.2" text-anchor="middle" fill="currentColor" stroke="none" font-size="7.5" font-weight="700" font-family="system-ui,sans-serif">10</text></svg>';
      var ICON_FWD10 = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M12 5V2l5 4-5 4V7a6 6 0 1 0 6 6" stroke-linecap="round" stroke-linejoin="round"/><text x="12" y="15.2" text-anchor="middle" fill="currentColor" stroke="none" font-size="7.5" font-weight="700" font-family="system-ui,sans-serif">10</text></svg>';
      var ICON_VOL = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M4 9v6h3l5 4V5L7 9H4zm11.5 3a3.5 3.5 0 0 0-1.8-3.1v6.2a3.5 3.5 0 0 0 1.8-3.1zM14 4.2v2.1a6 6 0 0 1 0 11.4v2.1a8 8 0 0 0 0-15.6z"/></svg>';
      var ICON_MUTE = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M4 9v6h3l5 4V5L7 9H4zm12.5 1.5 1.8-1.8 1.4 1.4-1.8 1.8 1.8 1.8-1.4 1.4-1.8-1.8-1.8 1.8-1.4-1.4 1.8-1.8-1.8-1.8 1.4-1.4 1.8 1.8z"/></svg>';
      var ICON_CC = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3 5h18a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zm3.5 5.2h2.2c1.6 0 2.6.8 2.6 2.3s-1 2.3-2.6 2.3H6.5v-4.6zm1.7 1.3v2h.5c.7 0 1.1-.3 1.1-1s-.4-1-1.1-1h-.5zm5.3-1.3h2.2c1.6 0 2.6.8 2.6 2.3s-1 2.3-2.6 2.3h-2.2v-4.6zm1.7 1.3v2h.5c.7 0 1.1-.3 1.1-1s-.4-1-1.1-1h-.5z"/></svg>';
      var ICON_GEAR = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M19.4 13a7.8 7.8 0 0 0 .1-1 7.8 7.8 0 0 0-.1-1l2-1.6-2-3.4-2.4 1a7.4 7.4 0 0 0-1.7-1L15 2h-4l-.3 2.9a7.4 7.4 0 0 0-1.7 1l-2.4-1-2 3.4 2 1.6a7.8 7.8 0 0 0-.1 1 7.8 7.8 0 0 0 .1 1l-2 1.6 2 3.4 2.4-1a7.4 7.4 0 0 0 1.7 1L11 22h4l.3-2.9a7.4 7.4 0 0 0 1.7-1l2.4 1 2-3.4-2-1.6zM12 15.5A3.5 3.5 0 1 1 12 8a3.5 3.5 0 0 1 0 7.5z"/></svg>';
      var ICON_FS = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 14H5v5h5v-2H7v-3zm0-4h2V7h3V5H5v5h2zm10 7h-3v2h5v-5h-2v3zm0-12h-3v2h3v3h2V5h-2z"/></svg>';

      document.getElementById("skipBack").innerHTML = ICON_BACK10;
      document.getElementById("skipFwd").innerHTML = ICON_FWD10;
      document.getElementById("cc").innerHTML = ICON_CC;
      document.getElementById("settings").innerHTML = ICON_GEAR;
      document.getElementById("fs").innerHTML = ICON_FS;

      function fmt(t) {
        if (!isFinite(t) || t < 0) t = 0;
        var h = Math.floor(t / 3600);
        var m = Math.floor((t % 3600) / 60);
        var s = Math.floor(t % 60);
        function p(n) { return (n < 10 ? "0" : "") + n; }
        return h + ":" + p(m) + ":" + p(s);
      }
      function setStatus(title, muted) {
        status.hidden = false;
        if (eyebrowEl) {
          eyebrowEl.textContent = mediaTitle || "";
        }
        titleEl.textContent = title;
        mutedEl.textContent = muted || "";
      }
      function hideStatus() {
        status.hidden = true;
        if (resolveProgressTimer) {
          clearInterval(resolveProgressTimer);
          resolveProgressTimer = null;
        }
      }
      function proxiedImg(path, w) {
        if (!path) return "";
        if (String(path).indexOf("data:") === 0) return path;
        var size = w || 780;
        var abs = String(path);
        if (abs.indexOf("http") === 0) {
          abs = abs.replace(
            /image\\.tmdb\\.org\\/t\\/p\\/(?:original|w\\d+)\\//i,
            "image.tmdb.org/t/p/w" + size + "/"
          );
        } else if (abs.indexOf("/") === 0) {
          abs = "https://image.tmdb.org/t/p/w" + size + abs;
        } else {
          return path;
        }
        return "/tv/img?u=" + encodeURIComponent(abs);
      }
      function buildPauseSubtitle() {
        if (!continueMeta) return "";
        var m = continueMeta.media_type || continueMeta.media || "movie";
        if (m === "tv") {
          var s = Math.max(1, Number(continueMeta.season) || 1);
          var e = Math.max(1, Number(continueMeta.episode) || 1);
          var ep = (pauseMeta.episodeName || "").trim();
          return ep ? ("S" + s + "E" + e + " · " + ep) : ("S" + s + "E" + e);
        }
        if (continueMeta.year) return String(continueMeta.year);
        return "Movie";
      }
      function paintPauseOverlay() {
        if (!pauseOverlay) return;
        pauseMeta.title =
          (continueMeta && continueMeta.title) || mediaTitle || pauseMeta.title || "Paused";
        pauseMeta.subtitle = buildPauseSubtitle();
        pauseMeta.description =
          (pauseMeta.description || "").trim() ||
          ((continueMeta && continueMeta.overview) || "").trim();
        pauseMeta.posterUrl =
          pauseMeta.posterUrl ||
          (continueMeta && continueMeta.poster_url) ||
          "";
        pauseMeta.backdropUrl =
          pauseMeta.backdropUrl ||
          (continueMeta && continueMeta.backdrop_url) ||
          pauseMeta.posterUrl ||
          "";
        if (pauseTitleEl) pauseTitleEl.textContent = pauseMeta.title;
        if (pauseSubEl) pauseSubEl.textContent = pauseMeta.subtitle || "";
        if (pauseDescEl) pauseDescEl.textContent = pauseMeta.description || "";
        var art = proxiedImg(pauseMeta.backdropUrl || pauseMeta.posterUrl, 1280);
        if (pauseArtEl) {
          pauseArtEl.style.backgroundImage = art ? ("url(" + art + ")") : "";
        }
        var poster = proxiedImg(pauseMeta.posterUrl, 342);
        if (pausePosterEl && pausePosterImg) {
          if (poster) {
            pausePosterImg.src = poster;
            pausePosterEl.hidden = false;
          } else {
            pausePosterEl.hidden = true;
          }
        }
      }
      function setPauseOverlayVisible(show) {
        if (!pauseOverlay) return;
        if (show) {
          paintPauseOverlay();
          pauseOverlay.hidden = false;
          pauseOverlay.setAttribute("aria-hidden", "false");
          requestAnimationFrame(function () {
            requestAnimationFrame(function () {
              pauseOverlay.classList.add("is-visible");
            });
          });
          return;
        }
        pauseOverlay.classList.remove("is-visible");
        pauseOverlay.setAttribute("aria-hidden", "true");
        window.setTimeout(function () {
          if (!pauseOverlay.classList.contains("is-visible")) {
            pauseOverlay.hidden = true;
          }
        }, 180);
      }
      function schedulePauseOverlay() {
        if (pauseArtTimer) clearTimeout(pauseArtTimer);
        pauseArtTimer = window.setTimeout(function () {
          pauseArtTimer = null;
          if (video.paused && status.hidden && !serverSwitching) {
            setPauseOverlayVisible(true);
          }
        }, 420);
      }
      function clearPauseOverlay() {
        if (pauseArtTimer) {
          clearTimeout(pauseArtTimer);
          pauseArtTimer = null;
        }
        setPauseOverlayVisible(false);
      }
      function enrichPauseMeta() {
        if (!continueMeta || !continueMeta.id) {
          paintPauseOverlay();
          return;
        }
        var id = Number(continueMeta.id);
        var m = continueMeta.media_type || continueMeta.media || "movie";
        if (m === "tv") {
          var s = Math.max(1, Number(continueMeta.season) || 1);
          var e = Math.max(1, Number(continueMeta.episode) || 1);
          tmdbJson("/tv/" + id + "/season/" + s)
            .then(function (seasonData) {
              var eps = seasonData && seasonData.episodes ? seasonData.episodes : [];
              var ep = null;
              for (var i = 0; i < eps.length; i++) {
                if (Number(eps[i].episode_number) === e) {
                  ep = eps[i];
                  break;
                }
              }
              if (ep) {
                pauseMeta.episodeName = (ep.name || "").trim();
                var epOverview = (ep.overview || "").trim();
                if (epOverview) pauseMeta.description = epOverview;
                if (ep.still_path) {
                  pauseMeta.backdropUrl =
                    "https://image.tmdb.org/t/p/w1280" + ep.still_path;
                }
              }
              return tmdbJson("/tv/" + id);
            })
            .then(function (show) {
              if (!show) return;
              if (!pauseMeta.posterUrl && show.poster_path) {
                pauseMeta.posterUrl =
                  "https://image.tmdb.org/t/p/w500" + show.poster_path;
              }
              if (!pauseMeta.backdropUrl && show.backdrop_path) {
                pauseMeta.backdropUrl =
                  "https://image.tmdb.org/t/p/w1280" + show.backdrop_path;
              }
              if (!(pauseMeta.description || "").trim() && show.overview) {
                pauseMeta.description = String(show.overview || "").trim();
              }
              if (!pauseMeta.title && (show.name || show.original_name)) {
                pauseMeta.title = show.name || show.original_name;
              }
              paintPauseOverlay();
            })
            .catch(function () {
              paintPauseOverlay();
            });
          return;
        }
        tmdbJson("/movie/" + id)
          .then(function (movie) {
            if (!movie) return;
            if (!pauseMeta.posterUrl && movie.poster_path) {
              pauseMeta.posterUrl =
                "https://image.tmdb.org/t/p/w500" + movie.poster_path;
            }
            if (!pauseMeta.backdropUrl && movie.backdrop_path) {
              pauseMeta.backdropUrl =
                "https://image.tmdb.org/t/p/w1280" + movie.backdrop_path;
            }
            if (!(pauseMeta.description || "").trim() && movie.overview) {
              pauseMeta.description = String(movie.overview || "").trim();
            }
            if (movie.release_date && !continueMeta.year) {
              continueMeta.year = Number(String(movie.release_date).slice(0, 4)) || null;
            }
            paintPauseOverlay();
          })
          .catch(function () {
            paintPauseOverlay();
          });
      }
      function friendlyError(msg) {
        var raw = String(msg || "").trim();
        if (!raw) return "Try again from Home";
        if (
          /<launching>|hide-scrollbars|blink-settings|user-data-dir|primaryHoverType|--headless|--mute-audio|Call log:/i.test(
            raw
          )
        ) {
          return "Mac stream browser failed. Restart TV proxy, then try again.";
        }
        if (/Executable doesn't exist|Failed to launch|browserType\\.launch/i.test(raw)) {
          return "Mac stream browser missing. Restart TV proxy from Oxidesync.";
        }
        var one = raw.split(/\\n/)[0].replace(/\\s+/g, " ").trim();
        return one.length > 140 ? one.slice(0, 137) + "…" : one;
      }
      function fail(msg) {
        if (resolveProgressTimer) {
          clearInterval(resolveProgressTimer);
          resolveProgressTimer = null;
        }
        setStatus("Could not play", friendlyError(msg) || "Try again from Home");
      }
      function startResolveProgressPoll(rid) {
        if (!rid) return;
        if (resolveProgressTimer) clearInterval(resolveProgressTimer);
        var poll = function () {
          fetch("/tv/resolve-progress?rid=" + encodeURIComponent(rid), {
            cache: "no-store",
          })
            .then(function (r) { return r.json(); })
            .then(function (data) {
              if (!data || !data.title || status.hidden) return;
              setStatus(data.title, data.detail || "");
            })
            .catch(function () {});
        };
        poll();
        resolveProgressTimer = setInterval(poll, 450);
      }
      function showHud(keepFocus) {
        hud.classList.add("is-on");
        brand.classList.add("is-on");
        if (hudTimer) clearTimeout(hudTimer);
        hudTimer = setTimeout(function () {
          if (!video.paused) {
            hud.classList.remove("is-on");
            brand.classList.remove("is-on");
          }
        }, 5000);
        if (!keepFocus) refreshFocusables();
      }
      function syncPlayBtn() {
        playBtn.innerHTML = video.paused ? ICON_PLAY : ICON_PAUSE;
        playBtn.setAttribute("aria-label", video.paused ? "Play" : "Pause");
      }
      function syncMuteBtn() {
        muteBtn.innerHTML = video.muted || video.volume === 0 ? ICON_MUTE : ICON_VOL;
      }
      function syncSeek() {
        if (seeking) return;
        var d = video.duration || 0;
        var c = video.currentTime || 0;
        seek.value = d > 0 ? String(Math.round((c / d) * 1000)) : "0";
        curEl.textContent = fmt(c);
        durEl.textContent = fmt(d);
        var pct = d > 0 ? (c / d) * 100 : 0;
        seek.style.background =
          "linear-gradient(to right, #3ea6ff 0%, #3ea6ff " + pct + "%, rgba(255,255,255,.28) " + pct + "%, rgba(255,255,255,.28) 100%)";
        updateSkipAction();
      }

      function normalizeSkipSegments(data) {
        function rows(kind, list) {
          if (!Array.isArray(list)) return [];
          var out = [];
          for (var i = 0; i < list.length; i++) {
            var row = list[i] || {};
            var startSec =
              row.start_ms == null || !isFinite(row.start_ms)
                ? 0
                : Math.max(0, row.start_ms / 1000);
            var endSec =
              row.end_ms == null || !isFinite(row.end_ms)
                ? null
                : Math.max(0, row.end_ms / 1000);
            if (endSec != null && endSec <= startSec) continue;
            out.push({ kind: kind, startSec: startSec, endSec: endSec });
          }
          return out;
        }
        return {
          intro: rows("intro", data && data.intro),
          recap: rows("recap", data && data.recap),
          credits: rows("credits", data && data.credits),
          preview: rows("preview", data && data.preview),
        };
      }

      function pickSkipAction(segs, t, dur) {
        if (!segs || !isFinite(t) || t < 0) return null;
        function inRange(s) {
          if (t + 0.35 < s.startSec) return false;
          if (s.endSec == null) return true;
          return t + 0.6 < s.endSec;
        }
        var i, s;
        for (i = 0; i < segs.intro.length; i++) {
          s = segs.intro[i];
          if (inRange(s) && s.endSec != null) {
            return { kind: "intro", label: "Skip Intro", seekTo: s.endSec };
          }
        }
        for (i = 0; i < segs.recap.length; i++) {
          s = segs.recap[i];
          if (inRange(s) && s.endSec != null) {
            return { kind: "recap", label: "Skip Recap", seekTo: s.endSec };
          }
        }
        for (i = 0; i < segs.credits.length; i++) {
          s = segs.credits[i];
          if (!inRange(s)) continue;
          var seekTo =
            s.endSec != null
              ? s.endSec
              : dur > 0
                ? Math.max(s.startSec, dur - 0.5)
                : s.startSec;
          return { kind: "credits", label: "Skip Credits", seekTo: seekTo };
        }
        return null;
      }

      function updateSkipAction() {
        if (!introSkipOn || !skipBtn) return;
        skipAction = pickSkipAction(
          skipSegments,
          video.currentTime || 0,
          video.duration || 0
        );
        if (!skipAction) {
          skipBtn.classList.remove("is-on");
          skipBtn.removeAttribute("data-tv-card");
          return;
        }
        skipBtn.textContent = skipAction.label;
        skipBtn.setAttribute("aria-label", skipAction.label);
        skipBtn.setAttribute("data-tv-card", "1");
        skipBtn.classList.add("is-on");
      }

      function fetchSkipSegments(force) {
        if (!introSkipOn || !introMeta) return;
        var dur = video.duration || 0;
        if (skipFetched && !force) return;
        if (!force && dur <= 30 && skipFetched) return;
        skipFetched = true;
        var qs = new URLSearchParams({
          media: String(introMeta.media || "movie"),
          id: String(introMeta.id || 0),
        });
        if (introMeta.media === "tv") {
          qs.set("s", String(introMeta.season || 1));
          qs.set("e", String(introMeta.episode || 1));
        }
        if (dur > 30) qs.set("duration_ms", String(Math.floor(dur * 1000)));
        fetch("/tv/intro-skip?" + qs.toString(), { cache: "no-store" })
          .then(function (r) { return r.json(); })
          .then(function (data) {
            if (!data || data.ok === false) {
              skipSegments = null;
              return;
            }
            skipSegments = normalizeSkipSegments(data);
            updateSkipAction();
            refreshFocusables();
          })
          .catch(function () {
            skipSegments = null;
          });
      }

      if (skipBtn) {
        skipBtn.addEventListener("click", function (e) {
          e.preventDefault();
          e.stopPropagation();
          if (!skipAction) return;
          video.currentTime = Math.max(0, skipAction.seekTo);
          syncSeek();
          showHud(true);
          toast(skipAction.label);
          if (skipAction.kind === "credits") {
            postContinueProgress(true);
            // Series cast: Skip Credits jumps straight to the next episode.
            if (isTvSeries()) {
              goToNextEpisode();
              return;
            }
          }
          updateSkipAction();
        });
      }

      function isTvSeries() {
        if (!continueMeta || !continueMeta.id) return false;
        var m = continueMeta.media_type || continueMeta.media || "movie";
        return m === "tv";
      }

      var nextEpisodeBusy = false;
      /** Stop progress posts after advancing — pagehide must not stamp the old clock on the next episode. */
      var suppressProgressPosts = false;
      function tmdbJson(path) {
        return fetch(
          "/tv/tmdb?path=" + encodeURIComponent(path),
          { cache: "no-store" }
        ).then(function (r) {
          return r.json().then(function (data) {
            if (!r.ok) throw new Error((data && data.message) || "tmdb_failed");
            return data;
          });
        });
      }

      function resolveNextEpisodeRef() {
        if (!isTvSeries()) return Promise.resolve(null);
        var id = Number(continueMeta.id);
        var s = Math.max(1, Number(continueMeta.season) || 1);
        var e = Math.max(1, Number(continueMeta.episode) || 1);
        return tmdbJson("/tv/" + id + "/season/" + s).then(function (seasonData) {
          var eps = (seasonData.episodes || [])
            .slice()
            .sort(function (a, b) {
              return (a.episode_number || 0) - (b.episode_number || 0);
            });
          var nextInSeason = eps.find(function (ep) {
            return (ep.episode_number || 0) > e;
          });
          if (nextInSeason) {
            return {
              season: s,
              episode: nextInSeason.episode_number,
              name: nextInSeason.name || ("Episode " + nextInSeason.episode_number),
            };
          }
          return tmdbJson("/tv/" + id).then(function (show) {
            var maxSeasons = Math.max(
              Number(show.number_of_seasons) || 0,
              s + 1
            );
            function trySeason(nextSeason) {
              if (nextSeason > maxSeasons) return null;
              return tmdbJson("/tv/" + id + "/season/" + nextSeason).then(
                function (data) {
                  var first = (data.episodes || [])
                    .slice()
                    .sort(function (a, b) {
                      return (a.episode_number || 0) - (b.episode_number || 0);
                    })[0];
                  if (first) {
                    return {
                      season: nextSeason,
                      episode: first.episode_number,
                      name: first.name || ("Episode " + first.episode_number),
                    };
                  }
                  return trySeason(nextSeason + 1);
                }
              ).catch(function () {
                return trySeason(nextSeason + 1);
              });
            }
            return trySeason(s + 1);
          });
        });
      }

      function goToNextEpisode(explicit) {
        if (nextEpisodeBusy) return;
        nextEpisodeBusy = true;
        var forced =
          explicit &&
          typeof explicit.season === "number" &&
          typeof explicit.episode === "number"
            ? {
                season: Math.max(1, explicit.season),
                episode: Math.max(1, explicit.episode),
              }
            : null;
        var resolve = forced
          ? Promise.resolve(forced)
          : resolveNextEpisodeRef();
        resolve
          .then(function (next) {
            if (!next) {
              toast("No more episodes");
              nextEpisodeBusy = false;
              return;
            }
            try {
              // Mark current episode finished before jumping.
              if (video.duration > 0) {
                video.currentTime = Math.max(0, video.duration - 0.25);
              }
            } catch (e) {}
            // Save under the *current* episode, then freeze posts so pagehide /
            // timeupdate cannot write this clock onto the next episode row.
            postContinueProgress(true);
            suppressProgressPosts = true;
            toast(
              "Next · S" + next.season + "E" + next.episode
            );
            var url = new URL(window.location.href);
            url.searchParams.set("s", String(next.season));
            url.searchParams.set("e", String(next.episode));
            url.searchParams.delete("t");
            url.searchParams.set("force", "1");
            url.searchParams.set("_r", String(Date.now()));
            // Keep continue list on the next episode immediately at 0:00.
            if (continueMeta) {
              continueMeta.season = next.season;
              continueMeta.episode = next.episode;
              var entry = {
                id: Number(continueMeta.id),
                media_type: "tv",
                title: continueMeta.title || titleEl.textContent || "Watching",
                overview: continueMeta.overview || "",
                poster_url: continueMeta.poster_url || null,
                backdrop_url: continueMeta.backdrop_url || null,
                rating: Number(continueMeta.rating) || 0,
                year: continueMeta.year != null ? Number(continueMeta.year) : null,
                season: next.season,
                episode: next.episode,
                progress: 0,
                currentTime: 0,
                duration: 0,
                playing: true,
                updatedAt: Date.now(),
              };
              fetch("/tv/continue", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ op: "upsert", entry: entry }),
                cache: "no-store",
                keepalive: true,
              }).catch(function () {});
            }
            window.setTimeout(function () {
              window.location.replace(url.toString());
            }, 180);
          })
          .catch(function () {
            toast("Could not load next episode");
            nextEpisodeBusy = false;
          });
      }

      function applyResumeOnce() {
        if (resumeApplied || !(resumeAt > 5)) return;
        var d = video.duration || 0;
        if (d > 0 && resumeAt >= d - 5) return;
        try {
          video.currentTime = resumeAt;
          resumeApplied = true;
          syncSeek();
        } catch (e) {}
      }

      function postContinueProgress(force) {
        if (suppressProgressPosts) return;
        if (!continueMeta || !continueMeta.id) return;
        var c = video.currentTime || 0;
        var d = video.duration || 0;
        if (c < 3 && !force) return;
        var now = Date.now();
        if (!force && now - lastProgressPost < 2500) return;
        lastProgressPost = now;
        var progress = d > 0 ? Math.min(1, Math.max(0, c / d)) : 0;
        var entry = {
          id: Number(continueMeta.id),
          media_type: continueMeta.media_type || continueMeta.media || "movie",
          title: continueMeta.title || titleEl.textContent || "Watching",
          overview: continueMeta.overview || "",
          poster_url: continueMeta.poster_url || null,
          backdrop_url: continueMeta.backdrop_url || null,
          rating: Number(continueMeta.rating) || 0,
          year: continueMeta.year != null ? Number(continueMeta.year) : null,
          season: continueMeta.season != null ? Number(continueMeta.season) : undefined,
          episode: continueMeta.episode != null ? Number(continueMeta.episode) : undefined,
          progress: progress,
          currentTime: c,
          duration: d,
          playing: !video.paused,
          updatedAt: now,
        };
        fetch("/tv/continue", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ op: "upsert", entry: entry }),
          cache: "no-store",
          keepalive: true,
        }).catch(function () {});
      }

      function applyRemoteCmd(cmd) {
        if (!cmd || !cmd.action) return;
        showHud(true);
        if (cmd.action === "play") {
          video.play().catch(function () {});
        } else if (cmd.action === "pause") {
          video.pause();
        } else if (cmd.action === "toggle") {
          if (video.paused) video.play().catch(function () {});
          else video.pause();
        } else if (cmd.action === "skip") {
          var delta = typeof cmd.delta === "number" ? cmd.delta : 10;
          video.currentTime = Math.max(0, (video.currentTime || 0) + delta);
          syncSeek();
        } else if (cmd.action === "seek" && typeof cmd.time === "number") {
          video.currentTime = Math.max(0, cmd.time);
          syncSeek();
        } else if (cmd.action === "reserver") {
          // Same path as the corner server button — audio switch prefers live track change.
          var remoteServer = cmd.server;
          if (remoteServer === "" || remoteServer === "auto" || remoteServer === "null") {
            remoteServer = null;
          } else if (remoteServer != null) {
            remoteServer = String(remoteServer).trim().toLowerCase();
          }
          if (
            (remoteServer == null && currentServerPref == null) ||
            remoteServer === currentServerPref
          ) {
            return;
          }
          if (serverSwitching) return;
          // Always treat Sub/Dub as language switch — prefer in-place HLS
          // audio tracks over a blind remount that can kill the stream.
          if (remoteServer === "sub" || remoteServer === "dub") {
            applyAudioSwitch(remoteServer);
            return;
          }
          serverSwitching = true;
          setStatus(
            "Looking at " + formatServerLabel(remoteServer) + "…",
            "Switching server · same as desktop"
          );
          switchStreamServer(remoteServer);
          return;
        } else if (cmd.action === "next") {
          var explicitNext =
            typeof cmd.season === "number" && typeof cmd.episode === "number"
              ? { season: cmd.season, episode: cmd.episode }
              : null;
          goToNextEpisode(explicitNext);
          return;
        }
        postContinueProgress(true);
      }

      var remoteBootstrapped = false;
      function pollRemote() {
        fetch("/tv/remote/poll?after=" + encodeURIComponent(String(remoteAfter)), {
          cache: "no-store",
        })
          .then(function (r) { return r.json(); })
          .then(function (data) {
            var latest = Number(data && data.latestSeq) || 0;
            // First poll: skip the backlog. Stale reserver cmds remounted the
            // player every ~0.5s (new Playwright tab each time on the Mac).
            if (!remoteBootstrapped) {
              remoteBootstrapped = true;
              if (latest > remoteAfter) remoteAfter = latest;
              return;
            }
            var cmds = (data && data.commands) || [];
            // Keep only the latest reserver in a batch so rapid desktop
            // server cycling does not reload the TV multiple times.
            var lastReserverIdx = -1;
            for (var r = 0; r < cmds.length; r++) {
              if (cmds[r] && cmds[r].action === "reserver") lastReserverIdx = r;
            }
            for (var i = 0; i < cmds.length; i++) {
              if (cmds[i].seq > remoteAfter) remoteAfter = cmds[i].seq;
              if (cmds[i].action === "reserver" && i !== lastReserverIdx) continue;
              applyRemoteCmd(cmds[i]);
            }
          })
          .catch(function () {})
          .then(function () {
            setTimeout(pollRemote, 500);
          });
      }
      pollRemote();

      function clearFocus() {
        document.querySelectorAll(".is-tv-focused").forEach(function (n) {
          n.classList.remove("is-tv-focused");
        });
      }
      function markFocus(el) {
        if (!el) return;
        clearFocus();
        el.classList.add("is-tv-focused");
        try { el.focus({ preventScroll: true }); } catch (e) { try { el.focus(); } catch (e2) {} }
      }
      function refreshFocusables() {
        focusables = Array.prototype.slice.call(
          document.querySelectorAll("[data-tv-card]")
        ).filter(function (el) {
          if (el === brand && !brand.classList.contains("is-on") && !hud.classList.contains("is-on")) return false;
          var style = window.getComputedStyle(el);
          return style.display !== "none" && style.visibility !== "hidden";
        });
      }
      function focusIndex(i) {
        refreshFocusables();
        if (!focusables.length) return;
        if (i < 0) i = focusables.length - 1;
        if (i >= focusables.length) i = 0;
        markFocus(focusables[i]);
        showHud(true);
      }
      function currentIndex() {
        refreshFocusables();
        var active = document.activeElement;
        var i = focusables.indexOf(active);
        if (i >= 0) return i;
        for (var n = 0; n < focusables.length; n++) {
          if (focusables[n].classList.contains("is-tv-focused")) return n;
        }
        return 0;
      }

      playBtn.addEventListener("click", function () {
        if (video.paused) video.play().catch(function () {});
        else video.pause();
        showHud();
      });
      document.getElementById("skipBack").addEventListener("click", function () {
        video.currentTime = Math.max(0, (video.currentTime || 0) - 10);
        syncSeek();
        showHud();
        postContinueProgress(true);
      });
      document.getElementById("skipFwd").addEventListener("click", function () {
        video.currentTime = Math.min(
          video.duration || 1e9,
          (video.currentTime || 0) + 10
        );
        syncSeek();
        showHud();
        postContinueProgress(true);
      });
      muteBtn.addEventListener("click", function () {
        video.muted = !video.muted;
        syncMuteBtn();
        showHud();
      });
      document.getElementById("fs").addEventListener("click", function () {
        var root = document.documentElement;
        if (!document.fullscreenElement && root.requestFullscreen) root.requestFullscreen().catch(function () {});
        else if (document.exitFullscreen) document.exitFullscreen();
        showHud();
      });

      function toast(msg) {
        toastEl.textContent = msg;
        toastEl.classList.add("is-on");
        if (toastTimer) clearTimeout(toastTimer);
        toastTimer = setTimeout(function () {
          toastEl.classList.remove("is-on");
        }, 2200);
      }

      function closeMenu() {
        menuMode = null;
        menuItems = [];
        menuEl.classList.remove("is-on");
        menuEl.setAttribute("aria-hidden", "true");
        menuEl.innerHTML = "";
        showHud(true);
        markFocus(playBtn);
      }

      function openMenu(mode, title, items) {
        menuMode = mode;
        menuItems = items || [];
        menuIndex = 0;
        for (var i = 0; i < menuItems.length; i++) {
          if (menuItems[i].active) { menuIndex = i; break; }
        }
        menuEl.innerHTML = "";
        var h = document.createElement("h3");
        h.textContent = title;
        menuEl.appendChild(h);
        menuItems.forEach(function (item, idx) {
          var btn = document.createElement("button");
          btn.type = "button";
          btn.className = "menu-item" + (item.active ? " is-active" : "");
          btn.setAttribute("data-tv-card", "1");
          btn.setAttribute("tabindex", "0");
          btn.textContent = item.label;
          btn.addEventListener("click", function () {
            try { item.onSelect(); } catch (err) {}
            closeMenu();
          });
          menuEl.appendChild(btn);
          if (idx === menuIndex) btn.classList.add("is-tv-focused");
        });
        menuEl.classList.add("is-on");
        menuEl.setAttribute("aria-hidden", "false");
        showHud(true);
        var focused = menuEl.querySelectorAll(".menu-item")[menuIndex];
        if (focused) markFocus(focused);
      }

      function listSubtitleChoices() {
        var choices = [{ label: "Off", active: true, onSelect: function () {
          setSubtitleTrack(-1);
          toast("Subtitles off");
        }}];
        var activeId = -1;
        if (hls && Array.isArray(hls.subtitleTracks)) {
          activeId = typeof hls.subtitleTrack === "number" ? hls.subtitleTrack : -1;
          choices[0].active = activeId < 0;
          hls.subtitleTracks.forEach(function (t, i) {
            choices.push({
              label: (t.name || t.lang || ("Track " + (i + 1))),
              active: i === activeId,
              onSelect: function () {
                setSubtitleTrack(i);
                toast("Subtitles: " + (t.name || t.lang || ("Track " + (i + 1))));
              }
            });
          });
        } else if (video.textTracks && video.textTracks.length) {
          for (var i = 0; i < video.textTracks.length; i++) {
            var tt = video.textTracks[i];
            if (tt.kind !== "subtitles" && tt.kind !== "captions") continue;
            var on = tt.mode === "showing";
            if (on) choices[0].active = false;
            (function (track, index) {
              choices.push({
                label: track.label || track.language || ("Track " + (index + 1)),
                active: on,
                onSelect: function () {
                  setSubtitleTrack(index);
                  toast("Subtitles: " + (track.label || track.language || ("Track " + (index + 1))));
                }
              });
            })(tt, i);
          }
        }
        if (choices.length === 1) {
          choices.push({
            label: "No subtitle tracks in stream",
            active: false,
            onSelect: function () { toast("No subtitle tracks available"); }
          });
        }
        return choices;
      }

      function setSubtitleTrack(index) {
        if (hls && typeof hls.subtitleTrack !== "undefined") {
          hls.subtitleTrack = index;
          try { hls.subtitleDisplay = index >= 0; } catch (e) {}
        }
        if (video.textTracks) {
          for (var i = 0; i < video.textTracks.length; i++) {
            video.textTracks[i].mode = i === index ? "showing" : "hidden";
          }
        }
      }

      function applyPreferredSubs() {
        if (prefSubs === "off") {
          setSubtitleTrack(-1);
          return;
        }
        if (hls && Array.isArray(hls.subtitleTracks) && hls.subtitleTracks.length) {
          var want = prefSubs === "en" ? "en" : null;
          var idx = 0;
          if (want) {
            for (var i = 0; i < hls.subtitleTracks.length; i++) {
              var t = hls.subtitleTracks[i];
              var lang = String(t.lang || t.language || "").toLowerCase();
              var name = String(t.name || "").toLowerCase();
              if (lang.indexOf("en") === 0 || name.indexOf("english") >= 0) {
                idx = i;
                break;
              }
            }
          }
          setSubtitleTrack(idx);
        }
      }

      var STREAM_SERVER_CHOICES = ${serverChoicesJson};
      var STREAM_SERVER_STORAGE_KEY = ${serverStorageKeyJson};
      var profileWantsAudioSwitch =
        Array.isArray(STREAM_SERVER_CHOICES) &&
        STREAM_SERVER_CHOICES.length === 2 &&
        STREAM_SERVER_CHOICES.indexOf("sub") >= 0 &&
        STREAM_SERVER_CHOICES.indexOf("dub") >= 0;
      /** Set from /tv/resolve — active catalog profile id for this session. */
      var activeProfileId = null;
      var hlsHasMultiAudio = false;
      function isAudioSwitch() {
        if (hlsHasMultiAudio) return true;
        return profileWantsAudioSwitch;
      }
      var currentServerPref = (function () {
        try {
          var u = new URL(window.location.href);
          var q = (u.searchParams.get("server") || "").trim().toLowerCase();
          if (q === "auto" || q === "null") q = "";
          if (q) return q;
        } catch (e) {}
        try {
          var raw = localStorage.getItem(STREAM_SERVER_STORAGE_KEY);
          if (!raw || raw === "auto" || raw === "null") raw = "";
          if (raw) return raw;
        } catch (e2) {}
        if (profileWantsAudioSwitch) {
          return prefAudio === "dub" ? "dub" : "sub";
        }
        return null;
      })();

      function formatServerLabel(server) {
        if (isAudioSwitch()) {
          return server === "dub" ? "Dub" : "Sub";
        }
        if (!server) return "Auto";
        return String(server).charAt(0).toUpperCase() + String(server).slice(1);
      }

      function updateServerBtn() {
        if (!serverBtn) return;
        serverBtn.textContent = formatServerLabel(currentServerPref);
        serverBtn.setAttribute(
          "aria-label",
          isAudioSwitch()
            ? "Audio " + formatServerLabel(currentServerPref) + ". Switch Sub / Dub"
            : "Server " + formatServerLabel(currentServerPref) + ". Change server"
        );
        serverBtn.style.display = isAudioSwitch() || (STREAM_SERVER_CHOICES || []).length ? "" : "none";
      }

      function persistServerPref(server) {
        try {
          if (!server) localStorage.removeItem(STREAM_SERVER_STORAGE_KEY);
          else localStorage.setItem(STREAM_SERVER_STORAGE_KEY, String(server));
        } catch (e) {}
        // Keep desktop Sub/Dub memory in sync (oxide_playback_prefs).
        try {
          if (server === "dub" || server === "sub") {
            var prefsRaw = localStorage.getItem("oxide_playback_prefs");
            var prefs = prefsRaw ? JSON.parse(prefsRaw) : {};
            prefs.audio = server === "dub" ? "dub" : "original";
            localStorage.setItem("oxide_playback_prefs", JSON.stringify(prefs));
          }
        } catch (e2) {}
        // Mirror onto Mac proxy store so the next resolve / desktop pull sees it.
        try {
          if (server === "dub" || server === "sub") {
            var servers = {};
            if (activeProfileId) servers[activeProfileId] = String(server);
            fetch("/tv/playback-prefs", {
              method: "PUT",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                audio: server === "dub" ? "dub" : "original",
                subs: prefSubs || "auto",
                servers: servers,
              }),
              cache: "no-store",
              keepalive: true,
            }).catch(function () {});
          }
        } catch (e3) {}
      }

      function switchStreamServer(server, opts) {
        if (server === "" || server === "auto" || server === "null") server = null;
        var asAudioSwitch = !!(opts && opts.audioSwitch);
        var shouldPersist = !(opts && opts.persist === false);
        if (shouldPersist) persistServerPref(server);
        try {
          var next = new URL(window.location.href);
          if (server) next.searchParams.set("server", String(server));
          else next.searchParams.delete("server");
          // Keep HLS audio-track preference in sync with Sub/Dub.
          if (server === "dub") next.searchParams.set("audio", "dub");
          else if (server === "sub") next.searchParams.set("audio", "original");
          // Prefer anime routing for Sub/Dub; ranked profiles still fall through.
          if (server === "sub" || server === "dub") {
            next.searchParams.set("content", "anime");
          }
          if (asAudioSwitch) next.searchParams.set("audioSwitch", "1");
          else next.searchParams.delete("audioSwitch");
          next.searchParams.set("force", "1");
          next.searchParams.set("_r", String(Date.now()));
          window.location.replace(next.toString());
        } catch (e2) {
          window.location.reload();
        }
      }

      function pickHlsAudioTrack(wantDub) {
        if (!hls || !Array.isArray(hls.audioTracks) || !hls.audioTracks.length) {
          return false;
        }
        var best = -1;
        var fallbackEn = -1;
        var fallbackJa = -1;
        for (var i = 0; i < hls.audioTracks.length; i++) {
          var t = hls.audioTracks[i];
          var blob = String((t.name || "") + " " + (t.lang || "")).toLowerCase();
          var lang = String(t.lang || "").toLowerCase();
          if (
            blob.indexOf("dub") >= 0 ||
            blob.indexOf("english") >= 0 ||
            lang === "en" ||
            lang.indexOf("en") === 0
          ) {
            if (fallbackEn < 0) fallbackEn = i;
            if (wantDub) {
              best = i;
              break;
            }
          }
          if (
            blob.indexOf("jap") >= 0 ||
            blob.indexOf("jpn") >= 0 ||
            blob.indexOf("japanese") >= 0 ||
            blob.indexOf("native") >= 0 ||
            blob.indexOf("sub") >= 0 ||
            lang === "ja" ||
            lang === "jpn" ||
            lang === "jp"
          ) {
            if (fallbackJa < 0) fallbackJa = i;
            if (!wantDub) {
              best = i;
              break;
            }
          }
        }
        if (best < 0) {
          // Never invent a Dub track (e.g. index 1) — that falsely "succeeds"
          // and sticks a Dub preference on Sub-only titles.
          if (wantDub) {
            best = fallbackEn;
          } else {
            best = fallbackJa >= 0 ? fallbackJa : 0;
          }
        }
        if (best < 0) return false;
        hls.audioTrack = best;
        return true;
      }

      function refreshAudioCapability() {
        hlsHasMultiAudio = !!(
          hls &&
          Array.isArray(hls.audioTracks) &&
          hls.audioTracks.length > 1
        );
        updateServerBtn();
      }

      /**
       * Desktop Sub/Dub remounts the provider embed.
       * On TV: prefer in-place HLS audio tracks. Remount only when the live
       * profile advertises Sub/Dub servers; otherwise keep playing.
       */
      function applyAudioSwitch(server) {
        var next = server === "dub" ? "dub" : "sub";
        var prev =
          currentServerPref === "dub"
            ? "dub"
            : currentServerPref === "sub"
              ? "sub"
              : prefAudio === "dub"
                ? "dub"
                : "sub";
        if (next === prev && !serverSwitching) {
          toast("Audio: " + formatServerLabel(next));
          return;
        }
        // Tentative UI only — persist only after a confirmed track / remount.
        currentServerPref = next;
        prefAudio = next === "dub" ? "dub" : "original";
        updateServerBtn();
        if (pickHlsAudioTrack(next === "dub")) {
          persistServerPref(next);
          try {
            var uOk = new URL(window.location.href);
            uOk.searchParams.set("server", next);
            uOk.searchParams.set("audio", next === "dub" ? "dub" : "original");
            uOk.searchParams.set("content", "anime");
            history.replaceState(null, "", uOk.toString());
          } catch (eOk) {}
          toast("Audio: " + formatServerLabel(next));
          return;
        }
        if (profileWantsAudioSwitch) {
          try {
            sessionStorage.setItem("oxide_audio_switch_prev", prev);
            sessionStorage.setItem("oxide_audio_switch_next", next);
          } catch (eStore) {}
          toast("Looking at " + formatServerLabel(next) + "…");
          setStatus(
            "Looking at " + formatServerLabel(next) + "…",
            "Switching audio · same as desktop"
          );
          serverSwitching = true;
          switchStreamServer(next, { audioSwitch: true, persist: false });
          return;
        }
        // Keep playing — remount on a non-audio profile would wipe the stream.
        currentServerPref = prev;
        prefAudio = prev === "dub" ? "dub" : "original";
        updateServerBtn();
        toast(
          next === "dub"
            ? "Dub not available on this title (preference unchanged)."
            : activeProfileId
              ? "Sub/Dub unavailable: this play uses " +
                activeProfileId +
                " (no separate " +
                formatServerLabel(next) +
                " track)."
              : "Sub/Dub unavailable on this stream (no dual-audio track)."
        );
      }

      function settlePendingAudioSwitch(ok) {
        var pendingNext = null;
        var pendingPrev = null;
        try {
          pendingNext = sessionStorage.getItem("oxide_audio_switch_next");
          pendingPrev = sessionStorage.getItem("oxide_audio_switch_prev");
          sessionStorage.removeItem("oxide_audio_switch_next");
          sessionStorage.removeItem("oxide_audio_switch_prev");
        } catch (eClear) {}
        if (!pendingNext) return;
        if (ok && (pendingNext === "dub" || pendingNext === "sub")) {
          currentServerPref = pendingNext;
          prefAudio = pendingNext === "dub" ? "dub" : "original";
          persistServerPref(pendingNext);
          updateServerBtn();
          toast("Audio: " + formatServerLabel(pendingNext));
          return;
        }
        var revert =
          pendingPrev === "dub" || pendingPrev === "sub" ? pendingPrev : "sub";
        currentServerPref = revert;
        prefAudio = revert === "dub" ? "dub" : "original";
        persistServerPref(revert);
        try {
          var uFail = new URL(window.location.href);
          uFail.searchParams.set("server", revert);
          uFail.searchParams.set("audio", revert === "dub" ? "dub" : "original");
          uFail.searchParams.delete("audioSwitch");
          history.replaceState(null, "", uFail.toString());
        } catch (eFail) {}
        updateServerBtn();
        toast(
          pendingNext === "dub"
            ? "Dub not available for this title (preference unchanged)."
            : "Could not switch audio (preference unchanged)."
        );
      }

      function listServerChoices() {
        var choices = [];
        var audioMode = isAudioSwitch();
        var pool = audioMode ? ["sub", "dub"] : STREAM_SERVER_CHOICES || [];
        pool.forEach(function (server) {
          var label = formatServerLabel(server);
          choices.push({
            label: label,
            active: currentServerPref === server,
            onSelect: function () {
              if (currentServerPref === server) {
                toast((audioMode ? "Audio: " : "Server: ") + label);
                return;
              }
              if (audioMode) {
                applyAudioSwitch(server);
                return;
              }
              toast("Looking at " + label + "…");
              setStatus(
                "Looking at " + label + "…",
                "Switching server · same as desktop"
              );
              serverSwitching = true;
              switchStreamServer(server);
            }
          });
        });
        return choices;
      }

      function toggleAudioSwitch() {
        applyAudioSwitch(currentServerPref === "dub" ? "sub" : "dub");
      }

      function openServerMenu() {
        var choices = listServerChoices();
        if (!choices.length) {
          toast("No servers available");
          return;
        }
        if (menuMode === "server") {
          closeMenu();
          return;
        }
        openMenu(
          "server",
          isAudioSwitch() ? "Audio" : "Server",
          choices
        );
      }

      updateServerBtn();
      if (serverBtn) {
        serverBtn.addEventListener("click", function (e) {
          e.preventDefault();
          e.stopPropagation();
          showHud(true);
          if (isAudioSwitch()) {
            toggleAudioSwitch();
          } else {
            openServerMenu();
          }
        });
      }

      function listSettingsChoices() {
        var choices = [];
        listServerChoices().forEach(function (item) {
          choices.push({
            label: "Server · " + item.label,
            active: item.active,
            onSelect: item.onSelect,
          });
        });
        if (hls && Array.isArray(hls.audioTracks) && hls.audioTracks.length) {
          hls.audioTracks.forEach(function (t, i) {
            var label = t.name || t.lang || ("Audio " + (i + 1));
            var low = String(label).toLowerCase();
            if (t.lang) label += " (" + t.lang + ")";
            choices.push({
              label: "Audio · " + label,
              active: hls.audioTrack === i,
              onSelect: function () {
                hls.audioTrack = i;
                toast("Audio: " + label);
              }
            });
          });
        } else {
          choices.push({
            label: prefAudio === "dub" ? "Audio · Dub (requested)" : "Audio · Original",
            active: true,
            onSelect: function () {
              toast(prefAudio === "dub"
                ? "Dub was requested at start — restart play after switching on the title page"
                : "Original audio");
            }
          });
          choices.push({
            label: "Tip: set Dub on the title page before Play",
            active: false,
            onSelect: function () { toast("Use Audio · Dub on the title page"); }
          });
        }
        if (hls && Array.isArray(hls.levels) && hls.levels.length > 1) {
          choices.push({
            label: "Quality · Auto",
            active: hls.currentLevel === -1,
            onSelect: function () {
              hls.currentLevel = -1;
              toast("Quality: Auto");
            }
          });
          hls.levels.forEach(function (level, i) {
            var h = level.height || 0;
            var label = h ? (h + "p") : ("Level " + (i + 1));
            if (level.bitrate) label += " · " + Math.round(level.bitrate / 1000) + "kbps";
            choices.push({
              label: "Quality · " + label,
              active: hls.currentLevel === i,
              onSelect: function () {
                hls.currentLevel = i;
                toast("Quality: " + label);
              }
            });
          });
        }
        return choices;
      }

      document.getElementById("cc").addEventListener("click", function () {
        showHud(true);
        if (menuMode === "cc") { closeMenu(); return; }
        openMenu("cc", "Subtitles", listSubtitleChoices());
      });
      document.getElementById("settings").addEventListener("click", function () {
        showHud(true);
        if (menuMode === "settings") { closeMenu(); return; }
        openMenu("settings", "Server, audio & quality", listSettingsChoices());
      });

      seek.addEventListener("input", function () {
        seeking = true;
        showHud();
        var d = video.duration || 0;
        var c = d > 0 ? (Number(seek.value) / 1000) * d : 0;
        curEl.textContent = fmt(c);
      });
      seek.addEventListener("change", function () {
        var d = video.duration || 0;
        if (d > 0) video.currentTime = (Number(seek.value) / 1000) * d;
        seeking = false;
        showHud();
      });

      video.addEventListener("play", function () {
        syncPlayBtn();
        hideStatus();
        clearPauseOverlay();
        showHud();
        postContinueProgress(true);
      });
      video.addEventListener("pause", function () {
        syncPlayBtn();
        showHud();
        postContinueProgress(true);
        schedulePauseOverlay();
      });
      video.addEventListener("volumechange", syncMuteBtn);
      video.addEventListener("timeupdate", function () {
        syncSeek();
        postContinueProgress(false);
      });
      video.addEventListener("ended", function () {
        postContinueProgress(true);
        if (isTvSeries()) goToNextEpisode();
      });
      video.addEventListener("loadedmetadata", function () {
        syncSeek();
        applyResumeOnce();
        fetchSkipSegments();
      });
      video.addEventListener("durationchange", function () {
        if (video.duration > 30) fetchSkipSegments(true);
      });
      window.addEventListener("pagehide", function () { postContinueProgress(true); });
      window.addEventListener("beforeunload", function () { postContinueProgress(true); });
      video.addEventListener("click", function () { showHud(); focusIndex(currentIndex()); });

      document.addEventListener("focusin", function (e) {
        if (e.target && e.target.getAttribute && e.target.getAttribute("data-tv-card")) {
          markFocus(e.target);
          showHud(true);
        }
      });

      document.addEventListener("keydown", function (e) {
        showHud(true);

        if (menuMode) {
          var items = menuEl.querySelectorAll(".menu-item");
          if (e.key === "ArrowUp" || e.key === "ArrowDown") {
            e.preventDefault();
            if (!items.length) return;
            menuIndex =
              e.key === "ArrowDown"
                ? Math.min(menuIndex + 1, items.length - 1)
                : Math.max(menuIndex - 1, 0);
            markFocus(items[menuIndex]);
            return;
          }
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            if (items[menuIndex]) items[menuIndex].click();
            return;
          }
          if (e.key === "Escape" || e.key === "Backspace" || e.key === "ArrowLeft") {
            e.preventDefault();
            closeMenu();
            return;
          }
        }

        refreshFocusables();
        var onSeek = document.activeElement === seek || seek.classList.contains("is-tv-focused");
        var onSkip =
          !!(
            skipBtn &&
            skipBtn.classList.contains("is-on") &&
            (document.activeElement === skipBtn ||
              skipBtn.classList.contains("is-tv-focused"))
          );
        var skipOn = !!(
          skipBtn &&
          skipBtn.classList.contains("is-on") &&
          window.getComputedStyle(skipBtn).display !== "none"
        );

        if (e.key === "ArrowLeft") {
          e.preventDefault();
          if (onSeek) {
            video.currentTime = Math.max(0, (video.currentTime || 0) - 10);
            syncSeek();
          } else {
            focusIndex(currentIndex() - 1);
          }
          return;
        }
        if (e.key === "ArrowRight") {
          e.preventDefault();
          if (onSeek) {
            video.currentTime = Math.min(video.duration || 0, (video.currentTime || 0) + 10);
            syncSeek();
          } else {
            focusIndex(currentIndex() + 1);
          }
          return;
        }
        if (e.key === "ArrowUp") {
          e.preventDefault();
          // Spatial order (top → bottom): Home → Skip Intro → Seek → Transport.
          var onBrand =
            document.activeElement === brand ||
            brand.classList.contains("is-tv-focused");
          if (onBrand) return;
          if (onSkip) {
            showHud(true);
            markFocus(brand);
            return;
          }
          if (onSeek) {
            if (skipOn) {
              markFocus(skipBtn);
              return;
            }
            markFocus(brand);
            return;
          }
          // Transport row → seek bar
          markFocus(seek);
          return;
        }
        if (e.key === "ArrowDown") {
          e.preventDefault();
          if (
            document.activeElement === brand ||
            brand.classList.contains("is-tv-focused")
          ) {
            if (skipOn) {
              markFocus(skipBtn);
              return;
            }
            markFocus(seek);
            return;
          }
          if (onSkip) {
            showHud(true);
            markFocus(seek);
            return;
          }
          if (onSeek) {
            markFocus(playBtn);
            return;
          }
          markFocus(playBtn);
          return;
        }
        if (e.key === "Enter" || e.key === " " || e.key === "MediaPlayPause") {
          e.preventDefault();
          var el = document.activeElement;
          if (el && el !== document.body && el.click && el !== seek) {
            el.click();
          } else if (e.key === "MediaPlayPause" || !el || el === seek || el === document.body) {
            if (video.paused) video.play().catch(function () {});
            else video.pause();
          }
          return;
        }
        if (e.key === "Escape" || e.key === "Backspace") {
          e.preventDefault();
          if (menuMode) {
            closeMenu();
            return;
          }
          window.location.href = backHref;
        }
      }, true);

      function attach(src) {
        if (resolveProgressTimer) {
          clearInterval(resolveProgressTimer);
          resolveProgressTimer = null;
        }
        setStatus("Starting playback…", "Buffering stream on TV");
        syncPlayBtn();
        syncMuteBtn();
        var nativeOk =
          !!video.canPlayType("application/vnd.apple.mpegurl") ||
          !!video.canPlayType("application/x-mpegURL");
        // Prefer hls.js on webOS: native HLS often claims support but stalls
        // on fMP4 playlists disguised as .jpg/.png segments.
        if (window.Hls && Hls.isSupported()) {
          // Prefer stable buffering over peak quality — LG Chromium stalls
          // hard when ABR jumps above what the LAN/proxy can sustain.
          hls = new Hls({
            enableWorker: false,
            lowLatencyMode: false,
            capLevelToPlayerSize: true,
            startLevel: 0,
            autoStartLoad: true,
            maxBufferLength: 45,
            maxMaxBufferLength: 90,
            maxBufferSize: 80 * 1000 * 1000,
            maxBufferHole: 1.0,
            highBufferWatchdogPeriod: 2,
            nudgeMaxRetry: 8,
            fragLoadingTimeOut: 20000,
            fragLoadingMaxRetry: 6,
            fragLoadingRetryDelay: 800,
            manifestLoadingTimeOut: 15000,
            manifestLoadingMaxRetry: 4,
            levelLoadingTimeOut: 15000,
            levelLoadingMaxRetry: 4,
            abrEwmaDefaultEstimate: 800000,
            abrBandWidthFactor: 0.7,
            abrBandWidthUpFactor: 0.5,
          });
          hls.loadSource(src);
          hls.attachMedia(video);
          hls.on(Hls.Events.MANIFEST_PARSED, function () {
            refreshAudioCapability();
            // Same intent as desktop a=0|1 — pick the matching HLS audio group.
            pickHlsAudioTrack(prefAudio === "dub");
            applyPreferredSubs();
            applyResumeOnce();
            video.muted = false;
            video.play().then(function () {
              applyResumeOnce();
              hideStatus();
              showHud();
              markFocus(playBtn);
              syncPlayBtn();
            }).catch(function () {
              // Autoplay blocked — keep HUD focused so OK starts playback.
              hideStatus();
              showHud();
              markFocus(playBtn);
              syncPlayBtn();
            });
          });
          if (Hls.Events.AUDIO_TRACKS_UPDATED) {
            hls.on(Hls.Events.AUDIO_TRACKS_UPDATED, function () {
              refreshAudioCapability();
              pickHlsAudioTrack(prefAudio === "dub");
            });
          }
          hls.on(Hls.Events.SUBTITLE_TRACKS_UPDATED, function () {
            applyPreferredSubs();
          });
          hls.on(Hls.Events.ERROR, function (_e, data) {
            if (data && data.fatal) fail(data.type + " / " + data.details);
          });
          return;
        }
        if (nativeOk) {
          video.src = src;
          video.load();
          video.addEventListener("loadedmetadata", applyResumeOnce);
          video.play().then(function () {
            applyResumeOnce();
            hideStatus();
            showHud();
            markFocus(playBtn);
          }).catch(function () {
            showHud();
            markFocus(playBtn);
          });
          return;
        }
        fail("HLS not supported on this TV browser");
      }

      syncPlayBtn();
      syncMuteBtn();
      paintPauseOverlay();
      enrichPauseMeta();
      setStatus(${resolveStatusTitleJson}, ${resolveStatusDetailJson});
      var resolveRid =
        "r" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
      var resolveUrl =
        resolvePath +
        (resolvePath.indexOf("?") >= 0 ? "&" : "?") +
        "rid=" +
        encodeURIComponent(resolveRid);
      startResolveProgressPoll(resolveRid);
      var resolveAbort = typeof AbortController !== "undefined" ? new AbortController() : null;
      var resolveTimer = setTimeout(function () {
        try { if (resolveAbort) resolveAbort.abort(); } catch (e) {}
      }, 90000);
      fetch(resolveUrl, {
        cache: "no-store",
        signal: resolveAbort ? resolveAbort.signal : undefined,
      })
        .then(function (r) {
          return r.json().then(function (data) {
            return { ok: r.ok, status: r.status, data: data };
          }).catch(function () {
            return { ok: r.ok, status: r.status, data: null };
          });
        })
        .then(function (res) {
          clearTimeout(resolveTimer);
          if (resolveProgressTimer) {
            clearInterval(resolveProgressTimer);
            resolveProgressTimer = null;
          }
          if (!res.ok) {
            var msg =
              (res.data && (res.data.message || res.data.error)) ||
              ("Resolve failed (" + res.status + ")");
            throw new Error(msg);
          }
          if (!res.data || !res.data.playlistPath) throw new Error("No playlist");
          if (res.data.profileId) activeProfileId = String(res.data.profileId);
          updateServerBtn();
          // Mid-play Sub/Dub remount: keep preference only for audio-mode profiles.
          var switchOk = profileWantsAudioSwitch && !!activeProfileId;
          settlePendingAudioSwitch(switchOk);
          var readyLabel = formatServerLabel(
            preferredServerBoot || currentServerPref
          );
          setStatus(
            "Starting " + readyLabel + "…",
            "Playlist ready · buffering on TV"
          );
          attach(res.data.playlistPath);
        })
        .catch(function (err) {
          clearTimeout(resolveTimer);
          if (resolveProgressTimer) {
            clearInterval(resolveProgressTimer);
            resolveProgressTimer = null;
          }
          var pendingPrev = null;
          try {
            pendingPrev = sessionStorage.getItem("oxide_audio_switch_prev");
          } catch (ePrev) {}
          settlePendingAudioSwitch(false);
          // Failed Sub/Dub remount only — never remount on a cold-start miss
          // (that reloads forever when resolve cannot load the title).
          var wasAudioSwitch = false;
          try {
            wasAudioSwitch =
              new URL(window.location.href).searchParams.get("audioSwitch") ===
              "1";
          } catch (eSwitch) {}
          if (
            wasAudioSwitch &&
            (pendingPrev === "dub" || pendingPrev === "sub")
          ) {
            serverSwitching = true;
            switchStreamServer(pendingPrev, { persist: false });
            return;
          }
          var msg = err && err.message ? err.message : String(err);
          if (err && err.name === "AbortError") {
            msg = "Timed out fetching media. Check the Mac TV proxy, then try again.";
          }
          fail(msg);
        });
    })();
  </script>
</body>
</html>`;
}


async function proxyFetch(targetUrl, session, reqHeaders = {}) {
  const profile =
    (session?.profileId && getStreamResolveProfile(session.profileId)) ||
    activeStreamProfile();
  const providerFallback = profile?.origin || "";
  let referer = sanitizeUpstreamReferer(
    session.referer || "",
    sanitizeUpstreamReferer(session.embedUrl || "", providerFallback)
  );
  let originHeader = sanitizeUpstreamReferer(profile?.origin || "", "");
  // Prefer the active profile origin so CDN edges get a matching Referer.
  if (profile?.origin) {
    try {
      const profileOrigin = new URL(profile.origin).origin;
      if (!referer || referer === providerFallback) {
        referer = profileOrigin.endsWith("/")
          ? profileOrigin
          : `${profileOrigin}/`;
      }
      originHeader = profileOrigin;
    } catch {
      /* ignore */
    }
  } else if (!originHeader && referer) {
    try {
      originHeader = new URL(referer).origin;
    } catch {
      /* ignore */
    }
  }
  // Never leak OxideSync LAN origin to CDNs.
  referer = sanitizeUpstreamReferer(referer, providerFallback);
  originHeader = sanitizeUpstreamReferer(originHeader, "");
  if (!originHeader && referer) {
    try {
      originHeader = new URL(referer).origin;
    } catch {
      /* ignore */
    }
  }
  const headers = {
    "User-Agent":
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  };
  if (referer) headers.Referer = referer;
  if (originHeader) headers.Origin = originHeader;
  if (session.cookieHeader) headers.Cookie = session.cookieHeader;
  if (reqHeaders.range) headers.Range = reqHeaders.range;

  const res = await egressFetch(targetUrl, { headers, redirect: "follow" });
  return res;
}

function proxyUrl(abs, sid) {
  return `/tv/proxy?sid=${encodeURIComponent(sid)}&u=${encodeURIComponent(abs)}`;
}

function rewritePlaylist(body, baseUrl, sid) {
  const base = new URL(baseUrl);
  const toProxy = (raw) => {
    try {
      return proxyUrl(new URL(raw, base).toString(), sid);
    } catch {
      return raw;
    }
  };
  return body
    .split("\n")
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return line;
      // Rewrite URI="..." inside tags like #EXT-X-MAP / #EXT-X-KEY / #EXT-X-MEDIA
      if (trimmed.startsWith("#")) {
        return line.replace(/URI="([^"]+)"/gi, (_m, uri) => `URI="${toProxy(uri)}"`);
      }
      return toProxy(trimmed);
    })
    .join("\n");
}

const ip = detectLanIp();
const origin = `http://${ip}:${port}`;

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url || "/", origin);

    // Mac capture → WebM relay.
    const capturePath = url.pathname;
    if (capturePath === "/tv/capture/status") {
      const sid = (url.searchParams.get("sid") || "").trim();
      const session = getCaptureRelaySession(sid);
      res.writeHead(200, {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
        ...corsHeaders(),
      });
      if (!session) {
        res.end(JSON.stringify({ status: "error", error: "unknown session" }));
        return;
      }
      res.end(
        JSON.stringify({
          status: session.status,
          error: session.error || null,
          mime: session.mime || null,
          chunks: session.chunks.length,
        })
      );
      return;
    }

    if (capturePath === "/tv/capture/stop") {
      const sid = (url.searchParams.get("sid") || "").trim();
      await stopCaptureRelay(sid);
      res.writeHead(200, {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
        ...corsHeaders(),
      });
      res.end(JSON.stringify({ ok: true }));
      return;
    }

    if (capturePath === "/tv/capture/stream") {
      const sid = (url.searchParams.get("sid") || "").trim();
      const session = getCaptureRelaySession(sid);
      if (!session) {
        res.writeHead(404, {
          "Content-Type": "text/plain",
          ...corsHeaders(),
        });
        res.end("unknown session");
        return;
      }
      res.writeHead(200, {
        "Content-Type": session.mime || "video/webm",
        "Cache-Control": "no-store, no-transform",
        "Transfer-Encoding": "chunked",
        "Access-Control-Allow-Origin": "*",
      });
      try {
        for await (const chunk of readCaptureRelayChunks(sid)) {
          if (res.writableEnded) break;
          const ok = res.write(chunk);
          if (!ok) {
            await new Promise((resolve) => res.once("drain", resolve));
          }
        }
      } catch (err) {
        console.warn("[tv] capture stream error:", err?.message || err);
      }
      if (!res.writableEnded) res.end();
      return;
    }

    // webOS cannot play provider iframes ("Connecting…" forever).
    // Always Mac HLS proxy (or optional mode=relay capture). Never mode=embed.
    if (url.pathname === "/tv/watch") {
      // Drop stale desktop remote cmds (esp. reserver) so a prior Sub/Dub
      // preference change cannot remount-loop the fresh title.
      remoteQueue.length = 0;
      const media = url.searchParams.get("media") === "tv" ? "tv" : "movie";
      const id = Number(url.searchParams.get("id") || 0);
      const season = Number(url.searchParams.get("s") || 1) || 1;
      const episode = Number(url.searchParams.get("e") || 1) || 1;
      const watchPrefs = resolveWatchAudioPrefs(url);
      const audio = watchPrefs.audio;
      const subs = watchPrefs.subs;
      const resumeAt = Number(url.searchParams.get("t") || 0) || 0;
      const titleParam = (url.searchParams.get("title") || "").trim();
      if (!id) {
        res.writeHead(400, { "Content-Type": "text/plain" });
        res.end("Missing id");
        return;
      }
      let serverParam = watchPrefs.server;
      const forceResolve = url.searchParams.get("force") === "1";
      const audioSwitch = url.searchParams.get("audioSwitch") === "1";
      const contentRaw = (url.searchParams.get("content") || "").trim().toLowerCase();
      const continueMeta = {
        id,
        media_type: media,
        media,
        title: titleParam || `OxideSolo · ${media} ${id}`,
        season: media === "tv" ? season : undefined,
        episode: media === "tv" ? episode : undefined,
        poster_url: url.searchParams.get("poster") || null,
        backdrop_url: null,
        overview: "",
        rating: 0,
        year: null,
      };
      // Prefer richer metadata already stored in shared continue list.
      const existing = readContinueItems().find(
        (e) => e.media_type === media && Number(e.id) === id
      );
      if (existing) {
        continueMeta.title = existing.title || continueMeta.title;
        continueMeta.poster_url = existing.poster_url || continueMeta.poster_url;
        continueMeta.backdrop_url = existing.backdrop_url || null;
        continueMeta.overview = existing.overview || "";
        continueMeta.rating = existing.rating || 0;
        continueMeta.year = existing.year ?? null;
      }
      // Infer anime even when launch forgot content= so Sub/Dub routing still works.
      const contentKind = await resolveTvContentKind({
        contentRaw,
        serverParam,
        title: continueMeta.title,
        media,
        id,
        continueEntry: existing,
      });
      // Anime/general: Mac HLS. Optional relay for Mac capture→WebM. Never embed
      // (provider iframe on TV is a dead window).
      const modeRaw = (url.searchParams.get("mode") || "").toLowerCase();
      const mode = modeRaw === "relay" ? "relay" : "hls";
      const qs = new URLSearchParams({
        media,
        id: String(id),
        s: String(season),
        e: String(episode),
        audio,
        subs,
      });
      if (serverParam) qs.set("server", serverParam);
      if (forceResolve) qs.set("force", "1");
      if (contentKind) qs.set("content", contentKind);
      if (audioSwitch) qs.set("audioSwitch", "1");
      if (continueMeta.title) qs.set("title", continueMeta.title);
      // Never resume a new episode from another episode's saved clock.
      const sameContinueEpisode =
        media !== "tv" ||
        ((Number(existing?.season) || 1) === season &&
          (Number(existing?.episode) || 1) === episode);
      const effectiveResume =
        resumeAt > 5
          ? resumeAt
          : sameContinueEpisode && existing && existing.currentTime > 5
            ? Number(existing.currentTime)
            : 0;
      res.writeHead(200, {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
      });
      const backHref = resolveWatchBackHref(url);
      // Keep ?back= on HLS fallback / remounts so Back stays on packaged Solo.
      if (url.searchParams.get("back") && !qs.has("back")) {
        qs.set("back", url.searchParams.get("back"));
      }
      if (mode === "relay") {
        const hlsQs = new URLSearchParams(qs);
        hlsQs.set("mode", "hls");
        if (effectiveResume > 0) hlsQs.set("t", String(Math.floor(effectiveResume)));
        try {
          const embedUrl = await streamEmbedUrl(
            media,
            id,
            season,
            episode,
            serverParam || null,
            continueMeta.title,
            contentKind
          );
          const profile = profileForEmbedUrl(embedUrl, contentKind);
          const session = await startCaptureRelay({
            embedUrl,
            origin: profile?.iframeHost || profile?.origin || undefined,
            captureFrameUrlIncludes:
              profile?.captureFrameUrlIncludes ||
              profile?.messageOriginIncludes ||
              undefined,
          });
          res.end(
            captureRelayPlayerHtml({
              title: continueMeta.title,
              sessionId: session.id,
              backHref,
              hlsFallbackHref: `/tv/watch?${hlsQs}`,
            })
          );
        } catch (err) {
          console.warn("[tv] capture relay failed, using HLS:", err?.message || err);
          res.end(
            playerHtml({
              title: continueMeta.title,
              resolvePath: `/tv/resolve?${qs}`,
              backHref,
              audio,
              subs,
              resumeAt: effectiveResume,
              continueMeta,
              contentKind,
              preferredServer: serverParam || null,
            })
          );
        }
        return;
      }
      res.end(
        playerHtml({
          title: continueMeta.title,
          resolvePath: `/tv/resolve?${qs}`,
          backHref,
          audio,
          subs,
          resumeAt: effectiveResume,
          continueMeta,
          contentKind,
          preferredServer: serverParam || null,
          introMeta: {
            media,
            id,
            season,
            episode,
          },
        })
      );
      return;
    }

    if (url.pathname === "/tv/home" || url.pathname === "/tv/home/") {
      res.writeHead(200, {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
        "Access-Control-Allow-Origin": "*",
      });
      res.end(renderTvLiteHome());
      return;
    }

    // Intro / credits skip marks.
    if (url.pathname === "/tv/intro-skip") {
      if (req.method === "OPTIONS") {
        corsJson(res, 204, {});
        return;
      }
      if (!introSkipEnabled()) {
        corsJson(res, 200, { ok: false, disabled: true });
        return;
      }
      const apiBase = introSkipApiBase();
      if (!apiBase) {
        corsJson(res, 200, {
          ok: true,
          intro: [],
          recap: [],
          credits: [],
          preview: [],
        });
        return;
      }
      const media = url.searchParams.get("media") === "tv" ? "tv" : "movie";
      const id = Number(url.searchParams.get("id") || 0);
      const season = Number(url.searchParams.get("s") || 1) || 1;
      const episode = Number(url.searchParams.get("e") || 1) || 1;
      const durationMs = Number(url.searchParams.get("duration_ms") || 0) || 0;
      if (!id) {
        corsJson(res, 400, { ok: false, error: "Missing id" });
        return;
      }
      try {
        const qs = new URLSearchParams({ tmdb_id: String(id) });
        if (media === "tv") {
          qs.set("season", String(season));
          qs.set("episode", String(episode));
        }
        if (durationMs >= 300000) qs.set("duration_ms", String(Math.floor(durationMs)));
        const upstreamUrl = apiBase.includes("?")
          ? `${apiBase}&${qs}`
          : `${apiBase}?${qs}`;
        const upstream = await fetch(upstreamUrl, {
          headers: { Accept: "application/json" },
          cache: "no-store",
        });
        if (upstream.status === 404) {
          corsJson(res, 200, {
            ok: true,
            intro: [],
            recap: [],
            credits: [],
            preview: [],
          });
          return;
        }
        const body = await upstream.text();
        let parsed = null;
        try {
          parsed = JSON.parse(body);
        } catch {
          parsed = null;
        }
        if (!upstream.ok || !parsed || parsed.error) {
          corsJson(res, 200, {
            ok: true,
            intro: [],
            recap: [],
            credits: [],
            preview: [],
          });
          return;
        }
        corsJson(res, 200, { ok: true, ...parsed });
      } catch (err) {
        corsJson(res, 502, {
          ok: false,
          error: "intro_skip_failed",
          message: err?.message || String(err),
        });
      }
      return;
    }

    if (url.pathname === "/tv/remote" || url.pathname === "/tv/remote/poll") {
      if (req.method === "OPTIONS") {
        corsJson(res, 204, {});
        return;
      }
      if (url.pathname === "/tv/remote/poll" || req.method === "GET") {
        const after = Number(url.searchParams.get("after") || 0) || 0;
        corsJson(res, 200, {
          ok: true,
          after,
          latestSeq: remoteLatestSeq(),
          commands: pollRemoteCommands(after),
        });
        return;
      }
      if (req.method === "POST") {
        try {
          const body = await readJsonBody(req);
          const action = String(body.action || "").toLowerCase();
          if (
            ![
              "play",
              "pause",
              "toggle",
              "skip",
              "seek",
              "reserver",
              "next",
            ].includes(action)
          ) {
            corsJson(res, 400, { ok: false, message: "bad action" });
            return;
          }
          const cmd = pushRemoteCommand({
            action,
            delta: body.delta,
            time: body.time,
            server: body.server,
            season: body.season,
            episode: body.episode,
          });
          corsJson(res, 200, { ok: true, seq: cmd.seq, command: cmd });
        } catch (err) {
          corsJson(res, 400, {
            ok: false,
            message: err?.message || "bad json",
          });
        }
        return;
      }
      corsJson(res, 405, { ok: false, message: "method not allowed" });
      return;
    }

    if (url.pathname === "/tv/continue") {
      if (req.method === "OPTIONS") {
        corsJson(res, 204, {});
        return;
      }
      if (req.method === "GET") {
        setRequestProfile(url.searchParams.get("profileId"));
        corsJson(res, 200, { items: readContinueItems() });
        return;
      }
      if (req.method === "PUT") {
        try {
          const body = await readJsonBody(req);
          setRequestProfile(body.profileId || url.searchParams.get("profileId"));
          const items = writeContinueItems(body.items || []);
          corsJson(res, 200, { ok: true, items });
        } catch (err) {
          corsJson(res, 400, { ok: false, message: err?.message || "bad json" });
        }
        return;
      }
      if (req.method === "POST") {
        try {
          const body = await readJsonBody(req);
          setRequestProfile(body.profileId || url.searchParams.get("profileId"));
          const op = String(body.op || "upsert").toLowerCase();
          if (op === "clear") {
            corsJson(res, 200, { ok: true, items: writeContinueItems([]) });
            return;
          }
          if (op === "remove") {
            const media_type = body.media_type || body.entry?.media_type;
            const id = body.id ?? body.entry?.id;
            corsJson(res, 200, {
              ok: true,
              items: removeContinueEntry(media_type, id),
            });
            return;
          }
          if (op === "upsert" && body.entry) {
            corsJson(res, 200, {
              ok: true,
              items: upsertContinueEntry(body.entry),
            });
            return;
          }
          corsJson(res, 400, { ok: false, message: "bad op" });
        } catch (err) {
          corsJson(res, 400, { ok: false, message: err?.message || "bad json" });
        }
        return;
      }
      corsJson(res, 405, { ok: false, message: "method not allowed" });
      return;
    }

    if (url.pathname === "/tv/bookmarks") {
      if (req.method === "OPTIONS") {
        corsJson(res, 204, {});
        return;
      }
      if (req.method === "GET") {
        setRequestProfile(url.searchParams.get("profileId"));
        const store = readBookmarksStore();
        corsJson(res, 200, {
          items: store.items,
          updatedAt: store.updatedAt,
        });
        return;
      }
      if (req.method === "PUT") {
        try {
          const body = await readJsonBody(req);
          setRequestProfile(body.profileId || url.searchParams.get("profileId"));
          const items = writeBookmarkItems(body.items || []);
          corsJson(res, 200, { ok: true, items });
        } catch (err) {
          corsJson(res, 400, { ok: false, message: err?.message || "bad json" });
        }
        return;
      }
      if (req.method === "POST") {
        try {
          const body = await readJsonBody(req);
          setRequestProfile(body.profileId || url.searchParams.get("profileId"));
          const op = String(body.op || "upsert").toLowerCase();
          if (op === "clear") {
            corsJson(res, 200, { ok: true, items: writeBookmarkItems([]) });
            return;
          }
          if (op === "remove") {
            const media_type = body.media_type || body.entry?.media_type;
            const id = body.id ?? body.entry?.id;
            corsJson(res, 200, {
              ok: true,
              items: removeBookmarkEntry(media_type, id),
            });
            return;
          }
          if (op === "upsert" && body.entry) {
            corsJson(res, 200, {
              ok: true,
              items: upsertBookmarkEntry(body.entry),
            });
            return;
          }
          if (op === "replace" && Array.isArray(body.items)) {
            corsJson(res, 200, {
              ok: true,
              items: writeBookmarkItems(body.items),
            });
            return;
          }
          corsJson(res, 400, { ok: false, message: "bad op" });
        } catch (err) {
          corsJson(res, 400, { ok: false, message: err?.message || "bad json" });
        }
        return;
      }
      corsJson(res, 405, { ok: false, message: "method not allowed" });
      return;
    }

    // Desktop host → TV: Sub/Dub (and per-plugin server) preference.
    if (url.pathname === "/tv/playback-prefs") {
      if (req.method === "OPTIONS") {
        corsJson(res, 204, {});
        return;
      }
      if (req.method === "GET") {
        corsJson(res, 200, { ok: true, ...readPlaybackPrefsStore() });
        return;
      }
      if (req.method === "PUT") {
        try {
          const body = await readJsonBody(req);
          corsJson(res, 200, { ok: true, ...writePlaybackPrefsStore(body) });
        } catch (err) {
          corsJson(res, 400, {
            ok: false,
            message: err?.message || "bad json",
          });
        }
        return;
      }
      corsJson(res, 405, { ok: false, message: "method not allowed" });
      return;
    }

    // Desktop host → TV: active theme accent (launcher Type Mac IP button).
    if (url.pathname === "/tv/theme") {
      if (req.method === "OPTIONS") {
        corsJson(res, 204, {});
        return;
      }
      if (req.method === "GET") {
        corsJson(res, 200, { ok: true, ...readThemeStore() });
        return;
      }
      if (req.method === "PUT") {
        try {
          const body = await readJsonBody(req);
          corsJson(res, 200, { ok: true, ...writeThemeStore(body) });
        } catch (err) {
          corsJson(res, 400, {
            ok: false,
            message: err?.message || "bad json",
          });
        }
        return;
      }
      corsJson(res, 405, { ok: false, message: "method not allowed" });
      return;
    }

    // Desktop host → TV: enabled/active stream plugins (TV has no Extensions UI).
    if (url.pathname === "/tv/plugins") {
      if (req.method === "OPTIONS") {
        corsJson(res, 204, {});
        return;
      }
      if (req.method === "GET") {
        setRequestProfile(url.searchParams.get("profileId"));
        corsJson(res, 200, readPluginsStore());
        return;
      }
      if (req.method === "PUT") {
        try {
          const body = await readJsonBody(req);
          setRequestProfile(body.profileId || url.searchParams.get("profileId"));
          corsJson(res, 200, { ok: true, ...writePluginsStore(body) });
        } catch (err) {
          corsJson(res, 400, {
            ok: false,
            message: err?.message || "bad json",
          });
        }
        return;
      }
      corsJson(res, 405, { ok: false, message: "method not allowed" });
      return;
    }

    // Profile list (name / avatar / PIN hash) shared desktop ↔ TV via Mac proxy.
    if (url.pathname === "/tv/profiles") {
      if (req.method === "OPTIONS") {
        corsJson(res, 204, {});
        return;
      }
      if (req.method === "GET") {
        try {
          if (!existsSync(profilesMetaPath)) {
            corsJson(res, 200, { profiles: [], activeProfileId: null, updatedAt: 0 });
            return;
          }
          const parsed = JSON.parse(readFileSync(profilesMetaPath, "utf8"));
          const origin = publicProxyOrigin(req);
          const profiles = hydrateProfilesForClient(
            Array.isArray(parsed?.profiles) ? parsed.profiles : [],
            origin
          );
          corsJson(res, 200, {
            profiles,
            activeProfileId:
              typeof parsed?.activeProfileId === "string"
                ? parsed.activeProfileId
                : null,
            updatedAt: Number(parsed?.updatedAt) || 0,
          });
        } catch (err) {
          corsJson(res, 500, { ok: false, message: err?.message || "read failed" });
        }
        return;
      }
      if (req.method === "PUT") {
        try {
          const body = await readJsonBody(req);
          const incoming = (Array.isArray(body?.profiles) ? body.profiles : [])
            .filter((p) => p && typeof p.id === "string" && typeof p.name === "string")
            .slice(0, 5);
          const profiles = persistProfileMedia(incoming);
          const store = {
            profiles,
            activeProfileId:
              typeof body?.activeProfileId === "string"
                ? body.activeProfileId
                : null,
            updatedAt: Date.now(),
          };
          writeFileSync(profilesMetaPath, JSON.stringify(store, null, 2) + "\n");
          const origin = publicProxyOrigin(req);
          corsJson(res, 200, {
            ok: true,
            ...store,
            profiles: hydrateProfilesForClient(profiles, origin),
          });
        } catch (err) {
          corsJson(res, 400, { ok: false, message: err?.message || "bad json" });
        }
        return;
      }
      corsJson(res, 405, { ok: false, message: "method not allowed" });
      return;
    }

    // Profile hover / avatar media (HTTP files — webOS cannot paint huge data: URLs).
    {
      const mediaMatch = url.pathname.match(
        /^\/tv\/profile-media\/([^/]+)\/(hover|avatar)\.(jpg|jpeg|png|gif|webp)$/i
      );
      if (mediaMatch) {
        if (req.method === "OPTIONS") {
          res.writeHead(204, corsHeaders());
          res.end();
          return;
        }
        if (req.method !== "GET" && req.method !== "HEAD") {
          corsJson(res, 405, { ok: false, message: "method not allowed" });
          return;
        }
        const id = decodeURIComponent(mediaMatch[1]);
        const stem = mediaMatch[2].toLowerCase();
        const ext = mediaMatch[3].toLowerCase();
        const file = join(
          profileAssetsDir,
          sanitizeProfileId(id),
          `${stem}.${ext}`
        );
        if (!existsSync(file)) {
          res.writeHead(404, { "Content-Type": "text/plain", ...corsHeaders() });
          res.end("Not found");
          return;
        }
        const mime =
          ext === "png"
            ? "image/png"
            : ext === "gif"
              ? "image/gif"
              : ext === "webp"
                ? "image/webp"
                : "image/jpeg";
        const st = statSync(file);
        res.writeHead(200, {
          "Content-Type": mime,
          "Content-Length": st.size,
          "Cache-Control": "public, max-age=3600",
          ...corsHeaders(),
        });
        if (req.method === "HEAD") {
          res.end();
          return;
        }
        createReadStream(file).pipe(res);
        return;
      }
    }

    // TMDB image proxy (posters/backdrops often blocked from webOS file://).
    if (url.pathname === "/tv/img") {
      if (req.method === "OPTIONS") {
        res.writeHead(204, corsHeaders());
        res.end();
        return;
      }
      const target = url.searchParams.get("u") || "";
      let abs;
      try {
        abs = new URL(target);
      } catch {
        res.writeHead(400, { "Content-Type": "text/plain", ...corsHeaders() });
        res.end("Bad url");
        return;
      }
      if (
        abs.protocol !== "https:" ||
        !/(^|\.)(?:image\.tmdb\.org|themoviedb\.org)$/i.test(abs.hostname)
      ) {
        res.writeHead(400, { "Content-Type": "text/plain", ...corsHeaders() });
        res.end("Host not allowed");
        return;
      }
      try {
        const upstream = await fetch(abs.toString(), {
          headers: { Accept: "image/*,*/*" },
          redirect: "follow",
        });
        const buf = Buffer.from(await upstream.arrayBuffer());
        res.writeHead(upstream.status, {
          "Content-Type":
            upstream.headers.get("content-type") || "image/jpeg",
          "Cache-Control": "public, max-age=86400",
          ...corsHeaders(),
        });
        res.end(buf);
      } catch (err) {
        res.writeHead(502, { "Content-Type": "text/plain", ...corsHeaders() });
        res.end(`Image proxy failed: ${err?.message || err}`);
      }
      return;
    }

    // TMDB proxy for packaged file:// TV apps (CORS / outbound blocks).
    if (url.pathname === "/tv/tmdb") {
      if (req.method === "OPTIONS") {
        res.writeHead(204, corsHeaders());
        res.end();
        return;
      }
      const path = url.searchParams.get("path") || "";
      if (!path.startsWith("/") || path.includes("..") || path.includes("://")) {
        res.writeHead(400, {
          "Content-Type": "application/json",
          ...corsHeaders(),
        });
        res.end(JSON.stringify({ error: "bad_path" }));
        return;
      }
      try {
        const key = readTmdbKey();
        const tmdb = new URL(`https://api.themoviedb.org/3${path}`);
        if (key.startsWith("eyJ") || key.length > 40) {
          // v4 token — use header below
        } else {
          tmdb.searchParams.set("api_key", key);
        }
        for (const [k, v] of url.searchParams.entries()) {
          if (k === "path") continue;
          tmdb.searchParams.set(k, v);
        }
        const headers = { Accept: "application/json" };
        if (key.startsWith("eyJ") || key.length > 40) {
          headers.Authorization = `Bearer ${key}`;
        }
        const upstream = await fetch(tmdb.toString(), { headers });
        const body = await upstream.text();
        res.writeHead(upstream.status, {
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": "no-store",
          ...corsHeaders(),
        });
        res.end(body);
      } catch (err) {
        res.writeHead(502, {
          "Content-Type": "application/json",
          ...corsHeaders(),
        });
        res.end(
          JSON.stringify({
            error: "tmdb_proxy_failed",
            message: err?.message || String(err),
          })
        );
      }
      return;
    }

    if (url.pathname === "/tv/resolve-progress") {
      const rid = (url.searchParams.get("rid") || "").trim();
      const step = getResolveProgress(rid);
      res.writeHead(200, {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
        "Access-Control-Allow-Origin": "*",
      });
      res.end(
        JSON.stringify(
          step
            ? { title: step.title, detail: step.detail || "", at: step.at }
            : { title: null, detail: "", at: 0 }
        )
      );
      return;
    }

    if (url.pathname === "/tv/resolve") {
      const media = url.searchParams.get("media") === "tv" ? "tv" : "movie";
      const id = Number(url.searchParams.get("id") || 0);
      const season = Number(url.searchParams.get("s") || 1) || 1;
      const episode = Number(url.searchParams.get("e") || 1) || 1;
      const watchPrefs = resolveWatchAudioPrefs(url);
      const audio = watchPrefs.audio;
      const subs = watchPrefs.subs;
      let preferredServer = watchPrefs.server;
      const force = url.searchParams.get("force") === "1";
      const title = (url.searchParams.get("title") || "").trim();
      const contentRaw = (url.searchParams.get("content") || "").trim().toLowerCase();
      const audioSwitchOnly = url.searchParams.get("audioSwitch") === "1";
      const rid = (url.searchParams.get("rid") || "").trim();
      if (!id) {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "Missing id" }));
        return;
      }
      const existingContinue = readContinueItems().find(
        (e) => e.media_type === media && Number(e.id) === id
      );
      const contentKind = await resolveTvContentKind({
        contentRaw,
        serverParam: preferredServer || "",
        title: title || existingContinue?.title || "",
        media,
        id,
        continueEntry: existingContinue,
      });
      try {
        const key = `${cacheKey(media, id, season, episode)}|${audio}|${subs}|${preferredServer || "auto"}|${contentKind || "auto"}`;
        let session = sessionCache.get(key);
        if (force || !session || Date.now() - session.at > 10 * 60 * 1000) {
          console.log(`[tv] resolving ${key}…`);
          setResolveProgress(
            rid,
            preferredServer
              ? `Looking at ${formatTvServerLabel(preferredServer)}…`
              : "Looking for a server…",
            "Starting Mac resolve"
          );
          let profiles = listStreamProfilesForKind(contentKind);
          // Explicit Sub/Dub remount: only anime profiles (avoid sticking a
          // bad pref when a general provider answers the remount).
          if (audioSwitchOnly) {
            profiles = profiles.filter(profileIsAnime);
          } else if (
            preferredServer === "sub" ||
            preferredServer === "dub" ||
            audio === "dub"
          ) {
            // Prefer anime profiles first for Sub/Dub; keep general as fallback.
            const animeFirst = profiles.filter(profileIsAnime);
            const rest = profiles.filter((p) => !profileIsAnime(p));
            if (animeFirst.length) profiles = [...animeFirst, ...rest];
          }
          if (!profiles.length) {
            throw new Error("No stream resolve profile loaded");
          }
          let resolved = null;
          let lastErr = null;
          for (const profile of profiles) {
            const serverForProfile = preferredServerForProfile(
              profile,
              preferredServer,
              audio
            );
            try {
              console.log(
                `[tv] try profile ${profile.id} server=${serverForProfile || "auto"}`
              );
              setResolveProgress(
                rid,
                serverForProfile
                  ? `Looking at ${formatTvServerLabel(serverForProfile)}…`
                  : "Looking for a server…",
                `${profile.label || profile.id} · Mac resolve`
              );
              resolved = await resolveStreamEmbedPlaylist({
                profile: profile.id,
                media,
                id,
                season,
                episode,
                audio,
                subs,
                preferredServer: serverForProfile,
                title,
                timeoutMs: profileIsAnime(profile) ? 20000 : 45000,
                onProgress: (step) => {
                  if (!step?.title) return;
                  setResolveProgress(rid, step.title, step.detail || "");
                },
              });
              if (resolved?.playlistUrl) break;
            } catch (err) {
              lastErr = err;
              console.warn(
                `[tv] profile ${profile.id} failed:`,
                err?.message || err
              );
              setResolveProgress(
                rid,
                "Trying another provider…",
                friendlyTvError(err, "Switching provider…")
              );
            }
          }
          if (!resolved?.playlistUrl) {
            throw lastErr || new Error("All stream profiles failed");
          }
          session = { ...resolved, at: Date.now() };
          sessionCache.set(key, session);
          console.log(
            `[tv] playlist via ${session.profileId || "unknown"} ${session.playlistUrl}`
          );
          setResolveProgress(
            rid,
            "Stream found",
            `${session.profileId || "provider"} · preparing playback`
          );
        } else {
          setResolveProgress(
            rid,
            preferredServer
              ? `Looking at ${formatTvServerLabel(preferredServer)}…`
              : "Starting playback…",
            "Using cached stream"
          );
        }
        res.writeHead(200, {
          "Content-Type": "application/json",
          "Cache-Control": "no-store",
          "Access-Control-Allow-Origin": "*",
        });
        res.end(
          JSON.stringify({
            playlistPath: `/tv/proxy?sid=${encodeURIComponent(key)}&u=${encodeURIComponent(session.playlistUrl)}`,
            profileId: session.profileId || null,
          })
        );
        // Keep the last step briefly so late TV polls still see it.
        setTimeout(() => clearResolveProgress(rid), 4000);
      } catch (err) {
        console.error("[tv] resolve failed:", err);
        const tvMessage = friendlyTvError(err);
        setResolveProgress(rid, "Could not play", tvMessage);
        setTimeout(() => clearResolveProgress(rid), 8000);
        res.writeHead(500, {
          "Content-Type": "application/json",
          "Cache-Control": "no-store",
          "Access-Control-Allow-Origin": "*",
        });
        res.end(
          JSON.stringify({
            error: "resolve_failed",
            message: tvMessage,
          })
        );
      }
      return;
    }

    if (url.pathname === "/tv/proxy") {
      const sid = url.searchParams.get("sid") || "";
      const target = url.searchParams.get("u") || "";
      const session = sessionCache.get(sid);
      if (!session || !target) {
        res.writeHead(404, { "Content-Type": "text/plain" });
        res.end("Unknown stream session");
        return;
      }
      let abs;
      try {
        abs = new URL(target).toString();
      } catch {
        res.writeHead(400, { "Content-Type": "text/plain" });
        res.end("Bad url");
        return;
      }

      const upstream = await proxyFetch(abs, session, {
        range: req.headers.range,
      });
      const upstreamType = (
        upstream.headers.get("content-type") || ""
      ).toLowerCase();
      // Always buffer once — some providers disguise media playlists as playlist.jpg
      // with Content-Type: image/jpeg. Detect real HLS by body magic (#EXTM3U).
      const buf = Buffer.from(await upstream.arrayBuffer());
      const headUtf8 = buf.subarray(0, Math.min(buf.length, 256)).toString("utf8");
      const looksLikePlaylistUrl =
        abs.includes(".m3u8") ||
        abs.includes("/playlist/") ||
        /\/playlist\.(m3u8|jpg|jpeg|png|gif|webp)(\?|$)/i.test(abs);
      const isPlaylist =
        headUtf8.includes("#EXTM3U") ||
        ((looksLikePlaylistUrl ||
          upstreamType.includes("mpegurl") ||
          upstreamType.includes("application/vnd.apple") ||
          upstreamType.startsWith("text/")) &&
          buf.toString("utf8").includes("#EXTM3U"));

      if (isPlaylist) {
        const text = buf.toString("utf8");
        // CDN often returns 502 "transcoding on node …" — never feed that to HLS.js.
        if (
          !text.includes("#EXTM3U") ||
          /transcoding on node/i.test(text) ||
          upstream.status >= 400
        ) {
          console.warn(
            `[tv] bad playlist upstream ${upstream.status} ${abs.slice(0, 120)}`
          );
          // Drop cached session so the next play re-resolves.
          sessionCache.delete(sid);
          res.writeHead(502, {
            "Content-Type": "application/json",
            "Access-Control-Allow-Origin": "*",
            "Cache-Control": "no-store",
          });
          res.end(
            JSON.stringify({
              error: "playlist_not_ready",
              message: text.trim().slice(0, 160) || `Upstream ${upstream.status}`,
            })
          );
          return;
        }
        const rewritten = rewritePlaylist(text, abs, sid);
        res.writeHead(200, {
          "Content-Type": "application/vnd.apple.mpegurl",
          "Access-Control-Allow-Origin": "*",
          "Cache-Control": "no-store",
        });
        res.end(rewritten);
        return;
      }

      const contentType =
        upstreamType ||
        (abs.includes(".m3u8")
          ? "application/vnd.apple.mpegurl"
          : "application/octet-stream");
      const headers = {
        "Content-Type": contentType,
        "Access-Control-Allow-Origin": "*",
        "Cache-Control": "no-cache",
      };
      headers["Content-Length"] = String(buf.length);
      const cr = upstream.headers.get("content-range");
      if (cr) headers["Content-Range"] = cr;
      if (upstream.headers.get("accept-ranges")) {
        headers["Accept-Ranges"] = upstream.headers.get("accept-ranges");
      }
      res.writeHead(upstream.status, headers);
      res.end(buf);
      return;
    }

    if (url.pathname === "/tv/diag" || url.pathname === "/tv/health") {
      if (req.method === "OPTIONS") {
        corsJson(res, 204, {});
        return;
      }
      const started = Date.now();
      const mem = process.memoryUsage();
      {
        const theme = readThemeStore();
        corsJson(res, 200, {
          ok: true,
          service: "oxidesync-tv-proxy",
          // Echo the origin the client used (DHCP / multi-homed Mac safe).
          origin: publicProxyOrigin(req),
          port,
          uptimeSec: Math.round(process.uptime()),
          sessions: sessionCache.size,
          continueItems: readContinueItems().length,
          bookmarkItems: readBookmarkItems().length,
          // Active Mac theme accent for TV launcher buttons.
          accent: theme.accent || DEFAULT_THEME_ACCENT,
          accentHover: theme.accentHover || null,
          themeId: theme.themeId || null,
          memoryMb: {
            rss: Math.round(mem.rss / 1024 / 1024),
            heapUsed: Math.round(mem.heapUsed / 1024 / 1024),
          },
          latencyMs: Date.now() - started,
          at: Date.now(),
        });
      }
      return;
    }

    const file = resolveFile(url.pathname);
    if (!file) {
      const outMissing = !existsSync(outDir);
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end(
        outMissing
          ? "TV UI missing (frontend/out). Rebuild with: node webos/scripts/serve-tv.mjs\n"
          : `Not found: ${url.pathname}\n`
      );
      return;
    }
    res.writeHead(200, {
      "Content-Type": mime[extname(file)] || "application/octet-stream",
      "Cache-Control": "no-cache",
      "Access-Control-Allow-Origin": "*",
    });
    createReadStream(file).pipe(res);
  } catch (err) {
    console.error(err);
    res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
    res.end(`TV server error: ${err?.message || err}`);
  }
});

server.listen(port, "0.0.0.0", () => {
  const configPath = join(dataDir, "config.local.json");
  try {
    const json = existsSync(configPath)
      ? JSON.parse(readFileSync(configPath, "utf8"))
      : {};
    json.HOSTED_ORIGIN = origin;
    writeFileSync(configPath, JSON.stringify(json, null, 2) + "\n");
  } catch (err) {
    console.warn("Could not update config.local.json:", err.message);
  }
  console.log("\nOxideSolo TV static server ready");
  console.log(`  UI:    ${origin}/tv/home`);
  console.log(`  Watch: ${origin}/tv/watch?media=movie&id=550`);
  console.log("");
});

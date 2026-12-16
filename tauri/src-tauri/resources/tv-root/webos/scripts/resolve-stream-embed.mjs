/**
 * Resolve a playable HLS master playlist from a stream embed on the Mac.
 *
 * Why this exists: many LG webOS / TV Chromium builds cannot finish
 * anti-bot challenges or modern MSE/fMP4 players inside an iframe.
 * Desktop can iframe; TV often needs Mac-side Playwright → proxied HLS.
 *
 * Provider-specific bits live in profiles (origin, embed URL shape, servers).
 * The engine (Chromium, playlist sniffing, transcoding retry) is shared.
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright-core";
import {
  chromiumPrivacyArgs,
  playwrightProxyOption,
} from "./egress.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const webosDir = join(__dirname, "..");

/**
 * @typedef {object} StreamResolveProfile
 * @property {string} id
 * @property {string} label
 * @property {"anime"|"general"} [playContent] routing hint for multi-provider hosts
 * @property {string} origin
 * @property {(args: {
 *   media: string,
 *   id: number|string,
 *   season?: number,
 *   episode?: number,
 *   server?: string|null,
 *   audio?: string,
 *   subs?: string,
 *   title?: string,
 * }) => string} buildEmbedUrl
 * @property {(args: {
 *   media: string,
 *   id: number|string,
 *   season?: number,
 *   episode?: number,
 *   server?: string|null,
 *   audio?: string,
 *   subs?: string,
 *   title?: string,
 * }) => Promise<string>} [resolveEmbedUrl] async embed URL (e.g. provider API)
 * @property {Array<string|null>} [servers]
 * @property {"cdn"|"audio"} [serverMode] "audio" = Sub/Dub (no CDN rotation)
 * @property {string[]} [playerGlobals] window keys that may hold a live HLS URL
 * @property {string[]} [playSelectors] CSS selectors to nudge play
 * @property {string[]} [preferUrlSubstrings] boost playlist ranking
 * @property {string[]} [deprioritizeUrlSubstrings]
 * @property {(url: string) => number} [playlistRank]
 * @property {string} [messageOriginIncludes] substring match for postMessage origin
 * @property {string} [messagePrefix] e.g. provider event prefix
 * @property {string} [messageProtocol] optional embed host protocol id for MessageChannel
 * @property {string} [messageTargetOrigin] postMessage target (default "*")
 * @property {boolean} [useMessageChannel] connect via MessageChannel when true
 * @property {object} [messagePlayCommand] play command payload override
 * @property {object} [messageConnectCommand] connect payload override
 * @property {string} [iframeHost] origin used when embedMode is iframe / capture relay
 * @property {"iframe"|string} [embedMode]
 * @property {string} [captureFrameUrlIncludes] prefer this substring when finding capture <video>
 * @property {string} [iframeReferrerPolicy]
 * @property {number} [embedAutoHlsMs] TV embed→HLS fallback delay (0 = manual only)
 * @property {string} [introSkipApiBase] companion intro-skip upstream (optional)
 * @property {string} [serverStorageKey] localStorage key for preferred server
 */

/** Registered profiles (filled via registerStreamResolveProfile / loadPluginStreamResolveProfiles). */
export const STREAM_RESOLVE_PROFILES = {};

let pluginProfilesLoaded = false;

/**
 * Auto-load plugins/catalog/<id>/tv-resolve-profile.mjs (community providers).
 * Safe to call multiple times.
 */
export async function loadPluginStreamResolveProfiles(pluginsRoot) {
  if (pluginProfilesLoaded && Object.keys(STREAM_RESOLVE_PROFILES).length) {
    return listStreamResolveProfiles();
  }
  const { readdirSync } = await import("node:fs");
  const { join } = await import("node:path");
  const root = pluginsRoot;
  if (!root || !existsSync(root)) {
    pluginProfilesLoaded = true;
    return listStreamResolveProfiles();
  }
  for (const name of readdirSync(root, { withFileTypes: true })) {
    if (!name.isDirectory()) continue;
    const file = join(root, name.name, "tv-resolve-profile.mjs");
    if (!existsSync(file)) continue;
    try {
      const mod = await import(pathToFileURL(file).href);
      const profile = mod.default || mod.profile;
      if (profile) registerStreamResolveProfile(profile);
    } catch (err) {
      console.warn(`[stream-resolve] skip profile ${name.name}:`, err?.message || err);
    }
  }
  pluginProfilesLoaded = true;
  return listStreamResolveProfiles();
}

export function getDefaultStreamResolveProfileId() {
  const fromEnv = (process.env.TV_STREAM_PROFILE || "").trim();
  if (fromEnv && STREAM_RESOLVE_PROFILES[fromEnv]) return fromEnv;
  const ids = Object.keys(STREAM_RESOLVE_PROFILES);
  return ids[0] || null;
}

/**
 * Register or replace a resolve profile (community / extra providers).
 * @param {StreamResolveProfile} profile
 */
export function registerStreamResolveProfile(profile) {
  if (!profile?.id || typeof profile.buildEmbedUrl !== "function") {
    throw new Error("Stream resolve profile needs id + buildEmbedUrl");
  }
  if (!profile.origin) {
    throw new Error(`Stream resolve profile "${profile.id}" needs origin`);
  }
  STREAM_RESOLVE_PROFILES[profile.id] = profile;
}

export function getStreamResolveProfile(id) {
  return STREAM_RESOLVE_PROFILES[id] || null;
}

export function listStreamResolveProfiles() {
  return Object.values(STREAM_RESOLVE_PROFILES).map((p) => ({
    id: p.id,
    label: p.label || p.id,
    origin: p.origin,
  }));
}

function defaultPlaylistRank(url, profile) {
  const u = url.toLowerCase();
  let score = 0;
  const prefer = profile.preferUrlSubstrings || [];
  for (let i = 0; i < prefer.length; i++) {
    if (u.includes(prefer[i].toLowerCase())) {
      score += Math.max(50, 1000 - i * 100);
    }
  }
  if (u.includes(".m3u8") || u.includes("/m3u8")) score += 50;
  if (u.includes("/api/playlist/")) score += 80;
  if (u.includes("/hls/")) score += 40;
  const deprioritize = profile.deprioritizeUrlSubstrings || [];
  for (const tip of deprioritize) {
    if (u.includes(tip.toLowerCase())) score -= 80;
  }
  return score;
}

function playlistRank(url, profile) {
  if (typeof profile.playlistRank === "function") {
    return profile.playlistRank(url);
  }
  return defaultPlaylistRank(url, profile);
}

function looksLikePlaylist(url) {
  const u = url.toLowerCase();
  if (u.startsWith("blob:") || u.startsWith("data:")) return false;
  return (
    u.includes(".m3u8") ||
    u.includes("/m3u8?") ||
    u.includes("/m3u8&") ||
    u.endsWith("/m3u8") ||
    u.includes("/api/m3u8") ||
    u.includes("/api/playlist/") ||
    u.includes("/hls/") ||
    u.includes("/stream/m3u8")
  );
}

/** Some CDNs 404 when opened top-level; desktop works because it's an iframe. */
function needsIframeEmbed(_url, profile) {
  return profile?.embedMode === "iframe";
}

function iframeHostOrigin(profile, url) {
  const fromProfile =
    (typeof profile?.iframeHost === "string" && profile.iframeHost.trim()) ||
    (typeof profile?.origin === "string" && profile.origin.trim()) ||
    "";
  if (fromProfile) {
    try {
      return new URL(fromProfile).origin;
    } catch {
      /* fall through */
    }
  }
  try {
    return new URL(url).origin;
  } catch {
    return profile?.origin || "about:blank";
  }
}

function isValidPlaylistBody(text) {
  if (!text || typeof text !== "string") return false;
  const t = text.trim();
  if (!t.includes("#EXTM3U")) return false;
  // Common CDN stub while a node is still preparing the stream.
  if (/transcoding on node/i.test(t)) return false;
  return t.includes("#EXT-X-STREAM-INF") || t.includes("#EXTINF");
}

function isMasterPlaylist(text) {
  return Boolean(text && text.includes("#EXT-X-STREAM-INF"));
}

function playwrightCacheDir() {
  const fromEnv = process.env.PLAYWRIGHT_BROWSERS_PATH?.trim() || "";
  if (fromEnv && !fromEnv.includes("cursor-sandbox-cache")) return fromEnv;
  return join(homedir(), "Library/Caches/ms-playwright");
}

function isChromiumEnginePath(p) {
  if (!p) return false;
  const lower = String(p).toLowerCase();
  if (lower.includes("safari.app") || lower.endsWith("/safari")) return false;
  return true;
}

function chromiumVersionRank(name) {
  const m = String(name || "").match(/chromium(?:_headless_shell)?-(\d+)/i);
  return m ? Number(m[1]) : 0;
}

function preferredChromeMacPlatforms() {
  // Old chromium-1148 ships chrome-mac even on Apple Silicon; prefer arm64 builds.
  if (process.arch === "arm64") return ["chrome-mac-arm64", "chrome-mac"];
  return ["chrome-mac", "chrome-mac-arm64"];
}

function scanPlaywrightChromium(cacheDir) {
  if (!cacheDir || !existsSync(cacheDir)) return undefined;
  let entries = [];
  try {
    entries = readdirSync(cacheDir, { withFileTypes: true });
  } catch {
    return undefined;
  }
  const platforms = preferredChromeMacPlatforms();
  const appBins = [
    ["Google Chrome for Testing.app", "Google Chrome for Testing"],
    ["Chromium.app", "Chromium"],
    ["Chrome.app", "Google Chrome"],
  ];

  const versionDirs = entries
    .filter(
      (e) =>
        e.isDirectory() &&
        e.name.startsWith("chromium-") &&
        !e.name.includes("headless")
    )
    .map((e) => e.name)
    .sort((a, b) => chromiumVersionRank(b) - chromiumVersionRank(a));

  for (const name of versionDirs) {
    const dir = join(cacheDir, name);
    for (const platform of platforms) {
      const base = join(dir, platform);
      for (const [app, bin] of appBins) {
        const candidate = join(base, app, "Contents", "MacOS", bin);
        if (existsSync(candidate)) return candidate;
      }
      const headless = join(base, "headless_shell");
      if (existsSync(headless)) return headless;
    }
  }

  const headlessDirs = entries
    .filter((e) => e.isDirectory() && e.name.startsWith("chromium_headless_shell-"))
    .map((e) => e.name)
    .sort((a, b) => chromiumVersionRank(b) - chromiumVersionRank(a));
  for (const name of headlessDirs) {
    const dir = join(cacheDir, name);
    for (const platform of platforms) {
      const headless = join(dir, platform, "headless_shell");
      if (existsSync(headless)) return headless;
    }
  }
  return undefined;
}

/**
 * Browser used by Mac TV resolve.
 * Prefer Playwright’s bundled Chromium — never Dia/Chrome (intros / first-run).
 * Override with OXIDESYNC_TV_BROWSER, PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
 * or webos/data/config.local.json → "tvBrowser".
 */
function resolveChromiumPath() {
  const configured =
    process.env.OXIDESYNC_TV_BROWSER?.trim() ||
    process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?.trim() ||
    "";
  if (configured) {
    if (!existsSync(configured)) {
      console.warn(`[tv] configured browser missing: ${configured}`);
    } else if (!isChromiumEnginePath(configured)) {
      throw new Error(
        `Browser "${configured}" cannot run TV stream resolve (Safari/WebKit). In Oxidesync desktop open Settings → TV setup and set Stream browser to Default, then restart the TV proxy.`
      );
    } else {
      return configured;
    }
  }

  try {
    const cfgPath = join(webosDir, "data", "config.local.json");
    if (existsSync(cfgPath)) {
      const json = JSON.parse(readFileSync(cfgPath, "utf8"));
      const p =
        (typeof json.tvBrowser === "string" && json.tvBrowser.trim()) ||
        (typeof json.playwrightChromium === "string" &&
          json.playwrightChromium.trim()) ||
        "";
      if (p && existsSync(p)) {
        if (!isChromiumEnginePath(p)) {
          throw new Error(
            `config.local.json tvBrowser is not Chromium-compatible (${p}). Set Stream browser to Default in Settings → TV setup.`
          );
        }
        return p;
      }
    }
  } catch (err) {
    if (err && /cannot run TV stream resolve|not Chromium-compatible/i.test(String(err.message || err))) {
      throw err;
    }
    /* ignore bad config */
  }

  const cache = playwrightCacheDir();
  const scanned = scanPlaywrightChromium(cache);
  if (scanned) return scanned;

  try {
    const exec = chromium.executablePath();
    if (exec) {
      if (
        exec.includes("headless_shell") ||
        exec.includes("chromium_headless_shell")
      ) {
        const candidates = [
          exec
            .replace(
              /chromium_headless_shell-(\d+)\/chrome-mac(?:-arm64)?\/headless_shell/,
              "chromium-$1/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing"
            )
            .replace(
              /chromium_headless_shell-(\d+)\/chrome-mac\/headless_shell/,
              "chromium-$1/chrome-mac/Chromium.app/Contents/MacOS/Chromium"
            )
            .replace(
              "chrome-mac/headless_shell",
              "Chromium.app/Contents/MacOS/Chromium"
            ),
          exec
            .replace(/chromium_headless_shell-(\d+)/, "chromium-$1")
            .replace(/headless_shell$/, "Chromium.app/Contents/MacOS/Chromium"),
          exec,
        ];
        for (const candidate of candidates) {
          if (existsSync(candidate)) return candidate;
        }
      }
      if (existsSync(exec)) return exec;
    }
  } catch {
    /* ignore */
  }

  const chromiumApp =
    "/Applications/Chromium.app/Contents/MacOS/Chromium";
  if (existsSync(chromiumApp)) return chromiumApp;
  return undefined;
}

function missingBrowserError() {
  return (
    "No Chromium browser for TV stream resolve. In Oxidesync desktop: Settings → TV setup → Install Playwright Chromium, leave Stream browser on Default, then stop and start the TV proxy. (CLI: cd webos && npx playwright@1.49.1 install chromium)"
  );
}

async function fetchPlaylistText(page, playlistUrl, cookieHeader = "") {
  // Prefer Playwright's request API — page.evaluate(fetch) is CORS-bound to the
  // host origin, so third-party CDN playlists can look "invalid" after iframe sniff.
  try {
    const headers = { "Cache-Control": "no-store" };
    if (cookieHeader) headers.Cookie = cookieHeader;
    try {
      headers.Referer = page.url() || undefined;
    } catch {
      /* ignore */
    }
    const r = await page.request.get(playlistUrl, {
      headers,
      timeout: 12000,
      failOnStatusCode: false,
    });
    const text = await r.text();
    return { ok: r.ok(), status: r.status(), text };
  } catch {
    /* fall through to in-page fetch */
  }
  return page.evaluate(async (u) => {
    try {
      const r = await fetch(u, { credentials: "include", cache: "no-store" });
      const text = await r.text();
      return { ok: r.ok, status: r.status, text };
    } catch (e) {
      return { ok: false, status: 0, text: String(e) };
    }
  }, playlistUrl);
}

async function pickValidPlaylist(page, candidates, profile, cookieHeader = "") {
  const unique = [...new Set(candidates)].sort(
    (a, b) => playlistRank(b, profile) - playlistRank(a, profile)
  );
  let best = null;
  let bestScore = -Infinity;

  for (const candidate of unique) {
    const { ok, text } = await fetchPlaylistText(page, candidate, cookieHeader);
    if (!ok || !isValidPlaylistBody(text)) continue;
    const score =
      playlistRank(candidate, profile) + (isMasterPlaylist(text) ? 100 : 0);
    if (score > bestScore) {
      bestScore = score;
      best = { url: candidate, text, master: isMasterPlaylist(text) };
      // Strong host match + master playlist: good enough.
      if (best.master && playlistRank(candidate, profile) >= 900) break;
    }
  }
  return best;
}

function formatResolveServerLabel(server) {
  if (!server) return "Auto";
  const raw = String(server);
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

/**
 * Poll until a playable playlist appears. CDN hosts often return
 * 502 "transcoding on node …" for 10-40s before serving #EXTM3U.
 */
async function resolveWithServer({
  profile,
  media,
  id,
  season,
  episode,
  server,
  timeoutMs,
  executablePath,
  audio = "original",
  subs = "auto",
  title = "",
  embedUrl: embedUrlOverride = null,
  onProgress = null,
}) {
  const report = (stepTitle, detail) => {
    if (typeof onProgress !== "function") return;
    try {
      onProgress({ title: stepTitle, detail: detail || "" });
    } catch {
      /* ignore */
    }
  };
  const serverLabel = formatResolveServerLabel(server);
  const providerLabel = profile.label || profile.id;

  let url = embedUrlOverride || null;
  if (!url && typeof profile.resolveEmbedUrl === "function") {
    report(`Looking at ${serverLabel}…`, `${providerLabel} · fetching embed`);
    url = await profile.resolveEmbedUrl({
      media,
      id,
      season,
      episode,
      server,
      audio,
      subs,
      title,
    });
  }
  if (!url) {
    url = profile.buildEmbedUrl({
      media,
      id,
      season,
      episode,
      server,
      audio,
      subs,
      title,
    });
  }
  report(`Looking at ${serverLabel}…`, `${providerLabel} · opening player`);
  let browser;
  try {
    const privacyArgs = chromiumPrivacyArgs();
    const proxyOpt = playwrightProxyOption();
    browser = await chromium.launch({
      headless: true,
      executablePath,
      ...(proxyOpt ? { proxy: proxyOpt } : {}),
      args: [
        "--disable-dev-shm-usage",
        "--no-sandbox",
        "--disable-gpu",
        // Skip welcome / first-run / “what's new” (Dia & Chrome user apps).
        "--no-first-run",
        "--no-default-browser-check",
        "--disable-infobars",
        "--disable-features=TranslateUI,ChromeWhatsNewUI,PrivacySandboxSettings4",
        // Some provider fronts sit behind DDoS-Guard self-signed certs.
        "--ignore-certificate-errors",
        ...privacyArgs,
      ],
    });
  } catch (err) {
    const msg = String(err?.message || err);
    if (
      /Executable doesn't exist|Failed to launch|browserType\.launch|<launching>|hide-scrollbars|user-data-dir=\/var\/folders/i.test(
        msg
      )
    ) {
      console.warn(`[tv] stream browser launch failed: ${executablePath}`);
      console.warn(`[tv] ${msg.split("\n")[0]}`);
      throw new Error(
        "Mac stream browser failed to start. On the Mac that runs TV proxy: Oxidesync → Settings → TV setup → Install Playwright Chromium (Default), then stop and start TV proxy."
      );
    }
    throw err;
  }

  try {
    const useIframe = needsIframeEmbed(url, profile);
    const hostOrigin = iframeHostOrigin(profile, url);
    const context = await browser.newContext({
      ignoreHTTPSErrors: true,
      userAgent:
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      viewport: { width: 1280, height: 720 },
      // Match desktop: some CDNs only work framed under the plugin site origin.
      ...(useIframe ? { baseURL: hostOrigin.endsWith("/") ? hostOrigin : `${hostOrigin}/` } : {}),
    });
    const page = await context.newPage();

    /** @type {string[]} */
    const playlistUrls = [];
    let sawTranscoding = false;

    page.on("response", async (res) => {
      const u = res.url();
      if (!looksLikePlaylist(u)) return;
      playlistUrls.push(u);
      if (res.status() === 502) {
        sawTranscoding = true;
        return;
      }
      try {
        const text = await res.text();
        if (isValidPlaylistBody(text)) {
          page.emit("__oxidesync_playlist_ready", {
            url: u,
            text,
            master: isMasterPlaylist(text),
          });
        }
      } catch {
        /* ignore */
      }
    });

    let eager = null;
    page.on("__oxidesync_playlist_ready", (hit) => {
      if (
        !eager ||
        (hit.master &&
          playlistRank(hit.url, profile) >= playlistRank(eager.url, profile))
      ) {
        eager = hit;
      }
    });

    let gotoResponse = null;
    const embedFrameUrlIncludes = (() => {
      try {
        return new URL(url).hostname;
      } catch {
        return "embed";
      }
    })();

    try {
      if (useIframe) {
        const hostPath = "/__oxidesync_tv_embed";
        const hostUrl = new URL(hostPath, hostOrigin).toString();
        await page.route(`**${hostPath}`, async (route) => {
          const safeSrc = String(url).replace(/"/g, "&quot;");
          await route.fulfill({
            status: 200,
            contentType: "text/html; charset=utf-8",
            body: `<!doctype html><html><head><meta charset="utf-8"><title>OxideSolo embed host</title></head>
<body style="margin:0;background:#000">
<iframe id="ox-embed" src="${safeSrc}" style="width:100vw;height:100vh;border:0" allow="autoplay *; fullscreen *" allowfullscreen></iframe>
</body></html>`,
          });
        });
        gotoResponse = await page.goto(hostUrl, {
          waitUntil: "domcontentloaded",
          timeout: Math.min(timeoutMs, 45000),
        });
        // Wait briefly for the framed embed player to boot.
        await page.waitForTimeout(1500);
      } else {
        gotoResponse = await page.goto(url, {
          waitUntil: "domcontentloaded",
          timeout: Math.min(timeoutMs, 45000),
        });
      }
    } catch (err) {
      const msg = String(err?.message || err);
      if (/ERR_CERT|certificate|SSL/i.test(msg)) {
        return {
          ok: false,
          sawTranscoding: false,
          playlistUrls: [],
          embedUrl: url,
          reason: `${profile.label || profile.id} TLS/certificate error (self-signed front). Retry after proxy restart.`,
        };
      }
      throw err;
    }

    const readEmbedProbe = async () => {
      if (useIframe) {
        for (const frame of page.frames()) {
          if (!frame.url() || !frame.url().includes(embedFrameUrlIncludes)) continue;
          try {
            const title = String((await frame.title()) || "");
            const body = String(
              (await frame.evaluate(() => document.body?.innerText || "")) || ""
            ).slice(0, 1200);
            return { title, body, status: null };
          } catch {
            /* cross-origin race while loading */
          }
        }
        return { title: "", body: "", status: null };
      }
      const title = String((await page.title()) || "");
      const body = String(
        (await page.evaluate(() => document.body?.innerText || "")) || ""
      ).slice(0, 1200);
      return { title, body, status: gotoResponse?.status?.() ?? null };
    };

    // DDoS-Guard / dead embed pages never expose a playlist — fail fast.
    try {
      const probe = await readEmbedProbe();
      const blob = `${probe.title}\n${probe.body}`;
      const blocked =
        probe.status === 503 ||
        /ddos-guard|wrongip|service unavailable/i.test(blob);
      if (blocked) {
        return {
          ok: false,
          sawTranscoding: false,
          playlistUrls: [],
          embedUrl: url,
          reason: `${profile.label || profile.id} is blocked by DDoS-Guard (503). Their edge is rejecting this Mac IP right now — try again later.`,
        };
      }
      const deadEmbed =
        /404:\s*file not found/i.test(blob) ||
        (/file could not be found/i.test(blob) &&
          /copyright|deleted by the owner|removed due to/i.test(blob)) ||
        /404:\s*not found/i.test(probe.title);
      if (deadEmbed) {
        return {
          ok: false,
          sawTranscoding: false,
          playlistUrls: [],
          embedUrl: url,
          reason: `${profile.label || profile.id} embed is gone (404). TV will try another provider for playback only.`,
        };
      }
    } catch {
      /* ignore probe errors */
    }

    const selectors = profile.playSelectors?.length
      ? profile.playSelectors
      : ["button", "[role='button']", ".play", "#play", "video"];

    const nudgePlay = async () => {
      const targets = useIframe
        ? page.frames().filter((f) => f.url().includes(embedFrameUrlIncludes))
        : [page.mainFrame()];
      for (const frame of targets) {
        try {
          await frame.evaluate((sels) => {
            for (const sel of sels) {
              const el = document.querySelector(sel);
              if (el) {
                el.click();
                return;
              }
            }
            const video = document.querySelector("video");
            if (video) {
              try {
                video.muted = true;
                video.play?.();
              } catch {
                /* ignore */
              }
            }
          }, selectors);
        } catch {
          /* ignore */
        }
      }
      // Also click the host page overlay if any.
      try {
        await page.evaluate(() => {
          const f = document.getElementById("ox-embed");
          if (f) f.focus?.();
        });
      } catch {
        /* ignore */
      }
    };
    await nudgePlay();
    report(
      `Looking at ${serverLabel}…`,
      `${providerLabel} · waiting for stream`
    );

    const globals = profile.playerGlobals || [];
    const deadline = Date.now() + timeoutMs;
    let chosen = null;
    let lastProgressAt = 0;

    while (Date.now() < deadline) {
      if (eager && isValidPlaylistBody(eager.text)) {
        chosen = eager;
        break;
      }

      const now = Date.now();
      if (now - lastProgressAt > 2500) {
        lastProgressAt = now;
        report(
          `Looking at ${serverLabel}…`,
          sawTranscoding
            ? `${providerLabel} · still preparing stream`
            : `${providerLabel} · waiting for playlist`
        );
      }

      // Some embeds stash the HLS URL on a global without a ".m3u8" suffix.
      if (globals.length) {
        const frames = useIframe
          ? page.frames().filter((f) => f.url().includes(embedFrameUrlIncludes))
          : [page.mainFrame()];
        for (const frame of frames) {
          try {
            const liveUrl = await frame.evaluate((keys) => {
              for (const key of keys) {
                const hls = window[key];
                if (hls && (hls.url || hls.streamUrl || hls.src)) {
                  return hls.url || hls.streamUrl || hls.src;
                }
              }
              return null;
            }, globals);
            if (liveUrl && looksLikePlaylist(liveUrl)) {
              playlistUrls.push(liveUrl);
            }
          } catch {
            /* ignore */
          }
        }
      }

      const cookieUrlsEarly = [profile.origin, hostOrigin].filter(Boolean);
      const cookiesEarly = await context.cookies(cookieUrlsEarly);
      const cookieHeaderEarly = cookiesEarly
        .map((c) => `${c.name}=${c.value}`)
        .join("; ");
      chosen = await pickValidPlaylist(
        page,
        playlistUrls,
        profile,
        cookieHeaderEarly
      );
      if (chosen) break;

      await nudgePlay();
      await page.waitForTimeout(900);
    }

    if (!chosen) {
      return {
        ok: false,
        sawTranscoding,
        playlistUrls: [...new Set(playlistUrls)],
        embedUrl: url,
      };
    }

    const cookieUrls = [profile.origin, hostOrigin];
    try {
      cookieUrls.push(new URL(chosen.url).origin);
    } catch {
      /* ignore */
    }
    const cookies = await context.cookies(cookieUrls);
    const cookieHeader = cookies.map((c) => `${c.name}=${c.value}`).join("; ");

    return {
      ok: true,
      playlistUrl: chosen.url,
      cookieHeader,
      referer: url,
      embedUrl: url,
      profileId: profile.id,
    };
  } finally {
    await browser.close().catch(() => {});
  }
}

function resolveProfile(input) {
  if (!input) {
    const id = getDefaultStreamResolveProfileId();
    if (!id) {
      throw new Error(
        "No stream resolve profile loaded. Add plugins/catalog/<id>/tv-resolve-profile.mjs or pass profile."
      );
    }
    return STREAM_RESOLVE_PROFILES[id];
  }
  if (typeof input === "string") {
    const profile = getStreamResolveProfile(input);
    if (!profile) {
      throw new Error(
        `Unknown stream resolve profile "${input}". Known: ${Object.keys(STREAM_RESOLVE_PROFILES).join(", ") || "(none)"}`
      );
    }
    return profile;
  }
  if (typeof input === "object" && input.buildEmbedUrl) {
    return input;
  }
  throw new Error("profile must be a profile id string or StreamResolveProfile");
}

/**
 * Resolve HLS from a stream embed that TV Chromium cannot finish alone.
 *
 * @param {object} opts
 * @param {string|StreamResolveProfile} [opts.profile] defaults to TV_STREAM_PROFILE or first loaded plugin profile
 * @param {string} opts.media "movie" | "tv"
 * @param {number|string} opts.id
 * @param {number} [opts.season=1]
 * @param {number} [opts.episode=1]
 * @param {number} [opts.timeoutMs=45000]
 * @param {string} [opts.audio="original"]
 * @param {string} [opts.subs="auto"]
 * @param {string|null} [opts.preferredServer]
 * @param {string|null} [opts.embedUrl] skip buildEmbedUrl when already known
 * @param {string} [opts.title] display title (needed for AniList search plugins)
 * @param {(step: { title: string, detail?: string }) => void} [opts.onProgress]
 *   TV loading UI (mirrors desktop “Looking at …” server status)
 */
export async function resolveStreamEmbedPlaylist({
  profile: profileInput = null,
  media,
  id,
  season = 1,
  episode = 1,
  timeoutMs = 45000,
  audio = "original",
  subs = "auto",
  preferredServer = null,
  embedUrl = null,
  title = "",
  onProgress = null,
}) {
  const profile = resolveProfile(profileInput);
  const report = (stepTitle, detail) => {
    if (typeof onProgress !== "function") return;
    try {
      onProgress({
        title: stepTitle,
        detail: detail || "",
      });
    } catch {
      /* ignore UI callback errors */
    }
  };
  let executablePath;
  try {
    executablePath = resolveChromiumPath();
  } catch (err) {
    throw new Error(String(err?.message || err));
  }
  if (!executablePath) {
    throw new Error(missingBrowserError());
  }
  console.log(`[tv] resolve browser: ${executablePath}`);

  const servers = profile.servers?.length ? profile.servers : [null];
  const audioMode =
    profile.serverMode === "audio" ||
    (servers.length === 2 &&
      servers.includes("sub") &&
      servers.includes("dub"));
  const preferred =
    preferredServer && servers.includes(preferredServer)
      ? preferredServer
      : audioMode
        ? preferredServer === "dub" || audio === "dub"
          ? "dub"
          : "sub"
        : null;
  const providerLabel = profile.label || profile.id;

  /** @type {Array<{server: string|null, ms: number}>} */
  let attempts;
  if (embedUrl) {
    attempts = [{ server: null, ms: timeoutMs }];
  } else if (audioMode) {
    // Sub/Dub via iframe embed — needs a few seconds to expose master.m3u8.
    attempts = [
      {
        server: preferred || "sub",
        ms: Math.min(Math.max(14000, timeoutMs), 22000),
      },
    ];
  } else if (preferred) {
    attempts = [
      { server: preferred, ms: Math.max(28000, timeoutMs) },
      { server: null, ms: 14000 },
      ...servers
        .filter((s) => s && s !== preferred)
        .slice(0, 2)
        .map((server) => ({ server, ms: 10000 })),
    ];
  } else if (media === "tv") {
    const extras = servers.filter(Boolean).slice(0, 2);
    attempts = [
      { server: null, ms: Math.max(28000, timeoutMs) },
      ...extras.map((server) => ({ server, ms: 11000 })),
    ];
  } else {
    const extras = servers.filter(Boolean).slice(0, 2);
    attempts = [
      { server: null, ms: timeoutMs },
      ...extras.map((server) => ({ server, ms: 11000 })),
    ];
  }

  let lastFail = null;
  const allHosts = new Set();
  const label = profile.label || profile.id;

  for (const attempt of attempts) {
    const serverLabel = formatResolveServerLabel(attempt.server);
    if (audioMode) {
      report(
        `Looking at ${serverLabel}…`,
        `${providerLabel} · matching desktop audio`
      );
    } else if (attempt.server) {
      report(
        `Looking at ${serverLabel}…`,
        `${providerLabel} · same as desktop`
      );
    } else {
      report(
        preferred ? "Looking for another server…" : "Looking for a server…",
        `${providerLabel} · Auto`
      );
    }
    const result = await resolveWithServer({
      profile,
      media,
      id,
      season,
      episode,
      server: attempt.server,
      timeoutMs: attempt.ms,
      executablePath,
      audio,
      subs,
      title,
      embedUrl: embedUrl || null,
      onProgress: (step) => {
        if (!step || !step.title) return;
        report(step.title, step.detail || `${providerLabel} · ${serverLabel}`);
      },
    });
    if (result.ok) {
      report("Stream found", `${providerLabel} · ${serverLabel}`);
      return {
        playlistUrl: result.playlistUrl,
        cookieHeader: result.cookieHeader,
        referer: result.referer,
        embedUrl: result.embedUrl,
        profileId: profile.id,
      };
    }
    lastFail = result;
    for (const u of result.playlistUrls || []) {
      try {
        allHosts.add(new URL(u).host);
      } catch {
        /* ignore */
      }
    }
    if ((result.playlistUrls || []).length === 0 && attempt.server === null) {
      break;
    }
    // One embed URL: no server rotation to try.
    if (embedUrl) break;
  }

  const hosts = [...allHosts];
  if (lastFail?.reason) throw new Error(lastFail.reason);
  throw new Error(
    lastFail?.sawTranscoding
      ? `${label} source still transcoding (no playable playlist yet; seen: ${hosts.join(", ") || "none"})`
      : `${label} embed did not expose a valid playlist in time (hosts: ${hosts.join(", ") || "none"})`
  );
}

const isCli =
  process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url;
if (isCli) {
  // Usage:
  //   node resolve-stream-embed.mjs [profileId] movie 550
  //   node resolve-stream-embed.mjs [profileId] tv 1396 1 1
  const { dirname, join } = await import("node:path");
  const pluginsRoot = join(dirname(fileURLToPath(import.meta.url)), "../../plugins/catalog");
  await loadPluginStreamResolveProfiles(pluginsRoot);

  const args = process.argv.slice(2);
  let profileId = getDefaultStreamResolveProfileId();
  let media;
  let id;
  let season = 1;
  let episode = 1;

  if (args[0] && STREAM_RESOLVE_PROFILES[args[0]]) {
    profileId = args[0];
    media = args[1] || "movie";
    id = args[2] || "550";
    season = Number(args[3] || 1);
    episode = Number(args[4] || 1);
  } else {
    media = args[0] || "movie";
    id = args[1] || "550";
    season = Number(args[2] || 1);
    episode = Number(args[3] || 1);
  }

  if (!profileId) {
    console.error("No stream resolve profiles found under plugins/catalog/*/tv-resolve-profile.mjs");
    process.exit(1);
  }

  resolveStreamEmbedPlaylist({
    profile: profileId,
    media,
    id: Number(id),
    season,
    episode,
  })
    .then((r) => {
      console.log(JSON.stringify(r, null, 2));
      process.exit(0);
    })
    .catch((e) => {
      console.error(e);
      process.exit(1);
    });
}

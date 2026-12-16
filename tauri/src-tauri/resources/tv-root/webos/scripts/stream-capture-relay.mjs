/**
 * Mac-side stream capture relay for LG TV.
 *
 * Some embeds encrypt HLS (sniff fails) and paint a black iframe on webOS.
 * Desktop can run the provider player; here the Mac opens the embed in
 * Playwright, captureStream()s the playing <video>, and MediaRecorder emits
 * WebM for the TV to play via MSE.
 *
 * Origin / baseURL come from the caller (active stream profile), not a fixed host.
 */
import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import { randomBytes } from "node:crypto";
import {
  chromiumPrivacyArgs,
  playwrightProxyOption,
} from "./egress.mjs";

const require = createRequire(import.meta.url);
const { chromium } = require("../node_modules/playwright-core");

/** @typedef {{
 *  id: string,
 *  embedUrl: string,
 *  status: 'starting'|'playing'|'error'|'stopped',
 *  error?: string,
 *  mime?: string,
 *  browser?: import('playwright-core').Browser,
 *  context?: import('playwright-core').BrowserContext,
 *  page?: import('playwright-core').Page,
 *  chunks: Buffer[],
 *  waiters: Array<(chunk: Buffer|null) => void>,
 *  startedAt: number,
 * }} StreamCaptureSession */

/** @type {Map<string, StreamCaptureSession>} */
const sessions = new Map();

function playwrightCacheDir() {
  const fromEnv = process.env.PLAYWRIGHT_BROWSERS_PATH?.trim() || "";
  if (fromEnv && !fromEnv.includes("cursor-sandbox-cache")) return fromEnv;
  return join(homedir(), "Library/Caches/ms-playwright");
}

function findPlaywrightChromium() {
  const cache = playwrightCacheDir();
  if (!existsSync(cache)) return undefined;
  let entries = [];
  try {
    entries = readdirSync(cache, { withFileTypes: true });
  } catch {
    return undefined;
  }
  const platforms = ["chrome-mac-arm64", "chrome-mac"];
  const appBins = [
    ["Google Chrome for Testing.app", "Google Chrome for Testing"],
    ["Chromium.app", "Chromium"],
  ];
  const versions = entries
    .filter(
      (e) =>
        e.isDirectory() &&
        e.name.startsWith("chromium-") &&
        !e.name.includes("headless")
    )
    .map((e) => e.name)
    .sort()
    .reverse();
  for (const name of versions) {
    for (const platform of platforms) {
      for (const [app, bin] of appBins) {
        const candidate = join(
          cache,
          name,
          platform,
          app,
          "Contents",
          "MacOS",
          bin
        );
        if (existsSync(candidate)) return candidate;
      }
    }
  }
  try {
    const exec = chromium.executablePath();
    if (exec && existsSync(exec)) return exec;
  } catch {
    /* ignore */
  }
  return undefined;
}

function newSessionId() {
  return randomBytes(8).toString("hex");
}

function pushChunk(session, chunk) {
  session.chunks.push(chunk);
  // Keep a modest buffer for late joiners (init + recent clusters).
  if (session.chunks.length > 80) {
    session.chunks.splice(1, session.chunks.length - 80);
  }
  const waiters = session.waiters.splice(0, session.waiters.length);
  for (const w of waiters) w(chunk);
}

function endStream(session) {
  const waiters = session.waiters.splice(0, session.waiters.length);
  for (const w of waiters) w(null);
}

function normalizeOrigin(raw, embedUrl) {
  const candidate = String(raw || "").trim();
  if (candidate) {
    try {
      return new URL(candidate).origin;
    } catch {
      /* fall through */
    }
  }
  try {
    return new URL(embedUrl).origin;
  } catch {
    return "";
  }
}

/**
 * Prefer frames matching needle; else any subframe (or main) with a painting video.
 * @param {import('playwright-core').Page} page
 * @param {string} [needle]
 */
async function findCaptureFrame(page, needle) {
  const frames = page.frames();
  const ordered = needle
    ? [
        ...frames.filter((f) => {
          try {
            return String(f.url() || "").includes(needle);
          } catch {
            return false;
          }
        }),
        ...frames.filter((f) => {
          try {
            return !String(f.url() || "").includes(needle);
          } catch {
            return true;
          }
        }),
      ]
    : frames;

  for (const frame of ordered) {
    const st = await frame
      .evaluate(() => {
        const v = document.querySelector("video");
        if (!v) return null;
        if (v.paused) v.play?.().catch?.(() => {});
        return {
          w: v.videoWidth || 0,
          t: v.currentTime || 0,
          paused: v.paused,
        };
      })
      .catch(() => null);
    if (st && st.w > 0 && st.t > 0.2) return frame;
  }
  return null;
}

export function getCaptureRelaySession(id) {
  return sessions.get(id) || null;
}

export async function stopCaptureRelay(id) {
  const session = sessions.get(id);
  if (!session) return;
  session.status = "stopped";
  endStream(session);
  try {
    await session.context?.close();
  } catch {
    /* ignore */
  }
  try {
    await session.browser?.close();
  } catch {
    /* ignore */
  }
  sessions.delete(id);
}

/**
 * Start Mac embed playback + WebM capture.
 * @param {{
 *   embedUrl: string,
 *   origin?: string,
 *   captureFrameUrlIncludes?: string,
 * }} opts
 */
export async function startCaptureRelay({
  embedUrl,
  origin,
  captureFrameUrlIncludes,
}) {
  const id = newSessionId();
  /** @type {StreamCaptureSession} */
  const session = {
    id,
    embedUrl,
    status: "starting",
    chunks: [],
    waiters: [],
    startedAt: Date.now(),
  };
  sessions.set(id, session);

  const executablePath = findPlaywrightChromium();
  if (!executablePath) {
    session.status = "error";
    session.error = "Playwright Chromium missing";
    return session;
  }

  const hostOrigin = normalizeOrigin(origin, embedUrl);
  const frameNeedle = String(captureFrameUrlIncludes || "").trim();

  (async () => {
    try {
      const privacyArgs = chromiumPrivacyArgs();
      const proxyOpt = playwrightProxyOption();
      const browser = await chromium.launch({
        headless: true,
        executablePath,
        ...(proxyOpt ? { proxy: proxyOpt } : {}),
        args: [
          "--disable-dev-shm-usage",
          "--no-sandbox",
          "--autoplay-policy=no-user-gesture-required",
          "--ignore-certificate-errors",
          "--no-first-run",
          ...privacyArgs,
        ],
      });
      session.browser = browser;
      const context = await browser.newContext({
        ignoreHTTPSErrors: true,
        userAgent:
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        viewport: { width: 1280, height: 720 },
        ...(hostOrigin
          ? { baseURL: hostOrigin.endsWith("/") ? hostOrigin : `${hostOrigin}/` }
          : {}),
      });
      session.context = context;
      const page = await context.newPage();
      session.page = page;

      const hostPath = "/__oxidesync_capture_relay";
      const hostHtml = (() => {
        const safe = String(embedUrl).replace(/"/g, "&quot;");
        return `<!doctype html><html><head><meta charset="utf-8"><title>capture relay</title></head>
<body style="margin:0;background:#000">
<iframe id="f" src="${safe}" style="width:100vw;height:100vh;border:0" allow="autoplay *; fullscreen *" allowfullscreen></iframe>
</body></html>`;
      })();

      if (hostOrigin) {
        await page.route(`**${hostPath}`, async (route) => {
          await route.fulfill({
            status: 200,
            contentType: "text/html; charset=utf-8",
            body: hostHtml,
          });
        });
        await page.goto(new URL(hostPath, hostOrigin).toString(), {
          waitUntil: "domcontentloaded",
          timeout: 45000,
        });
      } else {
        // No profile origin — host via setContent (embed-only CDNs may still fail).
        await page.setContent(hostHtml, { waitUntil: "domcontentloaded" });
      }

      // Wait until embed video is actually painting.
      let readyFrame = null;
      for (let i = 0; i < 60; i++) {
        if (session.status === "stopped") return;
        readyFrame = await findCaptureFrame(page, frameNeedle);
        if (readyFrame) break;
        await page.waitForTimeout(500);
      }
      if (!readyFrame) {
        session.status = "error";
        session.error = "Capture player did not start on Mac";
        endStream(session);
        return;
      }

      // Bridge MediaRecorder chunks out of the embed frame via exposed binding.
      await page.exposeBinding("oxCaptureChunk", (_source, payload) => {
        if (session.status === "stopped") return;
        try {
          const buf = Buffer.from(String(payload.b64 || ""), "base64");
          if (!buf.length) return;
          if (payload.mime && !session.mime) session.mime = String(payload.mime);
          if (session.status === "starting") session.status = "playing";
          pushChunk(session, buf);
        } catch {
          /* ignore */
        }
      });
      await page.exposeBinding("oxCaptureError", (_source, message) => {
        session.status = "error";
        session.error = String(message || "relay error");
        endStream(session);
      });

      const frame =
        (await findCaptureFrame(page, frameNeedle)) || readyFrame;
      if (!frame) {
        session.status = "error";
        session.error = "Capture frame missing";
        endStream(session);
        return;
      }

      await frame.evaluate(async () => {
        const v = document.querySelector("video");
        if (!v || typeof v.captureStream !== "function") {
          await window.oxCaptureError("captureStream unavailable");
          return;
        }
        try {
          v.muted = false;
          await v.play();
        } catch {
          /* autoplay may still work muted */
          try {
            v.muted = true;
            await v.play();
          } catch {
            /* ignore */
          }
        }
        const stream = v.captureStream();
        const mime = MediaRecorder.isTypeSupported("video/webm;codecs=vp8,opus")
          ? "video/webm;codecs=vp8,opus"
          : MediaRecorder.isTypeSupported("video/webm;codecs=vp9,opus")
            ? "video/webm;codecs=vp9,opus"
            : "video/webm";
        const rec = new MediaRecorder(stream, {
          mimeType: mime,
          videoBitsPerSecond: 2_800_000,
          audioBitsPerSecond: 128_000,
        });
        rec.ondataavailable = async (ev) => {
          if (!ev.data || !ev.data.size) return;
          const buf = await ev.data.arrayBuffer();
          const bytes = new Uint8Array(buf);
          let binary = "";
          const step = 0x8000;
          for (let i = 0; i < bytes.length; i += step) {
            binary += String.fromCharCode.apply(
              null,
              bytes.subarray(i, i + step)
            );
          }
          await window.oxCaptureChunk({ mime, b64: btoa(binary) });
        };
        rec.onerror = () => window.oxCaptureError("MediaRecorder error");
        rec.start(1000);
        // Keep playing; parent closes browser when session ends.
        // status → playing only when first oxCaptureChunk arrives (mime set).
        window.__oxCaptureRecorder = rec;
      });

      console.log(`[stream-capture] session ${id} recorder armed ${embedUrl}`);
    } catch (err) {
      session.status = "error";
      session.error = err?.message || String(err);
      endStream(session);
      console.warn(`[stream-capture] session ${id} failed:`, session.error);
    }
  })();

  return session;
}

/**
 * Async generator of WebM buffers for an HTTP chunked response.
 * @param {string} id
 */
export async function* readCaptureRelayChunks(id) {
  const session = sessions.get(id);
  if (!session) return;
  let index = 0;
  // Wait until first chunk or error.
  while (session.status === "starting" && session.chunks.length === 0) {
    await new Promise((r) => setTimeout(r, 200));
    if (Date.now() - session.startedAt > 90000) {
      session.status = "error";
      session.error = "Timed out starting capture relay";
      break;
    }
  }
  if (session.status === "error") return;

  while (true) {
    const current = sessions.get(id);
    if (!current || current.status === "stopped" || current.status === "error") {
      break;
    }
    if (index < current.chunks.length) {
      yield current.chunks[index++];
      continue;
    }
    const chunk = await new Promise((resolve) => {
      current.waiters.push(resolve);
      // Heartbeat timeout so generators can exit if session dies quietly.
      setTimeout(() => resolve(undefined), 15000);
    });
    if (chunk === null) break;
    if (chunk === undefined) {
      if (!sessions.has(id) || sessions.get(id)?.status !== "playing") break;
      continue;
    }
    // waiter delivered a new chunk — sync index from buffer end-1 if needed
    if (index < current.chunks.length) {
      yield current.chunks[index++];
    } else {
      yield chunk;
      index = current.chunks.length;
    }
  }
}

export function captureRelayPlayerHtml({
  title,
  sessionId,
  backHref,
  hlsFallbackHref,
}) {
  const safeTitle = String(title || "Stream").replace(/</g, "&lt;");
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
  <title>${safeTitle}</title>
  <style>
    * { box-sizing: border-box; }
    html, body { margin:0; padding:0; width:100%; height:100%; background:#000; color:#fff;
      font-family: system-ui, -apple-system, sans-serif; overflow:hidden; }
    video { position:fixed; inset:0; width:100vw; height:100vh; background:#000; object-fit:contain; }
    #veil { position:fixed; inset:0; z-index:5; display:flex; flex-direction:column; align-items:center;
      justify-content:center; background:#000; text-align:center; padding:4vh; }
    #veil.is-gone { opacity:0; pointer-events:none; transition: opacity .25s ease; }
    .spin { width:5vh; height:5vh; margin:0 auto 2vh; border:.45vh solid rgba(255,255,255,.2);
      border-top-color:#fff; border-radius:50%; animation:spin .9s linear infinite; }
    @keyframes spin { to { transform: rotate(360deg); } }
    .title { font-size:3.4vh; font-weight:600; margin:0; }
    .muted { margin-top:1.2vh; font-size:2vh; opacity:.65; max-width:70vw; }
    #back { position:fixed; top:2.2vh; left:2.2vw; z-index:10; width:5.2vh; height:5.2vh; padding:0;
      display:inline-flex; align-items:center; justify-content:center; border-radius:50%;
      background:rgba(0,0,0,.55); border:1px solid rgba(255,255,255,.18); color:#fff; text-decoration:none; }
    #back svg { width:2.8vh; height:2.8vh; display:block; pointer-events:none; }
    #back:focus, #back.is-tv-focused { outline:none; background:rgba(255,255,255,.14);
      box-shadow:0 0 0 .35vh #000, 0 0 0 .7vh #fff; }
    #fallback { position:fixed; right:2.2vw; bottom:2.8vh; z-index:10; padding:1.1vh 1.8vw; border-radius:999px;
      background:rgba(255,255,255,.12); border:1px solid rgba(255,255,255,.22); color:#fff; text-decoration:none;
      font-size:1.9vh; }
  </style>
</head>
<body>
  <a id="back" href="${backHref}" aria-label="Home" title="Home"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg></a>
  <a id="fallback" href="${hlsFallbackHref}">Other stream</a>
  <div id="veil">
    <div class="spin" aria-hidden="true"></div>
    <p class="title" id="veilTitle">Starting capture on Mac…</p>
    <p class="muted" id="veilMuted">Mac plays the embed; TV receives the stream</p>
  </div>
  <video id="v" playsinline webkit-playsinline autoplay></video>
  <script>
    (function () {
      var sid = ${JSON.stringify(sessionId)};
      var video = document.getElementById("v");
      var veil = document.getElementById("veil");
      var veilTitle = document.getElementById("veilTitle");
      var veilMuted = document.getElementById("veilMuted");
      var mime = 'video/webm;codecs=vp8,opus';
      var sb = null;
      var queue = [];
      var updating = false;

      function hideVeil() { veil.classList.add("is-gone"); }
      function fail(msg) {
        veil.classList.remove("is-gone");
        veilTitle.textContent = "Could not play";
        veilMuted.textContent = msg || "Try Other stream";
      }

      function pump() {
        if (!sb || updating) return;
        if (!queue.length) return;
        if (sb.updating) return;
        updating = true;
        var chunk = queue.shift();
        try {
          sb.appendBuffer(chunk);
        } catch (e) {
          updating = false;
          fail("Media append failed on TV");
          return;
        }
      }

      function onUpdateEnd() {
        updating = false;
        if (video.paused) video.play().catch(function () {});
        if (video.videoWidth > 0) hideVeil();
        pump();
      }

      function startMse() {
        if (!window.MediaSource) {
          // Progressive fallback: some webOS builds can play chunked webm as src.
          video.src = "/tv/capture/stream?sid=" + encodeURIComponent(sid);
          video.addEventListener("loadeddata", hideVeil);
          video.play().catch(function () {});
          return;
        }
        var ms = new MediaSource();
        video.src = URL.createObjectURL(ms);
        ms.addEventListener("sourceopen", function () {
          try {
            sb = ms.addSourceBuffer(mime);
          } catch (e1) {
            try {
              mime = "video/webm;codecs=vp9,opus";
              sb = ms.addSourceBuffer(mime);
            } catch (e2) {
              try {
                mime = "video/webm";
                sb = ms.addSourceBuffer(mime);
              } catch (e3) {
                fail("This TV cannot play Mac WebM — use Other stream");
                return;
              }
            }
          }
          sb.addEventListener("updateend", onUpdateEnd);
          pull();
        });
      }

      function pull() {
        fetch("/tv/capture/stream?sid=" + encodeURIComponent(sid), { cache: "no-store" })
          .then(function (res) {
            if (!res.ok) throw new Error("Relay HTTP " + res.status);
            if (!res.body || !res.body.getReader) {
              // No streams API — progressive src fallback.
              video.src = "/tv/capture/stream?sid=" + encodeURIComponent(sid);
              video.addEventListener("loadeddata", hideVeil);
              return null;
            }
            var reader = res.body.getReader();
            function read() {
              return reader.read().then(function (result) {
                if (result.done) return;
                if (result.value && result.value.byteLength) {
                  var copy = result.value.buffer.slice(
                    result.value.byteOffset,
                    result.value.byteOffset + result.value.byteLength
                  );
                  queue.push(copy);
                  pump();
                }
                return read();
              });
            }
            return read();
          })
          .catch(function (err) {
            fail(err && err.message ? err.message : String(err));
          });
      }

      // Poll session until Mac capture is ready, then start MSE.
      var tries = 0;
      (function waitReady() {
        fetch("/tv/capture/status?sid=" + encodeURIComponent(sid), { cache: "no-store" })
          .then(function (r) { return r.json(); })
          .then(function (st) {
            if (st && st.mime) mime = st.mime;
            if (st && st.status === "playing") {
              veilMuted.textContent = "Receiving Mac stream…";
              startMse();
              return;
            }
            if (st && st.status === "error") {
              fail(st.error || "Mac capture relay failed");
              return;
            }
            tries += 1;
            if (tries > 90) {
              fail("Timed out waiting for Mac capture");
              return;
            }
            veilMuted.textContent = "Mac is opening the embed… (" + tries + ")";
            setTimeout(waitReady, 1000);
          })
          .catch(function () { setTimeout(waitReady, 1000); });
      })();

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
          try {
            navigator.sendBeacon(
              "/tv/capture/stop?sid=" + encodeURIComponent(sid)
            );
          } catch (err) {}
          window.location.href = goBack;
        }
      }, true);
      window.addEventListener("pagehide", function () {
        try {
          navigator.sendBeacon(
            "/tv/capture/stop?sid=" + encodeURIComponent(sid)
          );
        } catch (err) {}
      });
    })();
  </script>
</body>
</html>`;
}

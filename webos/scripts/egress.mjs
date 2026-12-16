/**
 * Shared TV egress privacy helpers.
 * Optional SOCKS/HTTP proxy for Playwright + Node media fetches.
 * Config: webos/data/config.local.json → egressProxy / privacyEgress
 * Env: OXIDESYNC_EGRESS_PROXY, OXIDESYNC_PRIVACY_EGRESS
 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Agent, ProxyAgent, fetch as undiciFetch } from "undici";

const __dirname = dirname(fileURLToPath(import.meta.url));
const webosDir = join(__dirname, "..");

/** @type {{ proxy: string|null, privacy: boolean }|null} */
let cached = null;
let cachedAt = 0;
const CACHE_MS = 2000;

/** @type {import('undici').Dispatcher|null|undefined} */
let dispatcherCache;
/** @type {string|null|undefined} */
let dispatcherKey;

function readConfigFile() {
  const cfgPath = join(webosDir, "data", "config.local.json");
  if (!existsSync(cfgPath)) return {};
  try {
    return JSON.parse(readFileSync(cfgPath, "utf8"));
  } catch {
    return {};
  }
}

/**
 * @returns {{ proxy: string|null, privacy: boolean }}
 */
export function loadEgressConfig() {
  const now = Date.now();
  if (cached && now - cachedAt < CACHE_MS) return cached;

  const envProxy = (process.env.OXIDESYNC_EGRESS_PROXY || "").trim();
  const json = readConfigFile();
  const fileProxy =
    typeof json.egressProxy === "string" ? json.egressProxy.trim() : "";
  const proxy = envProxy || fileProxy || null;

  const envPrivacy = (process.env.OXIDESYNC_PRIVACY_EGRESS || "").trim();
  let privacy = false;
  if (envPrivacy === "1" || /^true$/i.test(envPrivacy)) privacy = true;
  else if (envPrivacy === "0" || /^false$/i.test(envPrivacy)) privacy = false;
  else privacy = Boolean(json.privacyEgress);

  cached = { proxy, privacy };
  cachedAt = now;
  return cached;
}

/** Invalidate cached config (after Settings writes). */
export function clearEgressCache() {
  cached = null;
  cachedAt = 0;
  dispatcherCache = undefined;
  dispatcherKey = undefined;
}

/**
 * Playwright `launch({ proxy })` option when egress is configured.
 * @returns {{ server: string }|undefined}
 */
export function playwrightProxyOption() {
  const { proxy } = loadEgressConfig();
  if (!proxy) return undefined;
  return { server: proxy };
}

/**
 * Extra Chromium args for privacy egress (safe to merge into launch args).
 * @returns {string[]}
 */
export function chromiumPrivacyArgs() {
  const { privacy } = loadEgressConfig();
  const args = ["--disable-blink-features=AutomationControlled"];
  if (privacy) {
    // Prefer proxy path for WebRTC; block non-proxied UDP that leaks LAN IP.
    args.push(
      "--force-webrtc-ip-handling-policy=disable_non_proxied_udp",
      "--enforce-webrtc-ip-permission-check"
    );
  }
  return args;
}

function isSocksProxy(url) {
  return /^socks/i.test(url);
}

/**
 * Build an undici Dispatcher for HTTP(S) or SOCKS egress.
 * @param {string} proxyUrl
 * @returns {Promise<import('undici').Dispatcher>}
 */
async function createDispatcher(proxyUrl) {
  if (!isSocksProxy(proxyUrl)) {
    return new ProxyAgent(proxyUrl);
  }

  let SocksClient;
  try {
    ({ SocksClient } = await import("socks"));
  } catch (err) {
    throw new Error(
      `SOCKS egress requires the "socks" package in webos/ (npm install). ${err?.message || err}`
    );
  }

  const u = new URL(proxyUrl);
  const type = /socks4/i.test(u.protocol) ? 4 : 5;
  const proxy = {
    host: u.hostname,
    port: Number(u.port || (type === 4 ? 1080 : 1080)),
    type,
  };
  if (u.username) {
    proxy.userId = decodeURIComponent(u.username);
    proxy.password = decodeURIComponent(u.password || "");
  }

  return new Agent({
    connect: (opts, callback) => {
      const destination = {
        host: opts.hostname || opts.host,
        port: opts.port,
      };
      SocksClient.createConnection({
        proxy,
        command: "connect",
        destination,
      })
        .then(({ socket }) => {
          callback(null, socket);
        })
        .catch((err) => callback(err, null));
    },
  });
}

/**
 * @returns {Promise<import('undici').Dispatcher|undefined>}
 */
async function getEgressDispatcher() {
  const { proxy } = loadEgressConfig();
  if (!proxy) {
    dispatcherCache = undefined;
    dispatcherKey = null;
    return undefined;
  }
  if (dispatcherKey === proxy && dispatcherCache) return dispatcherCache;
  dispatcherCache = await createDispatcher(proxy);
  dispatcherKey = proxy;
  return dispatcherCache;
}

/**
 * fetch() that routes through the configured egress proxy when set.
 * Falls back to global fetch when no proxy.
 * @param {string|URL} url
 * @param {RequestInit & { dispatcher?: import('undici').Dispatcher }} [init]
 */
export async function egressFetch(url, init = {}) {
  const dispatcher = await getEgressDispatcher();
  if (!dispatcher) {
    return fetch(url, init);
  }
  const { dispatcher: _ignored, ...rest } = init;
  return undiciFetch(url, { ...rest, dispatcher });
}

/**
 * True when a Referer/Origin looks like OxideSync LAN / localhost (must not leak upstream).
 * @param {string} value
 */
export function isOxideSyncLocalOrigin(value) {
  if (!value || typeof value !== "string") return false;
  try {
    const u = new URL(value);
    const host = u.hostname.toLowerCase();
    if (
      host === "localhost" ||
      host === "127.0.0.1" ||
      host === "0.0.0.0" ||
      host === "::1" ||
      host.endsWith(".local")
    ) {
      return true;
    }
    // RFC1918
    if (/^10\./.test(host)) return true;
    if (/^192\.168\./.test(host)) return true;
    if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(host)) return true;
    return false;
  } catch {
    return /oxidesync|127\.0\.0\.1|localhost|:3005\b/i.test(value);
  }
}

/**
 * Drop LAN / OxideSync origins from Referer candidates.
 * @param {string} value
 * @param {string} [fallback]
 */
export function sanitizeUpstreamReferer(value, fallback = "") {
  if (!value) return fallback;
  if (isOxideSyncLocalOrigin(value)) return fallback;
  return value;
}

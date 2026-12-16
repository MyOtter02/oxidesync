import { apiUrl } from "@/lib/backend";
import { apiFetch } from "@/lib/ngrok";

const DEFAULT_TV_PROXY_PORT = 3005;
const DEVICES_KEY = "oxidesync_devices_v1";
const STORE_KEY = "oxidesync_mac_origin_v1";

/** Resolve Mac TV proxy origin (:3005) for LAN sync / remote. */
export function bakedTvOrigin(): string {
  return (process.env.NEXT_PUBLIC_TV_ORIGIN || "").replace(/\/$/, "");
}

/** Origin saved by the TV Add device keypad launcher. */
export function storedTvMacOrigin(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(DEVICES_KEY);
    if (raw) {
      const list = JSON.parse(raw) as unknown;
      if (Array.isArray(list)) {
        for (const item of list) {
          const origin = String(item || "")
            .trim()
            .replace(/\/$/, "");
          if (/^https?:\/\//i.test(origin)) return origin;
        }
      }
    }
    const legacy = (localStorage.getItem(STORE_KEY) || "")
      .trim()
      .replace(/\/$/, "");
    if (/^https?:\/\//i.test(legacy)) return legacy;
  } catch {
    /* ignore */
  }
  return null;
}

function isDesktopLoopbackHost(): boolean {
  if (typeof window === "undefined") return false;
  const h = window.location.hostname;
  return h === "localhost" || h === "127.0.0.1";
}

/** Local serve-tv on the same Mac as the desktop app. */
export function desktopLoopbackTvOrigin(port = DEFAULT_TV_PROXY_PORT): string {
  return `http://127.0.0.1:${port}`;
}

/**
 * Backend status.lan_ip often picks a VPN iface (e.g. 172.16.x) that fetch
 * cannot reach. On the desktop app, always talk to serve-tv via loopback.
 */
function originForCaller(origin: string | null, port = DEFAULT_TV_PROXY_PORT): string | null {
  if (isDesktopLoopbackHost()) {
    return desktopLoopbackTvOrigin(port);
  }
  return origin;
}

export function tvProxyOriginSync(): string | null {
  if (typeof window === "undefined") return null;
  const baked = bakedTvOrigin();
  const stored = storedTvMacOrigin();

  // Packaged webOS file://: prefer Add device keypad origin, then build-time bake.
  if (window.location.protocol === "file:") return stored || baked || null;

  // Already on the Mac serve-tv host.
  if (
    (window.location.protocol === "http:" ||
      window.location.protocol === "https:") &&
    (window.location.port === String(DEFAULT_TV_PROXY_PORT) ||
      new RegExp(`:(${DEFAULT_TV_PROXY_PORT})$`).test(window.location.host))
  ) {
    return window.location.origin;
  }

  // Desktop Tauri/dev UI on :8080 — never use VPN lan_ip for sync.
  if (isDesktopLoopbackHost()) {
    return desktopLoopbackTvOrigin();
  }

  // Prefer build-time origin when present (TV static export).
  if (baked) return baked;

  return null;
}

let cachedStatusOrigin: string | null | undefined;

/** Drop a bad cached origin so the next call can recover (e.g. after VPN change). */
export function clearTvProxyOriginCache() {
  cachedStatusOrigin = undefined;
}

/** Prefer baked/same-origin/loopback; fall back to desktop backend tv-proxy status. */
export async function resolveTvProxyOrigin(): Promise<string | null> {
  const sync = tvProxyOriginSync();
  if (sync) return sync;
  if (cachedStatusOrigin !== undefined) return cachedStatusOrigin;
  try {
    const res = await apiFetch(apiUrl("/tv-proxy/status"));
    if (!res.ok) {
      cachedStatusOrigin = originForCaller(null);
      return cachedStatusOrigin;
    }
    const data = (await res.json()) as {
      origin?: string;
      running?: boolean;
      port?: number;
    };
    const port =
      typeof data.port === "number" && data.port > 0
        ? data.port
        : DEFAULT_TV_PROXY_PORT;
    const reported = (data.origin || "").replace(/\/$/, "") || null;
    cachedStatusOrigin = originForCaller(reported, port);
    return cachedStatusOrigin;
  } catch {
    cachedStatusOrigin = originForCaller(null);
    return cachedStatusOrigin;
  }
}

export type AudioPref = "original" | "dub";
export type SubsPref = "off" | "auto" | "en";
/** Anime Sub/Dub track preference for anime stream plugins. */
export type AnimeAudioServer = "sub" | "dub";

export interface PlaybackPrefs {
  audio: AudioPref;
  subs: SubsPref;
}

/** Snapshot mirrored to Mac TV proxy so webOS reads the same Sub/Dub pick. */
export type PlaybackPrefsProxyStore = PlaybackPrefs & {
  /** Per-plugin Sub/Dub (or CDN) preference. */
  servers?: Record<string, string>;
  updatedAt?: number;
};

const KEY = "oxide_playback_prefs";
const EVENT = "oxidesync-playback-prefs";

const DEFAULTS: PlaybackPrefs = {
  audio: "original",
  subs: "auto",
};

export function getPlaybackPrefs(): PlaybackPrefs {
  if (typeof window === "undefined") return { ...DEFAULTS };
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULTS };
    const parsed = JSON.parse(raw) as Partial<PlaybackPrefs>;
    return {
      audio: parsed.audio === "dub" ? "dub" : "original",
      subs:
        parsed.subs === "off" || parsed.subs === "en" || parsed.subs === "auto"
          ? parsed.subs
          : "auto",
    };
  } catch {
    return { ...DEFAULTS };
  }
}

export function setPlaybackPrefs(next: Partial<PlaybackPrefs>): PlaybackPrefs {
  const merged = { ...getPlaybackPrefs(), ...next };
  try {
    localStorage.setItem(KEY, JSON.stringify(merged));
  } catch {
    /* ignore */
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(EVENT, { detail: merged }));
  }
  void pushPlaybackPrefsToProxy();
  return merged;
}

export function audioFromAnimeServer(server: string | null | undefined): AudioPref {
  return server === "dub" ? "dub" : "original";
}

export function animeServerFromAudio(audio?: AudioPref | null): AnimeAudioServer {
  return audio === "dub" ? "dub" : "sub";
}

/** Persist Sub/Dub across plugins, local play, and Send to TV. */
export function rememberAnimeAudio(server: AnimeAudioServer): PlaybackPrefs {
  return setPlaybackPrefs({ audio: audioFromAnimeServer(server) });
}

/** Stored Sub/Dub choice, or null when the user has never set one. */
export function getRememberedAnimeServer(): AnimeAudioServer | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PlaybackPrefs>;
    if (parsed.audio === "dub") return "dub";
    if (parsed.audio === "original") return "sub";
    return null;
  } catch {
    return null;
  }
}

export function appendPlaybackPrefs(
  params: URLSearchParams,
  prefs: PlaybackPrefs = getPlaybackPrefs()
): URLSearchParams {
  params.set("audio", prefs.audio);
  params.set("subs", prefs.subs);
  return params;
}

export function subscribePlaybackPrefs(
  cb: (prefs: PlaybackPrefs) => void
): () => void {
  if (typeof window === "undefined") return () => undefined;
  const onCustom = (e: Event) => {
    const detail = (e as CustomEvent<PlaybackPrefs>).detail;
    cb(detail ?? getPlaybackPrefs());
  };
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) cb(getPlaybackPrefs());
  };
  window.addEventListener(EVENT, onCustom);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(EVENT, onCustom);
    window.removeEventListener("storage", onStorage);
  };
}

async function proxyOrigin(): Promise<string | null> {
  try {
    const { tvProxyOriginSync, resolveTvProxyOrigin } = await import(
      "@/lib/tvProxyOrigin"
    );
    return tvProxyOriginSync() || (await resolveTvProxyOrigin().catch(() => null));
  } catch {
    return null;
  }
}

function collectPluginServers(): Record<string, string> {
  if (typeof window === "undefined") return {};
  const out: Record<string, string> = {};
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key) continue;
      // Profile-scoped: oxidesync_p_{id}_stream_server_{plugin}
      // Also TV sync keys: oxidesync_stream_server_{plugin}
      const scoped = key.match(/^oxidesync_p_[^_]+_stream_server_(.+)$/);
      const tvSync = key.match(/^oxidesync_stream_server_(.+)$/);
      const pluginId = scoped?.[1] || tvSync?.[1];
      if (!pluginId) continue;
      const raw = (localStorage.getItem(key) || "").trim().toLowerCase();
      if (!raw || raw === "auto" || raw === "null") continue;
      out[pluginId] = raw;
    }
  } catch {
    /* ignore */
  }
  return out;
}

/** Desktop → Mac proxy: Sub/Dub (and per-plugin server) for TV resolve. */
export async function pushPlaybackPrefsToProxy(
  extraServers?: Record<string, string>
): Promise<boolean> {
  if (typeof window === "undefined") return false;
  try {
    const { isWebOsBuild } = await import("@/lib/webos");
    if (isWebOsBuild()) return false;
  } catch {
    /* continue — still try push from desktop/web */
  }
  const origin = await proxyOrigin();
  if (!origin) return false;
  const prefs = getPlaybackPrefs();
  const servers = { ...collectPluginServers(), ...(extraServers || {}) };
  try {
    const res = await fetch(`${origin}/tv/playback-prefs`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        audio: prefs.audio,
        subs: prefs.subs,
        servers,
      }),
      cache: "no-store",
      keepalive: true,
    });
    return res.ok;
  } catch {
    return false;
  }
}

/** TV / webOS ← Mac proxy: apply host Sub/Dub preference locally. */
export async function pullPlaybackPrefsFromProxy(): Promise<boolean> {
  if (typeof window === "undefined") return false;
  const origin = await proxyOrigin();
  if (!origin) return false;
  try {
    const res = await fetch(`${origin}/tv/playback-prefs`, { cache: "no-store" });
    if (!res.ok) return false;
    const data = (await res.json()) as PlaybackPrefsProxyStore;
    if (!data || typeof data !== "object") return false;
    const audio = data.audio === "dub" ? "dub" : "original";
    const subs =
      data.subs === "off" || data.subs === "en" || data.subs === "auto"
        ? data.subs
        : "auto";
    try {
      localStorage.setItem(KEY, JSON.stringify({ audio, subs }));
    } catch {
      /* ignore */
    }
    if (data.servers && typeof data.servers === "object") {
      for (const [pluginId, server] of Object.entries(data.servers)) {
        const raw = String(server || "").trim().toLowerCase();
        if (!raw || raw === "auto" || raw === "null") continue;
        try {
          // Unscoped key matches TV playerHtml / tv-resolve-profile serverStorageKey.
          localStorage.setItem(`oxidesync_stream_server_${pluginId}`, raw);
        } catch {
          /* ignore */
        }
      }
    }
    window.dispatchEvent(
      new CustomEvent(EVENT, { detail: { audio, subs } satisfies PlaybackPrefs })
    );
    return true;
  } catch {
    return false;
  }
}

/** Desktop publishes; TV mirrors — same pattern as profiles/theme. */
export async function bootPlaybackPrefsProxySync(): Promise<boolean> {
  try {
    const { isWebOsBuild } = await import("@/lib/webos");
    if (isWebOsBuild()) return pullPlaybackPrefsFromProxy();
  } catch {
    /* fall through to push */
  }
  return pushPlaybackPrefsToProxy();
}

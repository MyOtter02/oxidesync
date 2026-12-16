import type { CatalogMediaType } from "@/lib/catalog";
import { setTvControlEnabled } from "@/lib/tvRemote";

/** Device-wide cast session — visible/controllable from every profile. */
const KEY = "oxidesync_solo_tv_cast";
const EVENT = "solo-tv-cast-changed";

export interface TvCastSession {
  media_type: CatalogMediaType;
  id: number;
  title: string;
  poster_url: string | null;
  season?: number;
  episode?: number;
  /** Stream plugin that should own Sub/Dub / server controls for this cast. */
  pluginId?: string | null;
  contentKind?: "anime" | "general" | null;
  startedAt: number;
}

export function getTvCastSession(): TvCastSession | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as TvCastSession;
    if (!parsed?.id || !parsed?.media_type || !parsed?.title) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function setTvCastSession(
  session: Omit<TvCastSession, "startedAt"> | null
): void {
  if (typeof window === "undefined") return;
  try {
    if (!session) {
      localStorage.removeItem(KEY);
      setTvControlEnabled(false);
    } else {
      const next: TvCastSession = {
        ...session,
        startedAt: Date.now(),
      };
      localStorage.setItem(KEY, JSON.stringify(next));
      setTvControlEnabled(true);
    }
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new Event(EVENT));
}

export function clearTvCastSession(): void {
  setTvCastSession(null);
}

export function subscribeTvCastSession(cb: () => void): () => void {
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) cb();
  };
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", onStorage);
  };
}

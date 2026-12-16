/** Active watch-party session while browsing the catalog to queue titles. */

const KEY = "oxidesync_party_pick";
const EVENT = "oxidesync-party-pick";

export interface PartyPickSession {
  roomId: string;
  code: string;
  hostKey?: string;
  username?: string;
}

export function getPartyPickSession(): PartyPickSession | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PartyPickSession;
    if (!parsed?.roomId || !parsed?.code) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function setPartyPickSession(session: PartyPickSession): void {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.setItem(KEY, JSON.stringify(session));
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new Event(EVENT));
}

export function clearPartyPickSession(): void {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new Event(EVENT));
}

export function subscribePartyPickSession(cb: () => void): () => void {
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

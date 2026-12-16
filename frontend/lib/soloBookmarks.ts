import type { CatalogItem } from "@/lib/catalog";
import { getActiveProfileId, profileStorageKey } from "@/lib/profiles";
import { resolveTvProxyOrigin, tvProxyOriginSync } from "@/lib/tvProxyOrigin";

function storageKey() {
  return profileStorageKey("solo_bookmarks");
}
const EVENT = "solo-bookmarks-changed";
const MAX_ITEMS = 200;

export type BookmarkEntry = CatalogItem & { updatedAt?: number };

function read(): BookmarkEntry[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(storageKey());
    if (!raw) return [];
    const parsed = JSON.parse(raw) as BookmarkEntry[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocal(items: BookmarkEntry[]) {
  if (typeof window === "undefined") return;
  localStorage.setItem(storageKey(), JSON.stringify(items.slice(0, MAX_ITEMS)));
  window.dispatchEvent(new Event(EVENT));
}

function profileQuery(): string {
  const id = getActiveProfileId();
  return id ? `?profileId=${encodeURIComponent(id)}` : "";
}

function entryKey(e: { media_type: string; id: number }) {
  return `${e.media_type}:${e.id}`;
}

function mergeByUpdatedAt(
  local: BookmarkEntry[],
  remote: BookmarkEntry[]
): BookmarkEntry[] {
  const map = new Map<string, BookmarkEntry>();
  for (const e of [...local, ...remote]) {
    if (!e?.id || !e?.media_type) continue;
    const k = entryKey(e);
    const prev = map.get(k);
    if (!prev || (e.updatedAt || 0) >= (prev.updatedAt || 0)) {
      map.set(k, e);
    }
  }
  return [...map.values()]
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
    .slice(0, MAX_ITEMS);
}

/**
 * Drop local-only items that are older than the remote snapshot so removals
 * made on another device (desktop ↔ TV) actually disappear after pull.
 */
function applyRemoteMembership(
  merged: BookmarkEntry[],
  remote: BookmarkEntry[],
  remoteUpdatedAt: number
): BookmarkEntry[] {
  if (!remoteUpdatedAt) return merged;
  const remoteKeys = new Set(remote.map(entryKey));
  return merged.filter((e) => {
    const k = entryKey(e);
    if (remoteKeys.has(k)) return true;
    return (e.updatedAt || 0) > remoteUpdatedAt;
  });
}

async function pushOp(body: Record<string, unknown>): Promise<void> {
  const origin =
    tvProxyOriginSync() || (await resolveTvProxyOrigin().catch(() => null));
  if (!origin) return;
  try {
    await fetch(`${origin}/tv/bookmarks${profileQuery()}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...body, profileId: getActiveProfileId() }),
      cache: "no-store",
      keepalive: true,
    });
  } catch {
    /* offline / proxy down */
  }
}

export async function pullBookmarksFromProxy(): Promise<boolean> {
  const origin =
    tvProxyOriginSync() || (await resolveTvProxyOrigin().catch(() => null));
  if (!origin) return false;
  try {
    const res = await fetch(`${origin}/tv/bookmarks${profileQuery()}`, {
      cache: "no-store",
    });
    if (!res.ok) return false;
    const data = (await res.json()) as {
      items?: BookmarkEntry[];
      updatedAt?: number;
    };
    const remote = Array.isArray(data.items) ? data.items : [];
    const remoteAt = Number(data.updatedAt) || 0;
    const local = read();

    // Empty/uninitialized server: seed it from this device instead of wiping.
    if (remoteAt === 0 && remote.length === 0 && local.length > 0) {
      for (const entry of local) {
        void pushOp({
          op: "upsert",
          entry: { ...entry, updatedAt: entry.updatedAt || Date.now() },
        });
      }
      return true;
    }

    const merged = applyRemoteMembership(
      mergeByUpdatedAt(local, remote),
      remote,
      remoteAt
    );
    writeLocal(merged);
    return true;
  } catch {
    return false;
  }
}

export function listBookmarks(): CatalogItem[] {
  return read().sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
}

export function isBookmarked(mediaType: string, id: number): boolean {
  return read().some((item) => item.media_type === mediaType && item.id === id);
}

export function toggleBookmark(item: CatalogItem): boolean {
  const current = read();
  const idx = current.findIndex(
    (b) => b.media_type === item.media_type && b.id === item.id
  );
  if (idx >= 0) {
    current.splice(idx, 1);
    writeLocal(current);
    void pushOp({
      op: "remove",
      media_type: item.media_type,
      id: item.id,
    });
    return false;
  }
  const entry: BookmarkEntry = {
    ...item,
    updatedAt: Date.now(),
  };
  current.unshift(entry);
  writeLocal(current);
  void pushOp({ op: "upsert", entry });
  return true;
}

export function subscribeBookmarks(cb: () => void): () => void {
  const onStorage = (e: StorageEvent) => {
    if (e.key === storageKey()) cb();
  };
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", onStorage);
  window.addEventListener("focus", cb);

  void pullBookmarksFromProxy().then((ok) => {
    if (ok) cb();
  });
  const interval = window.setInterval(() => {
    void pullBookmarksFromProxy().then((ok) => {
      if (ok) cb();
    });
  }, 8000);

  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", onStorage);
    window.removeEventListener("focus", cb);
    window.clearInterval(interval);
  };
}

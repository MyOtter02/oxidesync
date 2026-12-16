/** Per-plugin preferred stream server (null = auto). */

import { profileStorageKey } from "@/lib/profiles";

type Listener = () => void;

const listeners = new Map<string, Set<Listener>>();

function storageKey(pluginId: string) {
  return profileStorageKey(`stream_server_${pluginId}`);
}

function eventName(pluginId: string) {
  return `oxidesync-stream-server-${pluginId}`;
}

function emit(pluginId: string) {
  listeners.get(pluginId)?.forEach((fn) => fn());
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(eventName(pluginId)));
  }
}

export function formatStreamServerLabel(server: string | null): string {
  if (!server) return "Auto";
  return server.charAt(0).toUpperCase() + server.slice(1);
}

export function getPreferredStreamServer(pluginId: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(storageKey(pluginId));
    if (!raw || raw === "auto" || raw === "null") return null;
    return raw;
  } catch {
    return null;
  }
}

export function setPreferredStreamServer(
  pluginId: string,
  server: string | null,
  allowed?: ReadonlyArray<string | null>
): void {
  if (typeof window === "undefined") return;
  if (allowed && server && !allowed.includes(server)) return;
  try {
    if (!server) localStorage.removeItem(storageKey(pluginId));
    else localStorage.setItem(storageKey(pluginId), server);
  } catch {
    /* ignore */
  }
  emit(pluginId);
}

export function cyclePreferredStreamServer(
  pluginId: string,
  servers: ReadonlyArray<string | null>
): string | null {
  if (!servers.length) return null;
  const current = getPreferredStreamServer(pluginId);
  const idx = servers.findIndex((s) => s === current);
  const next = servers[(idx + 1) % servers.length] ?? null;
  setPreferredStreamServer(pluginId, next, servers);
  return next;
}

export function subscribeStreamServer(
  pluginId: string,
  cb: Listener
): () => void {
  if (typeof window === "undefined") return () => undefined;
  let set = listeners.get(pluginId);
  if (!set) {
    set = new Set();
    listeners.set(pluginId, set);
  }
  set.add(cb);
  const onStorage = (e: StorageEvent) => {
    if (e.key === storageKey(pluginId)) cb();
  };
  const onCustom = () => cb();
  window.addEventListener("storage", onStorage);
  window.addEventListener(eventName(pluginId), onCustom);
  return () => {
    set?.delete(cb);
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(eventName(pluginId), onCustom);
  };
}

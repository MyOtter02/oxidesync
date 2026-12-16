import { getBrowserStorage } from "@/lib/browserStorage";

const STORAGE_KEY = "watchparty_device_id";

function createDeviceId(): string {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `wp-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
}

/** Stable per-browser id used for kick bans across rejoin attempts. */
export function getDeviceId(): string {
  const storage = getBrowserStorage();
  if (!storage) return createDeviceId();

  const existing = storage.getItem(STORAGE_KEY);
  if (existing) return existing;

  const id = createDeviceId();
  storage.setItem(STORAGE_KEY, id);
  return id;
}

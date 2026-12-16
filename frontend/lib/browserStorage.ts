/** Safe localStorage access (SSR, Tauri webview, Node experimental storage). */
export function getBrowserStorage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    const storage = window.localStorage;
    if (storage && typeof storage.getItem === "function") {
      return storage;
    }
  } catch {
    /* ignore */
  }
  return null;
}

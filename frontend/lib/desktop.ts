/** True when running inside the Tauri desktop app. */
export function isDesktopApp(): boolean {
  if (process.env.NEXT_PUBLIC_DESKTOP === "1") return true;
  if (typeof window === "undefined") return false;
  return "__TAURI_INTERNALS__" in window;
}

/** App display name — Oxidesync in desktop build, Watch Party on web. */
export function appName(): string {
  if (process.env.NEXT_PUBLIC_APP_NAME?.trim()) {
    return process.env.NEXT_PUBLIC_APP_NAME.trim();
  }
  return isDesktopApp() ? "Oxidesync" : "Watch Party";
}

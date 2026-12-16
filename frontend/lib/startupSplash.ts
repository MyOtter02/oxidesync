const SESSION_KEY = "oxidesync_splash_shown";

/** True after the launch splash has played in this app session. */
export function hasShownStartupSplashThisSession(): boolean {
  if (typeof window === "undefined") return true;
  try {
    return window.sessionStorage.getItem(SESSION_KEY) === "1";
  } catch {
    return true;
  }
}

export function markStartupSplashShownThisSession(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(SESSION_KEY, "1");
  } catch {
    // Blocked storage
  }
}

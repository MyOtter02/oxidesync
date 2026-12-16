import { getBrowserStorage } from "@/lib/browserStorage";
import { isDesktopApp } from "@/lib/desktop";
import { fetchWarpStatus, type WarpStatus } from "@/lib/privacyWarp";

/** Device-wide: WARP is a Mac network tunnel, not per profile. */
const DISMISSED_KEY = "oxidesync_warp_secure_prompt_v1";

export function hasDismissedWarpSecurePrompt(): boolean {
  const storage = getBrowserStorage();
  if (!storage) return true;
  try {
    return storage.getItem(DISMISSED_KEY) === "1";
  } catch {
    return true;
  }
}

export function dismissWarpSecurePrompt(): void {
  const storage = getBrowserStorage();
  if (!storage) return;
  try {
    storage.setItem(DISMISSED_KEY, "1");
  } catch {
    /* ignore */
  }
}

export function shouldOfferWarpSecurePrompt(): boolean {
  if (typeof window === "undefined") return false;
  if (!(isDesktopApp() || process.env.NEXT_PUBLIC_DESKTOP === "1")) {
    return false;
  }
  if (hasDismissedWarpSecurePrompt()) return false;
  return true;
}

/** True when WARP already covers the network (skip the first-run popup). */
export function warpAlreadySecured(status: WarpStatus | null): boolean {
  return Boolean(status?.installed && status?.connected);
}

/** Check live status; returns false if we should skip (already secured / unavailable). */
export async function shouldShowWarpSecurePrompt(): Promise<boolean> {
  if (!shouldOfferWarpSecurePrompt()) return false;
  try {
    const status = await fetchWarpStatus();
    if (warpAlreadySecured(status)) {
      dismissWarpSecurePrompt();
      return false;
    }
    return true;
  } catch {
    // Backend unreachable — still offer the prompt so the user knows the path.
    return true;
  }
}

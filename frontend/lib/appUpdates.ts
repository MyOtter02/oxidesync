/**
 * Silent update check against the Oxidesync website API (GitHub Releases).
 * Called on desktop launch. Set NEXT_PUBLIC_UPDATE_URL to the deployed site origin.
 */

export type AppUpdateInstall = {
  url: string;
  name: string;
  size: number;
  platform: string;
};

export type AppUpdateCheck = {
  ok: boolean;
  updateAvailable: boolean;
  currentVersion: string;
  latestVersion: string | null;
  message: string;
  install: AppUpdateInstall | null;
  htmlUrl: string | null;
  error?: string;
};

function updateBaseUrl(): string {
  const fromEnv = process.env.NEXT_PUBLIC_UPDATE_URL?.replace(/\/$/, "");
  if (fromEnv) return fromEnv;
  if (typeof window !== "undefined" && window.location.hostname === "localhost") {
    return "http://localhost:3100";
  }
  return "";
}

export async function resolveAppVersion(): Promise<string> {
  try {
    if (typeof window !== "undefined" && "__TAURI_INTERNALS__" in window) {
      const { getVersion } = await import("@tauri-apps/api/app");
      return await getVersion();
    }
  } catch {
    /* fall through */
  }
  return process.env.NEXT_PUBLIC_APP_VERSION?.trim() || "0.1.0";
}

export function resolveUpdatePlatform(): string {
  if (typeof navigator === "undefined") return "darwin";
  const ua = navigator.userAgent.toLowerCase();
  if (ua.includes("mac")) {
    // Apple Silicon webviews often report arm; Intel reports Intel/x86_64.
    if (ua.includes("arm") || ua.includes("aarch64")) return "darwin-arm64";
    return "darwin";
  }
  if (ua.includes("windows")) return "windows";
  if (ua.includes("linux")) return "linux";
  return "darwin";
}

export async function checkForAppUpdate(options?: {
  currentVersion?: string;
  platform?: string;
  includePrerelease?: boolean;
  signal?: AbortSignal;
}): Promise<AppUpdateCheck> {
  const currentVersion = options?.currentVersion ?? (await resolveAppVersion());
  const platform = options?.platform ?? resolveUpdatePlatform();
  const base = updateBaseUrl();

  if (!base) {
    return {
      ok: false,
      updateAvailable: false,
      currentVersion,
      latestVersion: null,
      message: "NEXT_PUBLIC_UPDATE_URL is not set.",
      install: null,
      htmlUrl: null,
      error: "Missing NEXT_PUBLIC_UPDATE_URL",
    };
  }

  const qs = new URLSearchParams({
    version: currentVersion,
    platform,
    ...(options?.includePrerelease ? { prerelease: "1" } : {}),
  });

  try {
    const res = await fetch(`${base}/api/updates/check?${qs.toString()}`, {
      signal: options?.signal,
    });
    const data = (await res.json()) as AppUpdateCheck;
    if (!res.ok) {
      return {
        ok: false,
        updateAvailable: false,
        currentVersion,
        latestVersion: null,
        message: data.error || "Update check failed",
        install: null,
        htmlUrl: null,
        error: data.error || `HTTP ${res.status}`,
      };
    }
    return data;
  } catch (err) {
    const message = err instanceof Error ? err.message : "Network error";
    return {
      ok: false,
      updateAvailable: false,
      currentVersion,
      latestVersion: null,
      message,
      install: null,
      htmlUrl: null,
      error: message,
    };
  }
}

export async function openUpdateDownload(url: string): Promise<void> {
  try {
    if (typeof window !== "undefined" && "__TAURI_INTERNALS__" in window) {
      const { open } = await import("@tauri-apps/plugin-shell");
      await open(url);
      return;
    }
  } catch {
    /* fall through */
  }
  window.open(url, "_blank", "noopener,noreferrer");
}

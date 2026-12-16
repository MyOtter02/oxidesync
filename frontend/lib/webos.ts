/** Runtime helpers for LG webOS (packaged file:// and hosted HTTP). */

function readTvFlag(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get("tv") === "1") {
      sessionStorage.setItem("oxide_tv", "1");
      return true;
    }
    return sessionStorage.getItem("oxide_tv") === "1";
  } catch {
    return false;
  }
}

export function isWebOsDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  if (/Web0S|webOS|WebOS|SmartTV|Smart-TV/i.test(navigator.userAgent)) {
    try {
      sessionStorage.setItem("oxide_tv", "1");
    } catch {
      /* ignore */
    }
    return true;
  }
  return readTvFlag();
}

/** Static export packaged into an .ipk (file:// only — not Mac-hosted HTTP). */
export function isWebOsPackaged(): boolean {
  if (process.env.NEXT_PUBLIC_WEBOS !== "1") return false;
  if (typeof window === "undefined") return false;
  return window.location.protocol === "file:";
}

/** Static OxideSolo export (packaged or hosted over LAN). */
export function isWebOsStaticExport(): boolean {
  return process.env.NEXT_PUBLIC_WEBOS === "1";
}

/** UI / focus / fullscreen should follow the TV, even when hosted from Mac. */
export function isWebOsBuild(): boolean {
  // Desktop Tauri build is always mouse/keyboard Solo — never TV remote mode.
  if (process.env.NEXT_PUBLIC_DESKTOP === "1") return false;
  if (typeof window !== "undefined") {
    if (window.__OXIDE_TV__) return true;
    if (document.documentElement.classList.contains("webos-tv")) return true;
  }
  return isWebOsPackaged() || isWebOsDevice();
}

/** Keep ?tv=1 on internal links so TV mode survives client navigations. */
export function withTvParam(href: string): string {
  if (typeof window === "undefined") return href;
  if (!isWebOsBuild()) return href;
  try {
    const url = new URL(href, window.location.origin);
    url.searchParams.set("tv", "1");
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return href;
  }
}

declare global {
  interface Window {
    __OXIDE_APP_ROOT__?: string;
    __OXIDE_TV__?: number;
  }
}

function toPackagedPath(path: string): string {
  const [pathname, query = ""] = path.split("?");
  let file = pathname.startsWith("/") ? pathname.slice(1) : pathname;

  if (!file || file.endsWith("/")) {
    file = `${file}index.html`;
  } else if (!/\.[a-zA-Z0-9]+$/.test(file.split("/").pop() || "")) {
    file = `${file.replace(/\/?$/, "/")}index.html`;
  }

  return query ? `${file}?${query}` : file;
}

export function resolveWebOsUrl(path: string): string {
  if (typeof window === "undefined") return path;
  if (!isWebOsPackaged()) return withTvParam(path);
  const root = window.__OXIDE_APP_ROOT__;
  if (!root || !path.startsWith("/")) return path;
  return new URL(toPackagedPath(path), root).href;
}

/**
 * Absolute file:// home for the packaged default IPK (full Solo UI).
 * Used as /tv/watch?back=… so Back does not drop into Mac light /tv/home.
 */
export function packagedSoloHomeUrl(): string | null {
  if (typeof window === "undefined") return null;
  if (!isWebOsPackaged()) return null;
  try {
    const viaRoot = resolveWebOsUrl("/solo/");
    if (/^file:/i.test(viaRoot)) return viaRoot;
  } catch {
    /* fall through */
  }
  try {
    // Launcher lives at …/index.html; Solo UI at …/solo/index.html.
    return new URL("solo/index.html", window.location.href).href;
  } catch {
    return null;
  }
}

export function webOsNavigate(path: string): void {
  window.location.assign(resolveWebOsUrl(path));
}

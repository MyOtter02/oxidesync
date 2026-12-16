/** True when the app runs on the developer's machine (not via tunnel/public URL). */
export function isLocalHostname(hostname: string): boolean {
  return hostname === "localhost" || hostname === "127.0.0.1";
}

/**
 * Resolve API base URL.
 *
 * On localhost: direct backend (bypasses Next.js 10 MB upload proxy limit).
 * Via tunnel/public URL: same-origin /api proxy so remote guests work.
 */
export function getApiBase(): string {
  if (typeof window !== "undefined") {
    if (!isLocalHostname(window.location.hostname)) {
      return "";
    }
  }

  const explicit = process.env.NEXT_PUBLIC_API_URL;
  if (explicit) return explicit.replace(/\/$/, "");
  return "";
}

export function apiUrl(path: string): string {
  const base = getApiBase();
  const normalized = path.startsWith("/") ? path : `/${path}`;
  return base ? `${base}/api${normalized}` : `/api${normalized}`;
}

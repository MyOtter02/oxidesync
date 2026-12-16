/**
 * Proxy TMDB through the Mac serve-tv host.
 * Packaged webOS (file://) often cannot call api.themoviedb.org directly.
 * Hosted TV UI (http://Mac:3005) should call TMDB directly — that is the
 * path that worked before Letterboxd / today's proxy experiments.
 */

import { bakedTvOrigin, storedTvMacOrigin } from "@/lib/tvProxyOrigin";

function tvProxyBase(): string | null {
  if (typeof window === "undefined") return null;
  const baked = bakedTvOrigin();
  const stored = storedTvMacOrigin();
  if (window.location.protocol === "file:") {
    return stored || baked || null;
  }
  if (
    window.location.protocol === "http:" ||
    window.location.protocol === "https:"
  ) {
    // Same-origin Mac host — only needed as a fallback, not the default.
    return window.location.origin;
  }
  return baked || null;
}

export async function tvTmdbGet(
  path: string,
  query: Record<string, string> = {}
): Promise<Record<string, unknown> | null> {
  const base = tvProxyBase();
  if (!base) return null;
  if (!path.startsWith("/") || path.includes("://") || path.includes("..")) {
    return null;
  }

  try {
    const url = new URL("/tv/tmdb", base);
    url.searchParams.set("path", path);
    for (const [k, v] of Object.entries(query)) {
      url.searchParams.set(k, v);
    }
    const res = await fetch(url.toString(), { cache: "no-store" });
    if (!res.ok) return null;
    return (await res.json()) as Record<string, unknown>;
  } catch {
    return null;
  }
}

/** True when we should prefer Mac /tv/tmdb (packaged file:// only). */
export function canUseTvTmdbProxy(): boolean {
  if (typeof window === "undefined") return false;
  if (window.location.protocol !== "file:") return false;
  return Boolean(tvProxyBase());
}

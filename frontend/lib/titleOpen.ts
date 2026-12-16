/** Imperative title-open bus. Listener lives on window so chunk splits cannot desync. */

import type { CatalogItem, CatalogMediaType } from "@/lib/catalog";

export type TitleOpenPayload = {
  media_type: CatalogMediaType;
  id: number;
  seed?: CatalogItem | null;
};

type Listener = (payload: TitleOpenPayload) => void;

declare global {
  interface Window {
    __OXIDE_TITLE_OPEN__?: Listener | null;
    __OXIDE_TITLE_HOVER__?: HTMLElement | null;
    __OXIDE_TITLE_LAST__?: { key: string; at: number };
  }
}

export function setTitleOpenListener(next: Listener | null) {
  if (typeof window === "undefined") return;
  window.__OXIDE_TITLE_OPEN__ = next;
}

export function setHoveredTitleEl(el: HTMLElement | null) {
  if (typeof window === "undefined") return;
  window.__OXIDE_TITLE_HOVER__ = el;
}

export function getHoveredTitleEl(): HTMLElement | null {
  if (typeof window === "undefined") return null;
  return window.__OXIDE_TITLE_HOVER__ ?? null;
}

export function parseTitleOpenEl(el: Element | null): TitleOpenPayload | null {
  if (!el || typeof (el as HTMLElement).closest !== "function") return null;
  const node = (el as HTMLElement).closest(
    "[data-open-title]"
  ) as HTMLElement | null;
  if (!node) return null;
  const media = node.getAttribute("data-media-type");
  const id = Number(node.getAttribute("data-media-id"));
  if ((media !== "movie" && media !== "tv") || !Number.isFinite(id) || id <= 0) {
    return null;
  }
  return { media_type: media, id };
}

export function openTitlePayload(
  payload: TitleOpenPayload,
  opts?: { force?: boolean }
): boolean {
  if (typeof window === "undefined") return false;
  const listener = window.__OXIDE_TITLE_OPEN__;
  if (!listener) return false;
  const key = `${payload.media_type}:${payload.id}`;
  const now = Date.now();
  const last = window.__OXIDE_TITLE_LAST__;
  if (!opts?.force && last && last.key === key && now - last.at < 450) {
    return true;
  }
  window.__OXIDE_TITLE_LAST__ = { key, at: now };
  listener(payload);
  return true;
}

export function openTitleFromEl(
  el: Element | null,
  opts?: { force?: boolean }
): boolean {
  const parsed = parseTitleOpenEl(el);
  if (!parsed) return false;
  return openTitlePayload(parsed, opts);
}

const TITLE_SEED_KEY = "oxidesync_title_seed_v1";

/** Stash a catalog seed so /solo/title can show overview before detail loads (webOS). */
export function stashTitleSeed(item: CatalogItem | null | undefined) {
  if (typeof sessionStorage === "undefined" || !item) return;
  try {
    sessionStorage.setItem(
      TITLE_SEED_KEY,
      JSON.stringify({
        media_type: item.media_type,
        id: item.id,
        title: item.title,
        overview: item.overview || "",
        poster_url: item.poster_url ?? null,
        backdrop_url: item.backdrop_url ?? null,
        rating: item.rating,
        year: item.year ?? null,
      })
    );
  } catch {
    /* ignore quota / private mode */
  }
}

export function takeTitleSeed(
  media: CatalogMediaType,
  id: number
): CatalogItem | null {
  if (typeof sessionStorage === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(TITLE_SEED_KEY);
    if (!raw) return null;
    sessionStorage.removeItem(TITLE_SEED_KEY);
    const parsed = JSON.parse(raw) as CatalogItem;
    if (parsed?.media_type !== media || Number(parsed?.id) !== id) return null;
    return parsed;
  } catch {
    return null;
  }
}

/** Prefer hovered card (Magic Remote chrome), then focused, then event target. */
export function openTitleFromContext(target?: Element | null): boolean {
  if (typeof document === "undefined") return false;
  if (document.querySelector(".solo-title-overlay")) return false;
  if (openTitleFromEl(getHoveredTitleEl())) return true;
  if (openTitleFromEl(document.activeElement)) return true;
  if (target && openTitleFromEl(target)) return true;
  return false;
}

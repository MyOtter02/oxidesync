import type { CatalogItem, CatalogMediaType } from "@/lib/catalog";
import { profileStorageKey } from "@/lib/profiles";

function storageKey() {
  return profileStorageKey("solo_reviews");
}
const EVENT = "solo-reviews-changed";
const MAX_ITEMS = 400;

/** Letterboxd-style review: catalog title + your star rating (0.5–5). */
export type ReviewEntry = CatalogItem & {
  /** Your Letterboxd rating in stars (0.5–5). */
  userRating: number;
  /** Written Letterboxd review body, when present. */
  reviewText?: string | null;
  watchedDate?: string | null;
  letterboxdLink?: string | null;
  updatedAt?: number;
};

function read(): ReviewEntry[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(storageKey());
    if (!raw) return [];
    const parsed = JSON.parse(raw) as ReviewEntry[];
    return Array.isArray(parsed)
      ? parsed.filter(
          (e) =>
            e?.id &&
            e?.media_type &&
            typeof e.userRating === "number" &&
            e.userRating > 0
        )
      : [];
  } catch {
    return [];
  }
}

function writeLocal(items: ReviewEntry[]) {
  if (typeof window === "undefined") return;
  localStorage.setItem(storageKey(), JSON.stringify(items.slice(0, MAX_ITEMS)));
  window.dispatchEvent(new Event(EVENT));
}

function entryKey(e: { media_type: string; id: number }) {
  return `${e.media_type}:${e.id}`;
}

export function listReviews(): ReviewEntry[] {
  return read().sort((a, b) => {
    const aText = a.reviewText?.trim() ? 1 : 0;
    const bText = b.reviewText?.trim() ? 1 : 0;
    if (bText !== aText) return bText - aText;
    if (b.userRating !== a.userRating) return b.userRating - a.userRating;
    return (b.updatedAt || 0) - (a.updatedAt || 0);
  });
}

export function getReview(
  mediaType: CatalogMediaType,
  id: number
): ReviewEntry | null {
  return (
    read().find((e) => e.media_type === mediaType && e.id === id) ?? null
  );
}

export function removeReview(mediaType: CatalogMediaType, id: number): void {
  writeLocal(
    read().filter((e) => !(e.media_type === mediaType && e.id === id))
  );
}

/**
 * Upsert a Letterboxd rating into Reviews.
 * Higher/newer ratings replace older ones for the same title.
 */
export function upsertReview(
  item: CatalogItem,
  userRating: number,
  opts?: {
    reviewText?: string | null;
    watchedDate?: string | null;
    letterboxdLink?: string | null;
    updatedAt?: number;
  }
): ReviewEntry | null {
  if (!item?.id || !item.media_type) return null;
  const stars = Math.round(userRating * 2) / 2;
  if (!Number.isFinite(stars) || stars < 0.5 || stars > 5) return null;

  const prev = read().find(
    (e) => e.media_type === item.media_type && e.id === item.id
  );
  const incomingText = opts?.reviewText?.trim() || "";
  const reviewText =
    incomingText || prev?.reviewText?.trim() || null;

  const entry: ReviewEntry = {
    ...item,
    userRating: stars,
    reviewText,
    watchedDate: opts?.watchedDate ?? prev?.watchedDate ?? null,
    letterboxdLink:
      opts?.letterboxdLink ?? prev?.letterboxdLink ?? null,
    updatedAt: opts?.updatedAt ?? Date.now(),
  };

  const next = read().filter(
    (e) => !(e.media_type === item.media_type && e.id === item.id)
  );
  next.unshift(entry);
  writeLocal(next);
  return entry;
}

export function clearReviews(): void {
  writeLocal([]);
}

export function subscribeReviews(cb: () => void): () => void {
  const onStorage = (e: StorageEvent) => {
    if (e.key === storageKey()) cb();
  };
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", onStorage);
  };
}

/** Render Letterboxd stars, e.g. 4.5 → "★★★★½". */
export function formatLetterboxdStars(rating: number): string {
  const stars = Math.round(rating * 2) / 2;
  if (!Number.isFinite(stars) || stars <= 0) return "";
  const full = Math.floor(stars);
  const half = stars - full >= 0.5;
  return `${"★".repeat(full)}${half ? "½" : ""}`;
}

export { entryKey as reviewEntryKey };

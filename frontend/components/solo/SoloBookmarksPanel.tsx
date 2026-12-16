"use client";

import { useEffect, useState } from "react";

import { SoloMediaCard } from "@/components/solo/SoloMediaCard";
import { SoloReviewFlipCard } from "@/components/solo/SoloReviewFlipCard";
import { IconBookmarks } from "@/components/solo/SoloIcons";
import { useTvMode } from "@/hooks/useTvMode";
import type { CatalogItem } from "@/lib/catalog";
import { listBookmarks, subscribeBookmarks } from "@/lib/soloBookmarks";
import { hydrateReviewTextsFromDiary } from "@/lib/letterboxd";
import {
  listReviews,
  subscribeReviews,
  type ReviewEntry,
} from "@/lib/soloReviews";
import {
  listWatched,
  subscribeWatched,
  type WatchedEntry,
} from "@/lib/soloWatched";
import { useTvHomeFocusRail } from "@/lib/tvFocus";

type BookmarksTab = "saved" | "watched" | "reviews";

/** Bookmarks / watched / reviews lists without SoloShell (for pages + party overlay). */
export function SoloBookmarksPanel() {
  const tv = useTvMode();
  const [tab, setTab] = useState<BookmarksTab>("saved");
  const [saved, setSaved] = useState<CatalogItem[]>([]);
  const [watched, setWatched] = useState<WatchedEntry[]>([]);
  const [reviews, setReviews] = useState<ReviewEntry[]>([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const sync = () => {
      setSaved(listBookmarks());
      setWatched(listWatched());
      setReviews(listReviews());
      setReady(true);
    };
    sync();
    const unsubSaved = subscribeBookmarks(sync);
    const unsubWatched = subscribeWatched(sync);
    const unsubReviews = subscribeReviews(sync);
    return () => {
      unsubSaved();
      unsubWatched();
      unsubReviews();
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const n = await hydrateReviewTextsFromDiary();
        if (!cancelled && n > 0) {
          setReviews(listReviews());
        }
      } catch {
        /* ignore */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useTvHomeFocusRail(tv, ready);

  const items: CatalogItem[] =
    tab === "saved" ? saved : tab === "watched" ? watched : reviews;

  const emptyTitle =
    tab === "saved"
      ? "No bookmarks yet"
      : tab === "watched"
        ? "No watched titles yet"
        : "No reviews yet";
  const emptySub =
    tab === "saved"
      ? "Open a title and tap Bookmark to save it here."
      : tab === "watched"
        ? "Finish a title (about 95% watched), or sync your Letterboxd diary from Settings → Integrations."
        : "Sync Letterboxd from Settings → Integrations to pull in ratings and written reviews. Hover a card to read your review.";

  return (
    <div className="solo-bookmarks">
      <div className="solo-bookmarks-hero">
        <div className="solo-bookmarks-hero-copy">
          <p className="solo-bookmarks-kicker">Saved library</p>
          <h1 className="solo-bookmarks-title">Bookmarks</h1>
          <p className="solo-bookmarks-sub">
            Saved titles, finished watches, and your Letterboxd reviews.
          </p>
        </div>
        <div className="solo-bookmarks-stat" aria-live="polite">
          <span className="solo-bookmarks-stat-value">{items.length}</span>
          <span className="solo-bookmarks-stat-label">
            {items.length === 1 ? "title" : "titles"}
          </span>
        </div>
      </div>

      <div
        className="solo-segment solo-bookmarks-tabs"
        role="tablist"
        aria-label="Bookmark lists"
        data-tv-zone="bookmarks-tabs"
      >
        <button
          type="button"
          role="tab"
          aria-selected={tab === "saved"}
          className={`solo-segment-item ${tab === "saved" ? "is-active" : ""}`}
          data-tv-card="1"
          tabIndex={0}
          onClick={() => setTab("saved")}
        >
          Saved
          <span className="solo-bookmarks-tab-count">{saved.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "watched"}
          className={`solo-segment-item ${
            tab === "watched" ? "is-active" : ""
          }`}
          data-tv-card="1"
          tabIndex={0}
          onClick={() => setTab("watched")}
        >
          Watched
          <span className="solo-bookmarks-tab-count">{watched.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "reviews"}
          className={`solo-segment-item ${
            tab === "reviews" ? "is-active" : ""
          }`}
          data-tv-card="1"
          tabIndex={0}
          onClick={() => setTab("reviews")}
        >
          Reviews
          <span className="solo-bookmarks-tab-count">{reviews.length}</span>
        </button>
      </div>

      {items.length === 0 ? (
        <div className="solo-bookmarks-empty" data-tv-zone="bookmarks-empty">
          <div className="solo-bookmarks-empty-icon" aria-hidden>
            <IconBookmarks />
          </div>
          <p className="solo-bookmarks-empty-title">{emptyTitle}</p>
          <p className="solo-bookmarks-empty-sub">{emptySub}</p>
        </div>
      ) : tab === "reviews" ? (
        <div
          className="solo-bookmarks-grid solo-bookmarks-grid-reviews"
          data-tv-zone="bookmarks"
          data-tv-grid="1"
        >
          {reviews.map((review) => (
            <SoloReviewFlipCard
              key={`reviews-${review.media_type}-${review.id}`}
              review={review}
            />
          ))}
        </div>
      ) : (
        <div
          className="solo-bookmarks-grid"
          data-tv-zone="bookmarks"
          data-tv-grid="1"
        >
          {items.map((item) => (
            <div
              key={`${tab}-${item.media_type}-${item.id}`}
              className="solo-bookmarks-card-wrap"
            >
              <SoloMediaCard item={item} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

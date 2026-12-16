"use client";

import { useEffect, useState, type MouseEvent } from "react";

import type { CatalogItem } from "@/lib/catalog";
import { soloTitlePath } from "@/lib/catalog";
import { stashTitleSeed } from "@/lib/titleOpen";
import { openTitlePayload } from "@/lib/titleOpen";
import {
  formatLetterboxdStars,
  type ReviewEntry,
} from "@/lib/soloReviews";
import {
  isWebOsBuild,
  isWebOsPackaged,
  resolveWebOsUrl,
  withTvParam,
  webOsNavigate,
} from "@/lib/webos";
import { rememberTvTitleExit } from "@/lib/tvReturn";

interface SoloReviewFlipCardProps {
  review: ReviewEntry;
}

export function SoloReviewFlipCard({ review }: SoloReviewFlipCardProps) {
  const item: CatalogItem = review;
  const path = soloTitlePath(item.media_type, item.id);
  const [href, setHref] = useState(path);
  const [flipped, setFlipped] = useState(false);
  const kind = item.media_type === "tv" ? "TV" : "Movie";
  const reviewBody = review.reviewText?.trim() || "";
  const hasText = reviewBody.length > 0;

  useEffect(() => {
    setHref(
      isWebOsPackaged() ? resolveWebOsUrl(path) : withTvParam(path)
    );
  }, [path]);

  const openTitle = (e: MouseEvent) => {
    if (isWebOsBuild() || isWebOsPackaged()) {
      e.preventDefault();
      rememberTvTitleExit(item.media_type, item.id);
      stashTitleSeed(item);
      if (isWebOsPackaged()) webOsNavigate(path);
      else window.location.assign(withTvParam(path));
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    openTitlePayload({
      media_type: item.media_type,
      id: item.id,
      seed: item,
    });
  };

  return (
    <div
      className={`solo-review-flip ${flipped ? "is-flipped" : ""} ${
        hasText ? "has-review" : ""
      }`}
      onMouseEnter={() => setFlipped(true)}
      onMouseLeave={() => setFlipped(false)}
      onFocus={() => setFlipped(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setFlipped(false);
        }
      }}
    >
      <div className="solo-review-flip-stage">
        <div className="solo-review-flip-inner">
          <div className="solo-review-flip-face solo-review-flip-front">
            <a
              href={href}
              className="solo-review-flip-poster-link"
              aria-label={
                hasText
                  ? `${item.title}. Hover to read your review.`
                  : item.title
              }
              data-tv-card="1"
              data-open-title="1"
              data-media-type={item.media_type}
              data-media-id={item.id}
              tabIndex={0}
              onClick={openTitle}
            >
              <div className="solo-poster">
                {item.poster_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={item.poster_url}
                    alt=""
                    className="h-full w-full object-cover"
                    loading="lazy"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center bg-white/5 text-xs text-white/40">
                    No poster
                  </div>
                )}
              </div>
            </a>
          </div>

          <div
            className="solo-review-flip-face solo-review-flip-back"
            aria-hidden={!flipped}
          >
            <div className="solo-review-flip-back-inner">
              <p className="solo-review-flip-back-stars">
                {formatLetterboxdStars(review.userRating)}
                <span className="solo-review-flip-back-rating">
                  {review.userRating.toFixed(1)}
                </span>
              </p>
              <p className="solo-review-flip-back-title">{item.title}</p>
              {hasText ? (
                <p className="solo-review-flip-back-text">{reviewBody}</p>
              ) : (
                <p className="solo-review-flip-back-empty">
                  No written review for this title, only a star rating.
                </p>
              )}
            </div>
          </div>
        </div>
      </div>

      <h3 className="solo-card-title">{item.title}</h3>
      <p className="solo-card-meta">
        {kind}
        {item.year ? ` · ${item.year}` : ""}
      </p>
      <p className="solo-bookmarks-review-stars" aria-hidden>
        <span className="solo-bookmarks-review-stars-glyphs">
          {formatLetterboxdStars(review.userRating)}
        </span>
      </p>
    </div>
  );
}

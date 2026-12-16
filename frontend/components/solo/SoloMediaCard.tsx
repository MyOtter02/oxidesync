"use client";

import { useEffect, useState, type MouseEvent } from "react";

import type { CatalogItem } from "@/lib/catalog";
import { soloTitlePath } from "@/lib/catalog";
import { openTitlePayload, stashTitleSeed } from "@/lib/titleOpen";
import { rememberTvTitleExit } from "@/lib/tvReturn";
import {
  isWebOsBuild,
  isWebOsPackaged,
  resolveWebOsUrl,
  withTvParam,
  webOsNavigate,
} from "@/lib/webos";

interface SoloMediaCardProps {
  item: CatalogItem;
  rank?: number;
  size?: "normal" | "ranked";
  /** Marks titles opened from the anime catalog for plugin routing. */
  contentKind?: "anime" | "general";
}

export function SoloMediaCard({
  item,
  rank,
  size = "normal",
  contentKind,
}: SoloMediaCardProps) {
  const path = soloTitlePath(
    item.media_type,
    item.id,
    contentKind === "anime" ? { contentKind: "anime" } : undefined
  );
  const [href, setHref] = useState(path);
  const kind = item.media_type === "tv" ? "TV" : "Movie";
  const meta = [kind, item.year, item.rating > 0 ? item.rating.toFixed(1) : null]
    .filter(Boolean)
    .join(" · ");
  const ranked = size === "ranked" || typeof rank === "number";

  useEffect(() => {
    setHref(
      isWebOsPackaged() ? resolveWebOsUrl(path) : withTvParam(path)
    );
  }, [path]);

  const openTitle = (e: MouseEvent) => {
    // webOS Magic Remote: prefer native <a> activation (same as dock).
    // JS modal is unreliable there — hard-navigate to /solo/title.
    if (isWebOsBuild() || isWebOsPackaged()) {
      e.preventDefault();
      rememberTvTitleExit(item.media_type, item.id);
      stashTitleSeed(item);
      if (isWebOsPackaged()) {
        webOsNavigate(path);
      } else {
        window.location.assign(withTvParam(path));
      }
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
      className={`solo-card group relative shrink-0 snap-start ${
        ranked ? "solo-card-ranked" : "solo-card-normal"
      }`}
    >
      <div className={`solo-card-media ${ranked ? "solo-card-media-ranked" : ""}`}>
        {typeof rank === "number" && (
          <span className="solo-rank" aria-hidden>
            {rank}
          </span>
        )}
        <div
          className={`solo-poster-frame ${ranked ? "solo-poster-frame-ranked" : ""}`}
        >
          <a
            href={href}
            className="solo-card-link"
            aria-label={`${item.title} ${meta}`}
            data-tv-card="1"
            data-open-title="1"
            data-media-type={item.media_type}
            data-media-id={item.id}
            tabIndex={0}
            onClick={openTitle}
          >
            <div className={`solo-poster ${ranked ? "solo-poster-ranked" : ""}`}>
              {item.poster_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={item.poster_url}
                  alt=""
                  loading="lazy"
                  draggable={false}
                />
              ) : (
                <div className="solo-poster-empty">
                  No poster
                </div>
              )}
            </div>
          </a>
        </div>
      </div>

      <a
        href={href}
        className="solo-card-link solo-card-link-text"
        tabIndex={-1}
        aria-hidden
        onClick={openTitle}
      >
        <h3 className="solo-card-title" title={item.title}>
          {item.title}
        </h3>
        <p className="solo-card-meta">
          {kind}
          {item.year ? ` · ${item.year}` : ""}
          {item.rating > 0 && (
            <>
              {" · "}
              <span className="solo-rating">★ {item.rating.toFixed(1)}</span>
            </>
          )}
        </p>
      </a>
    </div>
  );
}

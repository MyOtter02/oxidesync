"use client";

import { useEffect, useState } from "react";

import type { ContinueWatchingEntry } from "@/lib/soloContinueWatching";
import {
  clearContinueWatching,
  continueBarProgress,
  continueEntryToCatalogItem,
  formatContinueTime,
  listContinueWatching,
  removeContinueWatching,
  subscribeContinueWatching,
} from "@/lib/soloContinueWatching";
import { soloTitlePath } from "@/lib/catalog";
import { stashTitleSeed } from "@/lib/titleOpen";
import { openTitlePayload } from "@/lib/titleOpen";
import {
  isWebOsBuild,
  isWebOsPackaged,
  resolveWebOsUrl,
  webOsNavigate,
  withTvParam,
} from "@/lib/webos";
import { rememberTvTitleExit } from "@/lib/tvReturn";
import { useDragScroll } from "@/hooks/useDragScroll";

export function SoloContinueRow() {
  const [items, setItems] = useState<ContinueWatchingEntry[]>([]);
  const tv = isWebOsBuild();
  const scrollerRef = useDragScroll<HTMLDivElement>({ enabled: !tv });

  useEffect(() => {
    const sync = () => setItems(listContinueWatching());
    sync();
    const unsub = subscribeContinueWatching(sync);
    const onPageShow = () => sync();
    window.addEventListener("pageshow", onPageShow);
    document.addEventListener("visibilitychange", onPageShow);
    return () => {
      unsub();
      window.removeEventListener("pageshow", onPageShow);
      document.removeEventListener("visibilitychange", onPageShow);
    };
  }, []);

  if (items.length === 0) return null;

  return (
    <section className="solo-row solo-row-continue">
      <div className="solo-row-header">
        <h2 className="solo-row-title">Continue Watching…</h2>
        <button
          type="button"
          className="solo-continue-clear"
          data-tv-card="1"
          onClick={() => clearContinueWatching()}
        >
          Clear all
        </button>
      </div>
      <div className="solo-row-track">
        <div
          ref={scrollerRef}
          className="solo-row-scroller"
          data-tv-zone="continue-watching"
        >
          {items.map((entry) => (
            <ContinueCard
              key={`${entry.media_type}-${entry.id}`}
              entry={entry}
              onRemove={() =>
                removeContinueWatching(entry.media_type, entry.id)
              }
            />
          ))}
        </div>
      </div>
    </section>
  );
}

function ContinueCard({
  entry,
  onRemove,
}: {
  entry: ContinueWatchingEntry;
  onRemove: () => void;
}) {
  const tv = isWebOsBuild();
  const item = continueEntryToCatalogItem(entry);
  const titlePath = soloTitlePath(entry.media_type, entry.id);
  const [href, setHref] = useState(titlePath);
  const kind = entry.media_type === "tv" ? "TV" : "Movie";
  const epLabel =
    entry.media_type === "tv"
      ? `S${entry.season ?? 1}E${entry.episode ?? 1}`
      : null;
  const pct = Math.round(continueBarProgress(entry) * 100);
  const timeLabel =
    entry.currentTime > 5 ? formatContinueTime(entry.currentTime) : null;

  useEffect(() => {
    setHref(isWebOsPackaged() ? resolveWebOsUrl(titlePath) : titlePath);
  }, [titlePath]);

  const openDetails = () => {
    rememberTvTitleExit(entry.media_type, entry.id);
    // TV uses title page (in-shell modal is disabled on webOS).
    if (tv) {
      stashTitleSeed(item);
      if (isWebOsPackaged()) webOsNavigate(titlePath);
      else window.location.assign(withTvParam(titlePath));
      return;
    }
    // Desktop: modal with Play + Play on TV.
    const opened = openTitlePayload({
      media_type: entry.media_type,
      id: entry.id,
      seed: item,
    });
    if (!opened) window.location.assign(titlePath);
  };

  return (
    <div className="solo-card solo-card-normal solo-card-continue group relative shrink-0 snap-start">
      <a
        href={href}
        className="solo-card-link"
        aria-label={`Continue ${entry.title}${epLabel ? ` ${epLabel}` : ""}`}
        data-tv-card="1"
        data-open-title="1"
        data-media-type={entry.media_type}
        data-media-id={entry.id}
        tabIndex={0}
        onClick={(e) => {
          e.preventDefault();
          openDetails();
        }}
      >
        <div className="solo-card-media">
          <div className="solo-poster-frame">
            <div className="solo-poster">
              {entry.poster_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={entry.poster_url}
                  alt=""
                  loading="lazy"
                  draggable={false}
                />
              ) : (
                <div className="solo-poster-empty">
                  No poster
                </div>
              )}
              <div className="solo-continue-progress" aria-hidden>
                <span style={{ width: `${pct}%` }} />
              </div>
            </div>
          </div>
        </div>
        <h3 className="solo-card-title">{entry.title}</h3>
        <p className="solo-card-meta">
          {kind}
          {epLabel ? ` · ${epLabel}` : ""}
          {timeLabel ? ` · ${timeLabel}` : entry.duration > 0 ? ` · ${pct}%` : ""}
        </p>
      </a>

      {!tv && (
        <button
          type="button"
          className="solo-continue-remove"
          aria-label={`Remove ${item.title} from Continue Watching`}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onRemove();
          }}
        >
          ×
        </button>
      )}
    </div>
  );
}

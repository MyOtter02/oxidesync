"use client";

import { useEffect, useMemo, useState } from "react";

import { AppLink } from "@/components/AppLink";
import type { CatalogItem, CatalogMediaType } from "@/lib/catalog";
import {
  getContinueWatching,
  upsertContinueWatching,
} from "@/lib/soloContinueWatching";
import { canUseTvMacWatch, tvMacWatchPath } from "@/lib/tvWatch";

import { IconHome } from "./SoloIcons";

interface SoloTvPlayerProps {
  media: CatalogMediaType;
  id: number;
  season?: number;
  episode?: number;
  title?: string;
  detail?: CatalogItem | null;
  resumeSeconds?: number;
}

/**
 * Navigates to the Mac-hosted HLS/relay watch page (proxy required).
 * Season/episode is chosen on the title page before arriving here.
 */
export function SoloTvPlayer({
  media,
  id,
  season = 1,
  episode = 1,
  title,
  detail = null,
  resumeSeconds,
}: SoloTvPlayerProps) {
  const macOk = canUseTvMacWatch();
  const [error, setError] = useState<string | null>(null);

  const macPlayerUrl = useMemo(
    () => tvMacWatchPath(media, id, season, episode, resumeSeconds),
    [media, id, season, episode, resumeSeconds]
  );

  useEffect(() => {
    if (detail) {
      const existing = getContinueWatching(media, id);
      const sameEpisode =
        media !== "tv" ||
        (existing?.season === season && existing?.episode === episode);
      const resumeAt =
        typeof resumeSeconds === "number" && resumeSeconds > 5
          ? resumeSeconds
          : sameEpisode && existing && existing.currentTime > 5
            ? existing.currentTime
            : 0;
      // Seed Continue Watching as soon as play starts on TV.
      upsertContinueWatching({
        item: detail,
        season,
        episode,
        currentTime: resumeAt,
        duration: sameEpisode && existing ? existing.duration : 0,
        force: true,
        preservePosition: sameEpisode,
        forceReplaceTime: resumeAt > 5 || !sameEpisode,
      });
    }
    if (!macOk) {
      setError(
        "The Mac TV proxy on :3005 is required. Start it in LG TV setup (it keeps running after you quit Oxidesync)."
      );
      return;
    }
    // Top-level navigation so video paints (iframe from file:// → black video + audio).
    window.location.replace(macPlayerUrl);
  }, [macOk, macPlayerUrl, detail, season, episode, media, id, resumeSeconds]);

  return (
    <div className="solo-shell solo-watch-shell solo-watch-tv">
      <AppLink
        href="/solo/"
        className="solo-tv-back"
        title="Home"
        aria-label="Home"
      >
        <IconHome />
      </AppLink>

      <div className="solo-tv-loading-veil" aria-live="polite">
        <div className="solo-tv-player-spin" />
        <p className="solo-tv-player-title">
          {error ? "Playback unavailable" : "Opening…"}
        </p>
        <p className="solo-tv-player-muted">
          {error ||
            (media === "tv"
              ? `${title || "Series"} · S${season}E${episode}`
              : title || "Opening player")}
        </p>
      </div>
    </div>
  );
}

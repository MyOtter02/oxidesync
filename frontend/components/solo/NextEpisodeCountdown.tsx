"use client";

import { useEffect, useRef, useState } from "react";

import type { NextEpisodeRef } from "@/lib/soloNextEpisode";

const DEFAULT_SECONDS = 10;

export function NextEpisodeCountdown({
  next,
  seconds = DEFAULT_SECONDS,
  onPlay,
  onCancel,
}: {
  next: NextEpisodeRef;
  seconds?: number;
  onPlay: () => void;
  onCancel: () => void;
}) {
  const [left, setLeft] = useState(seconds);
  const onPlayRef = useRef(onPlay);
  onPlayRef.current = onPlay;
  const firedRef = useRef(false);

  useEffect(() => {
    setLeft(seconds);
    firedRef.current = false;
  }, [seconds, next.season, next.episode]);

  useEffect(() => {
    if (left > 0) {
      const t = window.setTimeout(() => setLeft((n) => n - 1), 1000);
      return () => window.clearTimeout(t);
    }
    if (firedRef.current) return;
    firedRef.current = true;
    onPlayRef.current();
  }, [left]);

  const progress = Math.max(0, Math.min(1, left / Math.max(1, seconds)));

  return (
    <div
      className="oxide-next-episode"
      role="dialog"
      aria-label="Next episode"
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="oxide-next-episode-card">
        {next.stillUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            className="oxide-next-episode-still"
            src={next.stillUrl}
            alt=""
          />
        ) : (
          <div className="oxide-next-episode-still is-empty" aria-hidden>
            S{next.season}E{next.episode}
          </div>
        )}
        <div className="oxide-next-episode-copy">
          <p className="oxide-next-episode-kicker">
            Next episode · {left}s
          </p>
          <p className="oxide-next-episode-title">
            S{next.season}E{next.episode}
            {next.name ? ` · ${next.name}` : ""}
          </p>
          <div className="oxide-next-episode-actions">
            <button
              type="button"
              className="solo-btn-primary oxide-next-episode-play"
              data-oxide="next-episode"
              onClick={onPlay}
            >
              Play now
            </button>
            <button
              type="button"
              className="solo-btn-secondary oxide-next-episode-cancel"
              onClick={onCancel}
            >
              Cancel
            </button>
          </div>
        </div>
        <div
          className="oxide-next-episode-bar"
          aria-hidden
          style={{ transform: `scaleX(${progress})` }}
        />
      </div>
    </div>
  );
}

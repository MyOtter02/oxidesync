"use client";

import { forwardRef } from "react";

interface VideoPlayerProps {
  src: string | null;
  hlsUrl?: string | null;
  showPlaceholder?: boolean;
  onPlay: () => void;
  onPause: () => void;
  onSeeked: () => void;
  onEnded?: () => void;
}

export const VideoPlayer = forwardRef<HTMLVideoElement, VideoPlayerProps>(
  function VideoPlayer(
    { src, hlsUrl, showPlaceholder, onPlay, onPause, onSeeked, onEnded },
    ref
  ) {
    const isHls = !!hlsUrl;

    if (!src && !hlsUrl) {
      if (showPlaceholder) {
        return (
          <div className="flex h-full w-full items-center justify-center bg-black">
            <p className="text-gray-400">No video selected yet</p>
          </div>
        );
      }
      return <div className="h-full w-full bg-black" />;
    }

    return (
      <video
        ref={ref}
        src={isHls ? undefined : (src ?? undefined)}
        className="h-full w-full object-contain bg-black"
        preload="metadata"
        playsInline
        // AirPlay / remote playback (YouTube-style cast to TVs on the LAN).
        {...{ "x-webkit-airplay": "allow" }}
        disableRemotePlayback={false}
        crossOrigin="anonymous"
        onPlay={onPlay}
        onPause={onPause}
        onSeeked={onSeeked}
        onEnded={onEnded}
      />
    );
  }
);

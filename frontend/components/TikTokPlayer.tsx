"use client";

import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";

import type { EmbedPlayerHandle } from "@/lib/embedPlayer";
import { extractTikTokVideoId, tiktokEmbedUrl } from "@/lib/tiktok";

interface TikTokPlayerProps {
  embedUrl: string;
  onPlay: () => void;
  onPause: () => void;
  onSeeked: () => void;
}

export const TikTokPlayer = forwardRef<EmbedPlayerHandle, TikTokPlayerProps>(
  function TikTokPlayer({ embedUrl, onPlay, onPause, onSeeked }, ref) {
    const [ready, setReady] = useState(false);
    const [playing, setPlaying] = useState(false);
    const suppressEventsRef = useRef(false);
    const onPlayRef = useRef(onPlay);
    const onPauseRef = useRef(onPause);
    const onSeekedRef = useRef(onSeeked);

    onPlayRef.current = onPlay;
    onPauseRef.current = onPause;
    onSeekedRef.current = onSeeked;

    const videoId = extractTikTokVideoId(embedUrl);
    const [src, setSrc] = useState(() =>
      videoId ? tiktokEmbedUrl(videoId, false) : embedUrl
    );

    useEffect(() => {
      const id = extractTikTokVideoId(embedUrl);
      setReady(false);
      setPlaying(false);
      setSrc(id ? tiktokEmbedUrl(id, false) : embedUrl);
    }, [embedUrl]);

    useImperativeHandle(
      ref,
      () => ({
        play: () => {
          if (!videoId) return;
          suppressEventsRef.current = true;
          setPlaying(true);
          setSrc(tiktokEmbedUrl(videoId, true));
          window.setTimeout(() => {
            suppressEventsRef.current = false;
            onPlayRef.current();
          }, 400);
        },
        pause: () => {
          if (!videoId) return;
          suppressEventsRef.current = true;
          setPlaying(false);
          setSrc(tiktokEmbedUrl(videoId, false));
          window.setTimeout(() => {
            suppressEventsRef.current = false;
            onPauseRef.current();
          }, 400);
        },
        seek: () => {
          onSeekedRef.current();
        },
        setVolume: () => undefined,
        setMuted: () => undefined,
        getCurrentTime: () => 0,
        getDuration: () => 0,
        getVolume: () => 1,
        getMuted: () => false,
        isReady: () => ready,
        setPlaybackEventsSuppressed: (suppressed: boolean) => {
          suppressEventsRef.current = suppressed;
        },
      }),
      [ready, videoId]
    );

    if (!videoId) {
      return (
        <div className="flex h-full w-full items-center justify-center bg-black text-sm text-gray-400">
          Invalid TikTok link
        </div>
      );
    }

    return (
      <div className="pointer-events-none flex h-full w-full items-center justify-center bg-black p-4">
        <iframe
          key={src}
          src={src}
          title="TikTok player"
          className="h-full max-h-[min(100%,40rem)] w-full max-w-sm rounded-xl border-0 bg-black"
          allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
          loading="lazy"
          onLoad={() => setReady(true)}
        />
        {playing && (
          <span className="sr-only" aria-live="polite">
            Playing
          </span>
        )}
      </div>
    );
  }
);

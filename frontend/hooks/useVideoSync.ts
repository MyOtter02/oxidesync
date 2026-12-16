"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import type { PlaybackState } from "@/types";

/** Drift threshold in seconds — guests auto-correct beyond this. */
const DRIFT_THRESHOLD = 0.25;

interface UseVideoSyncOptions {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  isHost: boolean;
  onHostPlay: (time: number) => void;
  onHostPause: (time: number) => void;
  onHostSeek: (time: number) => void;
}

/** Skip drift correction while video is loading or buffering. */
function isVideoReady(video: HTMLVideoElement): boolean {
  return (
    video.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA &&
    !video.seeking &&
    isFinite(video.duration) &&
    video.duration > 0
  );
}

export function useVideoSync({
  videoRef,
  isHost,
  onHostPlay,
  onHostPause,
  onHostSeek,
}: UseVideoSyncOptions) {
  const [playback, setPlayback] = useState<PlaybackState>({
    time: 0,
    playing: false,
  });
  const [syncStatus, setSyncStatus] = useState<"synced" | "drifting" | "correcting">(
    "synced"
  );
  const isApplyingRemote = useRef(false);
  const lastDrift = useRef(0);

  const getCurrentTime = useCallback(() => {
    return videoRef.current?.currentTime ?? 0;
  }, [videoRef]);

  /** Apply remote playback command (guest follows host). */
  const applyRemote = useCallback(
    (state: PlaybackState, forceSeek = false) => {
      const video = videoRef.current;
      if (!video || isHost) return;

      // Don't fight the player while it buffers or loads
      if (!forceSeek && !isVideoReady(video)) {
        setSyncStatus("synced");
        return;
      }

      const drift = Math.abs(video.currentTime - state.time);
      lastDrift.current = drift;

      if (drift > DRIFT_THRESHOLD || forceSeek) {
        if (!isVideoReady(video) && !forceSeek) return;
        setSyncStatus("correcting");
        isApplyingRemote.current = true;
        video.currentTime = state.time;
        isApplyingRemote.current = false;
      } else if (drift > 0.05) {
        setSyncStatus("drifting");
      } else {
        setSyncStatus("synced");
      }

      if (state.playing && video.paused) {
        void video.play().catch(() => undefined);
      } else if (!state.playing && !video.paused) {
        video.pause();
      }

      setPlayback(state);
    },
    [videoRef, isHost]
  );

  const handlePlay = useCallback(() => {
    if (isApplyingRemote.current || !isHost) return;
    const time = getCurrentTime();
    setPlayback({ time, playing: true });
    onHostPlay(time);
  }, [isHost, getCurrentTime, onHostPlay]);

  const handlePause = useCallback(() => {
    if (isApplyingRemote.current || !isHost) return;
    const time = getCurrentTime();
    setPlayback({ time, playing: false });
    onHostPause(time);
  }, [isHost, getCurrentTime, onHostPause]);

  const handleSeeked = useCallback(() => {
    if (isApplyingRemote.current || !isHost) return;
    const time = getCurrentTime();
    setPlayback((prev) => ({ ...prev, time }));
    onHostSeek(time);
  }, [isHost, getCurrentTime, onHostSeek]);

  const hostPlay = useCallback(() => {
    const video = videoRef.current;
    if (!video || !isHost) return;
    void video.play().catch(() => undefined);
    handlePlay();
  }, [videoRef, isHost, handlePlay]);

  const hostPause = useCallback(() => {
    const video = videoRef.current;
    if (!video || !isHost) return;
    video.pause();
    handlePause();
  }, [videoRef, isHost, handlePause]);

  const hostSeek = useCallback(
    (time: number) => {
      const video = videoRef.current;
      if (!video || !isHost) return;
      video.currentTime = time;
      onHostSeek(time);
      setPlayback((prev) => ({ ...prev, time }));
    },
    [videoRef, isHost, onHostSeek]
  );

  const hostSkip = useCallback(
    (delta: number) => {
      const video = videoRef.current;
      if (!video || !isHost) return;
      const time = Math.max(0, Math.min(video.duration || Infinity, video.currentTime + delta));
      hostSeek(time);
    },
    [videoRef, isHost, hostSeek]
  );

  /** Periodic drift check for guests (complements 3s state broadcasts). */
  useEffect(() => {
    if (isHost) return;

    const interval = setInterval(() => {
      const video = videoRef.current;
      if (!video || !playback.playing) return;
      if (!isVideoReady(video)) return;

      const drift = Math.abs(video.currentTime - playback.time);
      if (drift > DRIFT_THRESHOLD) {
        applyRemote(playback, true);
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [isHost, playback, videoRef, applyRemote]);

  return {
    playback,
    syncStatus,
    lastDrift: lastDrift.current,
    applyRemote,
    handlePlay,
    handlePause,
    handleSeeked,
    hostPlay,
    hostPause,
    hostSeek,
    hostSkip,
    setPlayback,
  };
}

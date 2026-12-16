"use client";

import { useCallback, useEffect, useState } from "react";

import type { EmbedPlayerHandle } from "@/lib/embedPlayer";
import { loadPlayerVolume, savePlayerVolume } from "@/lib/playerVolume";

interface UsePlayerVolumeOptions {
  kind: "video" | "embed";
  videoRef: React.RefObject<HTMLVideoElement | null>;
  embedRef: React.RefObject<EmbedPlayerHandle | null>;
}

export function usePlayerVolume({
  kind,
  videoRef,
  embedRef,
}: UsePlayerVolumeOptions) {
  const [volume, setVolumeState] = useState(1);
  const [muted, setMutedState] = useState(false);

  useEffect(() => {
    const saved = loadPlayerVolume();
    setVolumeState(saved.volume);
    setMutedState(saved.muted);
  }, []);

  const apply = useCallback(
    (vol: number, mute: boolean) => {
      if (kind === "embed") {
        const player = embedRef.current;
        if (!player) return;
        player.setVolume(vol);
        player.setMuted(mute);
        return;
      }
      const video = videoRef.current;
      if (!video) return;
      video.volume = vol;
      video.muted = mute;
    },
    [kind, videoRef, embedRef]
  );

  useEffect(() => {
    apply(volume, muted);
  }, [volume, muted, apply, kind]);

  const persist = useCallback((vol: number, mute: boolean) => {
    savePlayerVolume(vol, mute);
  }, []);

  const setVolume = useCallback(
    (vol: number) => {
      const next = Math.max(0, Math.min(1, vol));
      const nextMuted = next === 0;
      setVolumeState(next);
      setMutedState(nextMuted);
      persist(next, nextMuted);
      apply(next, nextMuted);
    },
    [apply, persist]
  );

  const toggleMute = useCallback(() => {
    setMutedState((prev) => {
      const next = !prev;
      persist(volume, next);
      apply(volume, next);
      return next;
    });
  }, [apply, persist, volume]);

  return { volume, muted, setVolume, toggleMute };
}

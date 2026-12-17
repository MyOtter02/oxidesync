"use client";

import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";

import { usePrivacyEgress } from "@/hooks/usePrivacyEgress";
import type { EmbedPlayerHandle } from "@/lib/embedPlayer";
import type { StreamPluginPlayerProps } from "@/lib/plugins/players";
import { streamEmbedReferrerPolicy } from "@/lib/privacyEmbed";

import {
  CINESRC_ORIGIN,
  normalizeEmbedUrl,
  sendEmbedHostCommand,
} from "./embed";

/** Sync iframe player for the CineSrc community plugin. */
export const CineSrcPlayer = forwardRef<EmbedPlayerHandle, StreamPluginPlayerProps>(
  function CineSrcPlayer(
    {
      embedUrl,
      lastServer = null,
      volume,
      muted,
      mutePlaybackEvents = false,
      interactive = false,
      autoplay = true,
      onPlay,
      onPause,
      onSeeked,
      onTimeUpdate,
      onEnded,
      onError,
      onSourceUsed,
    },
    ref
  ) {
    const iframeRef = useRef<HTMLIFrameElement>(null);
    const privacy = usePrivacyEgress();
    const [ready, setReady] = useState(false);
    const [currentTime, setCurrentTime] = useState(0);
    const [duration, setDuration] = useState(0);
    const volumeRef = useRef(volume);
    const mutedRef = useRef(muted);
    const applyingRemote = useRef(false);
    const mutePlaybackEventsRef = useRef(mutePlaybackEvents);

    volumeRef.current = volume;
    mutedRef.current = muted;
    mutePlaybackEventsRef.current = mutePlaybackEvents;

    const src = normalizeEmbedUrl(embedUrl, {
      controlsEnabled: interactive,
      autoplay,
      lastServer: lastServer || undefined,
      prioritizeLastServer: Boolean(lastServer),
    });

    useImperativeHandle(ref, () => ({
      play: () => sendEmbedHostCommand(iframeRef.current, "play"),
      pause: () => sendEmbedHostCommand(iframeRef.current, "pause"),
      seek: (time: number) =>
        sendEmbedHostCommand(iframeRef.current, "seek", [time]),
      setVolume: (vol: number) => {
        const v = Math.max(0, Math.min(1, vol));
        sendEmbedHostCommand(iframeRef.current, "setVolume", [v]);
      },
      setMuted: (m: boolean) => {
        sendEmbedHostCommand(iframeRef.current, "setMuted", [m]);
      },
      getCurrentTime: () => currentTime,
      getDuration: () => duration,
      getVolume: () => volumeRef.current,
      getMuted: () => mutedRef.current,
      isReady: () => ready,
      setPlaybackEventsSuppressed: (suppressed: boolean) => {
        applyingRemote.current = suppressed;
      },
    }));

    useEffect(() => {
      volumeRef.current = volume;
      mutedRef.current = muted;
      if (!ready) return;
      sendEmbedHostCommand(iframeRef.current, "setVolume", [volume]);
      sendEmbedHostCommand(iframeRef.current, "setMuted", [muted]);
    }, [volume, muted, ready]);

    useEffect(() => {
      const onMessage = (event: MessageEvent) => {
        if (event.origin !== CINESRC_ORIGIN) return;
        const data = event.data as {
          type?: string;
          currentTime?: number;
          duration?: number;
          volume?: number;
          muted?: boolean;
          playbackRate?: number;
          error?: string;
          time?: number;
          season?: number;
          episode?: number;
          internalNavigation?: boolean;
          source?: string;
          sourceId?: string;
        };
        if (!data?.type?.startsWith("cinesrc:")) return;

        switch (data.type) {
          case "cinesrc:ready":
            setReady(true);
            sendEmbedHostCommand(iframeRef.current, "setVolume", [
              volumeRef.current,
            ]);
            sendEmbedHostCommand(iframeRef.current, "setMuted", [
              mutedRef.current,
            ]);
            if (autoplay) {
              sendEmbedHostCommand(iframeRef.current, "play");
              if (!applyingRemote.current && !mutePlaybackEventsRef.current) {
                onPlay();
              }
            }
            break;
          case "cinesrc:loadedmetadata":
            if (typeof data.duration === "number" && data.duration > 0) {
              setDuration(data.duration);
            }
            break;
          case "cinesrc:timeupdate":
            if (typeof data.currentTime === "number") {
              setCurrentTime(data.currentTime);
            }
            if (typeof data.duration === "number" && data.duration > 0) {
              setDuration(data.duration);
            }
            onTimeUpdate?.(data.currentTime ?? 0, data.duration ?? duration);
            break;
          case "cinesrc:play":
            if (!applyingRemote.current && !mutePlaybackEventsRef.current) onPlay();
            break;
          case "cinesrc:pause":
            if (!applyingRemote.current && !mutePlaybackEventsRef.current) onPause();
            break;
          case "cinesrc:ended":
            if (!applyingRemote.current && !mutePlaybackEventsRef.current) {
              onPause();
            }
            onEnded?.();
            break;
          case "cinesrc:seeking":
            // no-op for now (useful for UI later)
            break;
          case "cinesrc:seeked":
            if (!applyingRemote.current && !mutePlaybackEventsRef.current) onSeeked();
            break;
          case "cinesrc:volumechange":
            break;
          case "cinesrc:ratechange":
            break;
          case "cinesrc:nextepisode":
            // App can optionally react later; do not reload iframe when internalNavigation=true.
            break;
          case "cinesrc:skipintro":
            if (typeof data.time === "number") {
              setCurrentTime(data.time);
            }
            // Autoskip / Skip Intro is a seek — keep party sync aligned.
            if (!applyingRemote.current && !mutePlaybackEventsRef.current) {
              onSeeked();
            }
            break;
          case "cinesrc:sourceused":
            onSourceUsed?.({
              source: data.source,
              sourceId: data.sourceId,
            });
            break;
          case "cinesrc:close":
            break;
          case "cinesrc:error":
            if (data.error) onError?.(data.error);
            break;
          case "cinesrc:response":
            break;
        }
      };

      window.addEventListener("message", onMessage);
      return () => window.removeEventListener("message", onMessage);
    }, [
      autoplay,
      duration,
      onPlay,
      onPause,
      onSeeked,
      onTimeUpdate,
      onEnded,
      onError,
      onSourceUsed,
    ]);

    useEffect(() => {
      setReady(false);
      setCurrentTime(0);
      setDuration(0);
    }, [src]);

    return (
      <iframe
        ref={iframeRef}
        key={`cinesrc-${privacy.privacy ? "priv" : "std"}`}
        src={src}
        title="Stream player"
        className={`${interactive ? "pointer-events-auto" : "pointer-events-none"} h-full w-full border-0 bg-black`}
        allow="autoplay; fullscreen; picture-in-picture; encrypted-media; clipboard-write"
        allowFullScreen
        referrerPolicy={streamEmbedReferrerPolicy(src)}
        loading="eager"
      />
    );
  }
);

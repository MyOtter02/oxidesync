"use client";

import {
  forwardRef,
  useImperativeHandle,
  useRef,
} from "react";

import { usePrivacyEgress } from "@/hooks/usePrivacyEgress";
import { sendEmbedCommand } from "@/lib/embedControl";
import type { EmbedPlayerHandle } from "@/lib/embedPlayer";
import { streamEmbedReferrerPolicy } from "@/lib/privacyEmbed";

interface GenericEmbedPlayerProps {
  embedUrl: string;
  title?: string;
  interactive?: boolean;
}

function isCinextreamUrl(url: string): boolean {
  return /cinextream\.(cc|net)\//i.test(url);
}

/** Best-effort control for declarative embeds (cinextream W2G + generic payloads). */
function sendDeclarativeCommand(
  iframe: HTMLIFrameElement | null,
  command: "play" | "pause" | "seek",
  time?: number
) {
  if (!iframe?.contentWindow) return;

  if (isCinextreamUrl(iframe.src || "")) {
    const payload = {
      target: "cinextream",
      cmd: command,
      ...(typeof time === "number" ? { time } : {}),
      ...(command === "seek" ? { playing: true } : {}),
    };
    try {
      iframe.contentWindow.postMessage(payload, "https://cinextream.cc");
    } catch {
      /* ignore */
    }
    try {
      iframe.contentWindow.postMessage(payload, "*");
    } catch {
      /* ignore */
    }
    try {
      iframe.contentWindow.postMessage(
        { type: "video_control", action: command, time },
        "*"
      );
    } catch {
      /* ignore */
    }
    return;
  }

  sendEmbedCommand(
    iframe,
    command,
    typeof time === "number" ? [time] : []
  );
}

/** Fallback iframe player for declarative stream plugins. */
export const GenericEmbedPlayer = forwardRef<
  EmbedPlayerHandle,
  GenericEmbedPlayerProps
>(function GenericEmbedPlayer({ embedUrl, title, interactive = true }, ref) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const privacy = usePrivacyEgress();
  const referrerPolicy = streamEmbedReferrerPolicy(embedUrl);

  useImperativeHandle(ref, () => ({
    play: () => sendDeclarativeCommand(iframeRef.current, "play"),
    pause: () => sendDeclarativeCommand(iframeRef.current, "pause"),
    seek: (time: number) =>
      sendDeclarativeCommand(iframeRef.current, "seek", time),
    setVolume: () => undefined,
    setMuted: () => undefined,
    getCurrentTime: () => 0,
    getDuration: () => 0,
    getVolume: () => 1,
    getMuted: () => false,
    isReady: () => true,
  }));

  return (
    <iframe
      ref={iframeRef}
      key={`embed-${privacy.privacy ? "priv" : "std"}`}
      className="h-full w-full border-0"
      src={embedUrl}
      title={title || "Stream"}
      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
      allowFullScreen
      referrerPolicy={referrerPolicy}
      style={{ pointerEvents: interactive ? "auto" : "none" }}
    />
  );
});

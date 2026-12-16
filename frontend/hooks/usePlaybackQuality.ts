"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { useHlsQuality } from "@/hooks/useHlsQuality";
import { useStreamQuality } from "@/hooks/useStreamQuality";
import { resolveVideoLink, videoUrl } from "@/lib/api";
import { loadVideoPageUrl } from "@/lib/videoQualities";
import type { VideoQualityOption } from "@/types";

interface UsePlaybackQualityOptions {
  roomId: string;
  code: string;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  hasVideo: boolean;
  videoIsEmbed: boolean;
  videoIsHls: boolean;
  videoQualities: VideoQualityOption[];
  setVideoQualities: (qualities: VideoQualityOption[]) => void;
}

export function usePlaybackQuality({
  roomId,
  code,
  videoRef,
  hasVideo,
  videoIsEmbed,
  videoIsHls,
  videoQualities,
  setVideoQualities,
}: UsePlaybackQualityOptions) {
  const streamQuality = useStreamQuality(videoQualities);
  const fetchedPageUrlRef = useRef<string | null>(null);
  const [fetchingQualities, setFetchingQualities] = useState(false);

  const isHlsVideo =
    hasVideo &&
    !videoIsEmbed &&
    (videoIsHls || streamQuality.isHls);

  const playbackHlsUrl = isHlsVideo
    ? videoUrl(roomId, code, streamQuality.qualityId)
    : null;

  const hlsQuality = useHlsQuality(videoRef, playbackHlsUrl, isHlsVideo);
  const useStream = streamQuality.showPicker;

  useEffect(() => {
    if (!hasVideo || videoIsEmbed || videoQualities.length > 0) return;

    const pageUrl = loadVideoPageUrl(roomId);
    if (!pageUrl || fetchedPageUrlRef.current === pageUrl) return;

    fetchedPageUrlRef.current = pageUrl;
    let cancelled = false;
    setFetchingQualities(true);

    void resolveVideoLink(roomId, code, pageUrl)
      .then((result) => {
        if (!cancelled && result.qualities?.length) {
          setVideoQualities(result.qualities);
        }
      })
      .catch(() => {
        fetchedPageUrlRef.current = null;
      })
      .finally(() => {
        if (!cancelled) setFetchingQualities(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    hasVideo,
    videoIsEmbed,
    videoQualities.length,
    roomId,
    code,
    setVideoQualities,
  ]);

  return useMemo(() => {
    const useHls = !useStream && hlsQuality.options.length > 1;

    const showQualityPicker =
      hasVideo &&
      !videoIsEmbed &&
      (useStream || useHls || videoIsHls || fetchingQualities);

    const qualityOptions = useStream
      ? streamQuality.options
      : hlsQuality.options;

    const qualityLevel = useStream
      ? streamQuality.currentLevel
      : hlsQuality.currentLevel;

    const onQualityChange = useStream
      ? streamQuality.setQuality
      : useHls
        ? hlsQuality.setQuality
        : undefined;

    return {
      showQualityPicker,
      qualityOptions,
      qualityLevel,
      onQualityChange,
      qualityLoading: fetchingQualities,
      streamQuality,
      isHlsVideo,
      playbackHlsUrl,
    };
  }, [
    streamQuality,
    hlsQuality,
    hasVideo,
    videoIsEmbed,
    videoIsHls,
    useStream,
    fetchingQualities,
    isHlsVideo,
    playbackHlsUrl,
  ]);
}

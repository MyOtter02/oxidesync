"use client";

import Hls, { type Level } from "hls.js";
import { useCallback, useEffect, useRef, useState } from "react";

export interface QualityOption {
  id: number;
  label: string;
}

function formatLevelLabel(level: Level): string {
  if (level.height) return `${level.height}p`;
  if (level.bitrate) return `${Math.round(level.bitrate / 1000)} kbps`;
  return "Ukendt";
}

function buildOptions(levels: Level[]): QualityOption[] {
  const sorted = levels
    .map((level, index) => ({ level, index }))
    .sort((a, b) => (b.level.height ?? 0) - (a.level.height ?? 0))
    .map(({ level, index }) => ({
      id: index,
      label: formatLevelLabel(level),
    }));

  return [{ id: -1, label: "Auto" }, ...sorted];
}

export function useHlsQuality(
  videoRef: React.RefObject<HTMLVideoElement | null>,
  hlsUrl: string | null | undefined,
  enabled: boolean
) {
  const hlsRef = useRef<Hls | null>(null);
  const loadedUrlRef = useRef<string | null>(null);
  const [options, setOptions] = useState<QualityOption[]>([]);
  const [currentLevel, setCurrentLevel] = useState(-1);

  useEffect(() => {
    if (!enabled || !hlsUrl) {
      loadedUrlRef.current = null;
      setOptions([]);
      setCurrentLevel(-1);
      return;
    }

    if (loadedUrlRef.current === hlsUrl && hlsRef.current) {
      return;
    }

    let cancelled = false;
    let retryTimer: ReturnType<typeof setInterval> | null = null;

    const cleanup = () => {
      hlsRef.current?.destroy();
      hlsRef.current = null;
      loadedUrlRef.current = null;
      setOptions([]);
      setCurrentLevel(-1);
    };

    const attach = () => {
      const video = videoRef.current;
      if (!video || cancelled) return false;

      setOptions([{ id: -1, label: "Auto" }]);
      setCurrentLevel(-1);

      // Prefer native HLS on WebKit (Safari / Tauri WKWebView). MSE/hls.js
      // blocks AirPlay + Remote Playback; Chromecast/AirPlay need a real src.
      const nativeHls = video.canPlayType("application/vnd.apple.mpegurl");
      if (nativeHls) {
        loadedUrlRef.current = hlsUrl;
        video.src = hlsUrl;
        setOptions([{ id: -1, label: "Auto" }]);
        setCurrentLevel(-1);
        return true;
      }

      if (!Hls.isSupported()) {
        return true;
      }

      const hls = new Hls();
      hlsRef.current = hls;
      loadedUrlRef.current = hlsUrl;
      hls.loadSource(hlsUrl);
      hls.attachMedia(video);

      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        if (cancelled) return;
        setOptions(buildOptions(hls.levels));
        setCurrentLevel(hls.currentLevel);
      });

      hls.on(Hls.Events.LEVEL_SWITCHED, () => {
        if (cancelled) return;
        setCurrentLevel(hls.currentLevel);
      });

      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (data.fatal) {
          console.error("HLS error:", data);
        }
      });

      return true;
    };

    if (!attach()) {
      retryTimer = setInterval(() => {
        if (attach() && retryTimer) {
          clearInterval(retryTimer);
          retryTimer = null;
        }
      }, 50);
    }

    return () => {
      cancelled = true;
      if (retryTimer) clearInterval(retryTimer);
      cleanup();
    };
  }, [enabled, hlsUrl, videoRef]);

  const setQuality = useCallback((level: number) => {
    const hls = hlsRef.current;
    if (!hls) return;
    hls.currentLevel = level;
    setCurrentLevel(level);
  }, []);

  return {
    options,
    currentLevel,
    setQuality,
    showPicker: options.length > 1,
  };
}

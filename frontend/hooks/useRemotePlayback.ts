"use client";

import { useCallback, useEffect, useState } from "react";

import { fetchTvProxyStatus } from "@/lib/tvProxy";
import {
  canAttemptRemotePlayback,
  isWirelessPlayback,
  promptRemotePlayback,
  readRemoteState,
  supportsWebKitAirPlay,
  watchRemoteAvailability,
  type RemotePlaybackState,
} from "@/lib/remotePlayback";

export function useRemotePlayback(
  videoRef: React.RefObject<HTMLVideoElement | null>,
  mediaUrl?: string | null
) {
  const [available, setAvailable] = useState(false);
  const [state, setState] = useState<RemotePlaybackState>("unsupported");
  const [error, setError] = useState<string | null>(null);
  const [supported, setSupported] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let watcher: ReturnType<typeof watchRemoteAvailability> | null = null;
    let remote: EventTarget | null | undefined;
    let video: HTMLVideoElement | null = null;
    let pollTimer: ReturnType<typeof setInterval> | null = null;

    const onRemoteChange = () => {
      if (!video || cancelled) return;
      setState(readRemoteState(video));
      if (isWirelessPlayback(video)) setAvailable(true);
    };

    const detach = () => {
      if (watcher) {
        watcher.stop();
        watcher = null;
      }
      if (video) {
        video.removeEventListener(
          "webkitcurrentplaybacktargetiswirelesschanged",
          onRemoteChange
        );
      }
      remote?.removeEventListener?.("connecting", onRemoteChange);
      remote?.removeEventListener?.("connect", onRemoteChange);
      remote?.removeEventListener?.("disconnect", onRemoteChange);
      remote = null;
      video = null;
    };

    const attach = (el: HTMLVideoElement) => {
      detach();
      video = el;
      const ok = canAttemptRemotePlayback(el);
      setSupported(ok);
      if (!ok) {
        setAvailable(false);
        setState("unsupported");
        return;
      }
      setState(readRemoteState(el));
      watcher = watchRemoteAvailability(el, (next) => {
        if (cancelled) return;
        setAvailable(next || isWirelessPlayback(el));
        setState(readRemoteState(el));
      });
      el.addEventListener(
        "webkitcurrentplaybacktargetiswirelesschanged",
        onRemoteChange
      );
      remote = (el as HTMLVideoElement & { remote?: EventTarget }).remote;
      remote?.addEventListener?.("connecting", onRemoteChange);
      remote?.addEventListener?.("connect", onRemoteChange);
      remote?.addEventListener?.("disconnect", onRemoteChange);
    };

    const tryAttach = () => {
      const el = videoRef.current;
      if (!el || cancelled) return false;
      attach(el);
      return true;
    };

    if (!tryAttach()) {
      const speculative = canAttemptRemotePlayback(null);
      setSupported(speculative);
      // WebKit can show the cast control before the <video> node is ready.
      if (speculative && supportsWebKitAirPlay(null)) setAvailable(true);
      // Video mounts after overlay — poll briefly.
      pollTimer = setInterval(() => {
        if (tryAttach() && pollTimer) {
          clearInterval(pollTimer);
          pollTimer = null;
        }
      }, 200);
    }

    return () => {
      cancelled = true;
      if (pollTimer) clearInterval(pollTimer);
      detach();
    };
  }, [videoRef, mediaUrl]);

  const prompt = useCallback(async () => {
    const video = videoRef.current;
    if (!video) return;
    setError(null);
    try {
      setState("connecting");
      let lanOrigin: string | null = null;
      try {
        const status = await fetchTvProxyStatus();
        lanOrigin = status.origin || null;
      } catch {
        /* optional — AirPlay does not need it */
      }
      await promptRemotePlayback(video, mediaUrl, lanOrigin);
      setState(readRemoteState(video));
    } catch (err) {
      setState(readRemoteState(video));
      const msg =
        err instanceof Error ? err.message : "Could not open cast picker";
      // User cancel is normal — don't surface as a hard error.
      if (
        /NotAllowedError|AbortError|cancel/i.test(msg) ||
        (err instanceof DOMException &&
          (err.name === "NotAllowedError" || err.name === "AbortError"))
      ) {
        return;
      }
      setError(msg);
    }
  }, [videoRef, mediaUrl]);

  return {
    supported,
    available: supported && (available || state === "connected"),
    state,
    casting: state === "connected" || state === "connecting",
    error,
    prompt,
    clearError: () => setError(null),
  };
}

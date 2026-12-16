"use client";

import { useEffect, useRef } from "react";

import { markStartupSplashShownThisSession } from "@/lib/startupSplash";

interface StartupSplashProps {
  onComplete: () => void;
}

/** Absolute ceiling so a stuck permission dialog / non-playing video never blocks the UI. */
const MAX_MS = 4500;
/** If playback never starts after allow/resume, dismiss quickly instead of staying black. */
const PLAYING_GRACE_MS = 1600;

export function StartupSplash({ onComplete }: StartupSplashProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const finishedRef = useRef(false);
  const playingRef = useRef(false);

  const finish = () => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    markStartupSplashShownThisSession();
    onComplete();
  };

  useEffect(() => {
    let done = false;
    const complete = () => {
      if (done) return;
      done = true;
      finish();
    };

    const video = videoRef.current;
    const hardTimeout = window.setTimeout(complete, MAX_MS);
    let playGrace = 0;

    const armPlayGrace = () => {
      window.clearTimeout(playGrace);
      if (playingRef.current || done) return;
      playGrace = window.setTimeout(() => {
        if (!playingRef.current) complete();
      }, PLAYING_GRACE_MS);
    };

    const tryPlay = () => {
      if (!video || done) return;
      video.defaultMuted = true;
      video.muted = true;
      video.volume = 0;
      void video.play().then(
        () => {
          // play() can resolve before frames actually advance (permission soft-prompt).
          armPlayGrace();
        },
        () => complete()
      );
    };

    if (!video) {
      complete();
      return () => window.clearTimeout(hardTimeout);
    }

    const onPlaying = () => {
      playingRef.current = true;
      window.clearTimeout(playGrace);
    };
    const onVisibility = () => {
      if (document.visibilityState !== "visible" || done) return;
      // After macOS/WKWebView media Allow, timers may resume with a non-playing video.
      if (!playingRef.current) tryPlay();
    };

    video.addEventListener("playing", onPlaying);
    video.addEventListener("error", complete);
    video.addEventListener("abort", complete);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", onVisibility);

    tryPlay();
    armPlayGrace();

    return () => {
      window.clearTimeout(hardTimeout);
      window.clearTimeout(playGrace);
      video.removeEventListener("playing", onPlaying);
      video.removeEventListener("error", complete);
      video.removeEventListener("abort", complete);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", onVisibility);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount-once splash
  }, []);

  return (
    <div
      className="fixed inset-0 z-[9999] overflow-hidden bg-black"
      onClick={finish}
      role="presentation"
    >
      <video
        ref={videoRef}
        src="/openinglogo.mp4"
        className="absolute inset-0 h-full w-full object-cover"
        autoPlay
        muted
        playsInline
        preload="auto"
        disablePictureInPicture
        onEnded={finish}
        onError={finish}
      />
    </div>
  );
}

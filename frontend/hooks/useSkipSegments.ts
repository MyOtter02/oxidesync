"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import {
  canUseIntroSkipSurface,
  resolveActiveSkipSegments,
  subscribePluginHost,
  type SkipSegments,
  type TitleRef,
} from "@/lib/plugins";
import {
  activeSkipAction,
  isInCredits,
  type ActiveSkipAction,
} from "@/lib/skipSegments";

/** Keep Skip Intro on screen longer than raw segment blips. */
const MIN_VISIBLE_MS = 14_000;
const EXIT_GRACE_MS = 4_000;

export function useSkipSegments(
  title: TitleRef | null,
  currentTime: number,
  duration: number
): {
  action: ActiveSkipAction | null;
  ready: boolean;
  /** End-credits window from intro-skip plugin. */
  inCredits: boolean;
  /** Earliest credits start (sec), when intro-skip returned marks. */
  creditsStartSec: number | null;
  segments: SkipSegments | null;
} {
  const [segments, setSegments] = useState<SkipSegments | null>(null);
  const [ready, setReady] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const stickyRef = useRef<{
    action: ActiveSkipAction;
    since: number;
    lastSeen: number;
  } | null>(null);
  const titleRef = useRef(title);
  titleRef.current = title;

  const titleKey = title
    ? `${title.media}:${title.id}:${title.season || 1}:${title.episode || 1}`
    : "";
  // Clear sticky during render (effects run too late — one frame of stale
  // credits can re-offer “next episode” and hide Skip Intro on the new title).
  const stickyTitleKeyRef = useRef(titleKey);
  if (stickyTitleKeyRef.current !== titleKey) {
    stickyTitleKeyRef.current = titleKey;
    stickyRef.current = null;
  }

  // Stable bucket so tiny duration jitter from embeds does not refetch.
  const durationBucket =
    duration > 30 ? Math.round(duration / 5) * 5 : 0;

  useEffect(() => {
    const sync = () => setEnabled(canUseIntroSkipSurface());
    sync();
    return subscribePluginHost(sync);
  }, []);

  // Drop previous episode marks immediately so credits/intro cannot leak.
  useEffect(() => {
    stickyRef.current = null;
    setSegments(null);
    setReady(false);
  }, [titleKey]);

  useEffect(() => {
    if (!enabled || !titleKey) {
      setSegments(null);
      // Ready with no marks → callers can use time-based next-episode fallback.
      setReady(true);
      stickyRef.current = null;
      return;
    }

    const current = titleRef.current;
    if (!current) return;

    let cancelled = false;
    const fetchFor = titleKey;

    const run = async (withDuration: boolean) => {
      const durationMs =
        withDuration && duration > 30
          ? Math.floor(duration * 1000)
          : undefined;
      try {
        const result = await resolveActiveSkipSegments(current, {
          durationMs,
        });
        if (cancelled || titleRef.current == null) return;
        const liveKey = `${titleRef.current.media}:${titleRef.current.id}:${
          titleRef.current.season || 1
        }:${titleRef.current.episode || 1}`;
        if (liveKey !== fetchFor) return;
        setSegments(result);
        setReady(true);
      } catch {
        if (cancelled) return;
        const live = titleRef.current;
        if (!live) return;
        const liveKey = `${live.media}:${live.id}:${live.season || 1}:${
          live.episode || 1
        }`;
        if (liveKey !== fetchFor) return;
        setSegments(null);
        setReady(true);
      }
    };

    // Fetch ASAP so Skip Intro is ready when the intro window starts.
    // When durationBucket later becomes known, this effect re-runs and refines.
    void run(durationBucket > 0);

    return () => {
      cancelled = true;
    };
    // Intentionally omit `title` / raw `duration` — identity churn from
    // parent re-renders was canceling in-flight fetches every timeupdate.
  }, [enabled, titleKey, durationBucket]);

  const action = useMemo(() => {
    if (!enabled) {
      stickyRef.current = null;
      return null;
    }

    const raw = activeSkipAction(segments, currentTime, duration);
    const now = Date.now();

    if (raw) {
      const prev = stickyRef.current;
      const same =
        prev &&
        prev.action.kind === raw.kind &&
        Math.abs(prev.action.seekTo - raw.seekTo) < 0.5;
      stickyRef.current = {
        action: raw,
        since: same ? prev!.since : now,
        lastSeen: now,
      };
      return raw;
    }

    const sticky = stickyRef.current;
    if (!sticky) return null;

    // Past the skip target: drop immediately.
    if (currentTime >= sticky.action.seekTo - 0.15) {
      stickyRef.current = null;
      return null;
    }

    // Stale end-of-previous-episode clocks can sticky “Skip Credits” onto the
    // next title’s start — drop when the playhead is clearly in the first half.
    if (
      sticky.action.kind === "credits" &&
      duration > 120 &&
      Number.isFinite(currentTime) &&
      currentTime >= 0 &&
      currentTime < duration * 0.45
    ) {
      stickyRef.current = null;
      return null;
    }

    const visibleFor = now - sticky.since;
    const goneFor = now - sticky.lastSeen;
    if (visibleFor < MIN_VISIBLE_MS || goneFor < EXIT_GRACE_MS) {
      return sticky.action;
    }

    stickyRef.current = null;
    return null;
  }, [enabled, segments, currentTime, duration]);

  const creditsStartSec = useMemo(() => {
    if (!enabled || !segments?.credits?.length) return null;
    let min = Infinity;
    for (const s of segments.credits) {
      if (Number.isFinite(s.startSec)) min = Math.min(min, s.startSec);
    }
    return Number.isFinite(min) ? min : null;
  }, [enabled, segments]);

  const inCredits = useMemo(() => {
    if (!enabled) return false;
    // Only real credits window / Skip Credits action — never “early” by
    // creditsStartSec alone (that hid Skip Intro and offered next too soon).
    if (action?.kind === "credits") return true;
    return isInCredits(segments, currentTime);
  }, [enabled, segments, currentTime, action]);

  return { action, ready, inCredits, creditsStartSec, segments };
}

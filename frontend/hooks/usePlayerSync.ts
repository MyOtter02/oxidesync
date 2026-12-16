"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import type { EmbedPlayerHandle } from "@/lib/embedPlayer";
import type { PlaybackState } from "@/types";
import { normalizePlayback, GUEST_SYNC_TOLERANCE_SEC } from "@/lib/playback";

const SEEK_DRIFT_SEC = 3;
const PAUSE_DRIFT_SEC = 1;
const SEEK_COOLDOWN_MS = 5000;
const STATE_SYNC_INTERVAL_MS = 2000;
const ECHO_SUPPRESS_MS = 1200;
const NO_JUMP_BACK_SEC = 1;
/** Buffer after user starts YouTube before applying host sync. */
const JOIN_SYNC_BUFFER_MS = 4000;
/** Post-join drift checks for guests (every 5s for 30s). */
const JOIN_VERIFY_INTERVAL_MS = 5000;
const JOIN_VERIFY_DURATION_MS = 30000;
/** Max drift before we show green / consider synced (paused). */
const JOIN_SYNC_TOLERANCE_SEC = 1.5;
/** While both are playing, small lag is normal. */
const PLAYING_DRIFT_TOLERANCE_SEC = 5;
/** How often the guest sync drift label refreshes in the info panel. */
const SYNC_DRIFT_DISPLAY_INTERVAL_MS = 2000;
/** Status indicator shows synced when drift is below this. */
const SYNC_STATUS_TOLERANCE_SEC = GUEST_SYNC_TOLERANCE_SEC;

type PlayerKind = "video" | "embed";
type SyncMode = "play" | "pause" | "seek" | "state";

interface PlayerAdapter {
  getCurrentTime: () => number;
  getDuration: () => number;
  play: () => void;
  pause: () => void;
  seek: (time: number) => void;
  isReady: () => boolean;
  isPlaying: () => boolean | null;
  setPlaybackEventsSuppressed?: (suppressed: boolean) => void;
}

interface UsePlayerSyncOptions {
  kind: PlayerKind;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  embedRef: React.RefObject<EmbedPlayerHandle | null>;
  onPlay: (time: number) => void;
  onPause: (time: number) => void;
  onSeek: (time: number) => void;
  onState: (time: number, playing: boolean) => void;
  /** Guest reports drift to host (milliseconds). */
  onSyncReport?: (driftMs: number) => void;
  canControl?: boolean;
  /** Guests never drive sync from embed/local events — always mirror host. */
  followHostOnly?: boolean;
  /** YouTube guests must click play themselves; sync applies after that. */
  embedManualStart?: boolean;
}

function videoAdapter(video: HTMLVideoElement): PlayerAdapter {
  return {
    getCurrentTime: () => video.currentTime,
    getDuration: () => video.duration,
    play: () => {
      void video.play().catch(() => undefined);
    },
    pause: () => video.pause(),
    seek: (time) => {
      video.currentTime = time;
    },
    isReady: () =>
      video.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA &&
      !video.seeking &&
      isFinite(video.duration) &&
      video.duration > 0,
    isPlaying: () =>
      !video.paused && !video.ended && video.readyState > HTMLMediaElement.HAVE_NOTHING,
  };
}

type EmbedAdapter = PlayerAdapter & {
  setPlaybackEventsSuppressed?: (suppressed: boolean) => void;
  prepareAtTime?: (time: number, playing: boolean, bootstrap?: boolean) => void;
  syncAfterUserGesture?: (time: number, playing: boolean) => void;
};

function embedAdapter(player: EmbedPlayerHandle): EmbedAdapter {
  return {
    getCurrentTime: () => player.getCurrentTime(),
    getDuration: () => player.getDuration(),
    play: () => player.play(),
    pause: () => player.pause(),
    seek: (time) => player.seek(time),
    isReady: () => player.isReady(),
    isPlaying: () => player.isPlaying?.() ?? null,
    setPlaybackEventsSuppressed: player.setPlaybackEventsSuppressed?.bind(player),
    prepareAtTime: player.prepareAtTime?.bind(player),
    syncAfterUserGesture: player.syncAfterUserGesture?.bind(player),
  };
}

export function usePlayerSync({
  kind,
  videoRef,
  embedRef,
  onPlay,
  onPause,
  onSeek,
  onState,
  onSyncReport,
  canControl = true,
  followHostOnly = false,
  embedManualStart = false,
}: UsePlayerSyncOptions) {
  const [playback, setPlayback] = useState<PlaybackState>({
    time: 0,
    playing: false,
  });
  const [embedNeedsUserStart, setEmbedNeedsUserStart] = useState(embedManualStart);
  const [embedSyncing, setEmbedSyncing] = useState(false);
  const embedSyncingRef = useRef(false);
  embedSyncingRef.current = embedSyncing;
  const [joinVerifyActive, setJoinVerifyActive] = useState(false);
  const [syncStatus, setSyncStatus] = useState<
    "synced" | "drifting" | "correcting"
  >("synced");
  const [syncDriftSec, setSyncDriftSec] = useState<number | null>(null);

  const isApplyingRemote = useRef(false);
  const isDriver = useRef(false);
  const lastSeekAt = useRef(0);
  const lastEmitted = useRef<{ time: number; playing: boolean; at: number } | null>(
    null
  );
  const playbackRef = useRef(playback);
  playbackRef.current = playback;
  const pendingRemoteRef = useRef<{
    state: PlaybackState;
    mode: SyncMode;
  } | null>(null);
  const embedGuestStartedRef = useRef(!embedManualStart);
  const embedSyncAppliedRef = useRef(!embedManualStart && !followHostOnly);
  const hostPlaybackRef = useRef<PlaybackState>({ time: 0, playing: false });
  const embedSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const joinVerifyUntilRef = useRef(0);
  const joinVerifyIntervalRef = useRef<ReturnType<typeof setInterval> | null>(
    null
  );
  const joinVerifyEndTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null
  );
  /** Latest host time from WS — used to project position while playing. */
  const hostTimeAnchorRef = useRef<{
    time: number;
    at: number;
    playing: boolean;
  }>({ time: 0, at: 0, playing: false });
  const onSyncReportRef = useRef(onSyncReport);
  onSyncReportRef.current = onSyncReport;
  const displayDriftRef = useRef<number | null>(null);
  const driftSpikeRef = useRef<number | null>(null);
  const refreshSyncRef = useRef<() => void>(() => undefined);

  const getAdapter = useCallback((): PlayerAdapter | null => {
    if (kind === "embed") {
      const player = embedRef.current;
      return player ? embedAdapter(player) : null;
    }
    const video = videoRef.current;
    return video ? videoAdapter(video) : null;
  }, [kind, videoRef, embedRef]);

  const getCurrentTime = useCallback(() => {
    return getAdapter()?.getCurrentTime() ?? 0;
  }, [getAdapter]);

  const markEmitted = useCallback((time: number, playing: boolean) => {
    lastEmitted.current = { time, playing, at: Date.now() };
  }, []);

  const anchorHostTime = useCallback((state: PlaybackState) => {
    hostTimeAnchorRef.current = {
      time: state.time,
      at: Date.now(),
      playing: state.playing,
    };
  }, []);

  /** Seek guest toward host — never jump backward while both are playing. */
  const seekGuestTowardHost = useCallback(
    (
      player: PlayerAdapter,
      embedPlayer: EmbedAdapter,
      host: PlaybackState
    ): boolean => {
      const local = player.getCurrentTime();

      if (host.playing) {
        const behind = host.time - local;
        if (behind <= PLAYING_DRIFT_TOLERANCE_SEC) return false;
      } else if (Math.abs(local - host.time) <= JOIN_SYNC_TOLERANCE_SEC) {
        return false;
      }

      embedPlayer.setPlaybackEventsSuppressed?.(true);
      player.seek(host.time);
      lastSeekAt.current = Date.now();
      window.setTimeout(() => {
        embedPlayer.setPlaybackEventsSuppressed?.(false);
      }, 800);
      return true;
    },
    []
  );

  const stopJoinVerification = useCallback(() => {
    if (joinVerifyIntervalRef.current) {
      clearInterval(joinVerifyIntervalRef.current);
      joinVerifyIntervalRef.current = null;
    }
    if (joinVerifyEndTimerRef.current) {
      clearTimeout(joinVerifyEndTimerRef.current);
      joinVerifyEndTimerRef.current = null;
    }
    joinVerifyUntilRef.current = 0;
    setJoinVerifyActive(false);
  }, []);

  const getProjectedHostState = useCallback((): PlaybackState => {
    const host = normalizePlayback(hostPlaybackRef.current);
    const anchor = hostTimeAnchorRef.current;
    if (host.playing && anchor.playing) {
      const elapsed = (Date.now() - anchor.at) / 1000;
      return { time: anchor.time + elapsed, playing: true };
    }
    return { time: host.time, playing: host.playing };
  }, []);

  const settleDisplayDrift = useCallback((raw: number): number => {
    const prev = displayDriftRef.current;
    if (prev == null || !Number.isFinite(raw)) {
      displayDriftRef.current = raw;
      driftSpikeRef.current = null;
      return raw;
    }

    if (Math.abs(raw - prev) > 10) {
      if (
        driftSpikeRef.current != null &&
        Math.abs(raw - driftSpikeRef.current) < 3
      ) {
        displayDriftRef.current = raw;
        driftSpikeRef.current = null;
        return raw;
      }
      driftSpikeRef.current = raw;
      return prev;
    }

    driftSpikeRef.current = null;
    displayDriftRef.current = raw;
    return raw;
  }, []);

  const evaluateGuestSync = useCallback((): {
    synced: boolean;
    host: PlaybackState;
    absDrift: number;
    playingMatch: boolean;
  } | null => {
    if (!followHostOnly) return null;

    if (embedManualStart && !embedSyncAppliedRef.current) {
      return null;
    }

    const host = getProjectedHostState();
    const player = getAdapter();
    if (!player) return null;

    const local = player.getCurrentTime();
    if (!Number.isFinite(local)) return null;

    const localPlaying = player.isPlaying() ?? playbackRef.current.playing;

    const absDrift = Math.abs(local - host.time);
    const playingMatch = localPlaying === host.playing;
    const tolerance =
      host.playing && playingMatch
        ? PLAYING_DRIFT_TOLERANCE_SEC
        : JOIN_SYNC_TOLERANCE_SEC;
    const synced =
      absDrift <= SYNC_STATUS_TOLERANCE_SEC ||
      (absDrift <= tolerance && playingMatch);

    return { synced, host, absDrift, playingMatch };
  }, [followHostOnly, embedManualStart, getAdapter, getProjectedHostState]);

  const refreshSyncStatusFromPlayer = useCallback(() => {
    const result = evaluateGuestSync();
    if (!result) {
      if (embedManualStart && !embedSyncAppliedRef.current) {
        displayDriftRef.current = null;
        driftSpikeRef.current = null;
        setSyncDriftSec(null);
        onSyncReportRef.current?.(0);
      }
      return;
    }

    const settled = settleDisplayDrift(result.absDrift);
    setSyncDriftSec(settled);
    onSyncReportRef.current?.(Math.round(settled * 1000));

    if (settled <= SYNC_STATUS_TOLERANCE_SEC || result.synced) {
      setSyncStatus("synced");
      return;
    }
    setSyncStatus("drifting");
  }, [evaluateGuestSync, settleDisplayDrift]);

  refreshSyncRef.current = refreshSyncStatusFromPlayer;

  const applyCorrectionToHost = useCallback(
    (host: PlaybackState) => {
      const player = getAdapter();
      if (!player) return;

      const local = player.getCurrentTime();
      const needsTimeSeek = host.playing
        ? host.time - local > PLAYING_DRIFT_TOLERANCE_SEC
        : Math.abs(local - host.time) > JOIN_SYNC_TOLERANCE_SEC;
      const localPlaying = player.isPlaying() ?? playbackRef.current.playing;
      const needsPlaySeek = localPlaying !== host.playing;

      if (!needsTimeSeek && !needsPlaySeek) {
        setSyncStatus("synced");
        setEmbedSyncing(false);
        return;
      }

      setEmbedSyncing(true);
      const embedPlayer = player as EmbedAdapter;
      embedPlayer.setPlaybackEventsSuppressed?.(true);
      player.seek(host.time);
      lastSeekAt.current = Date.now();
      setPlayback(host);
      markEmitted(host.time, host.playing);
      if (host.playing) player.play();
      else player.pause();
      window.setTimeout(() => {
        embedPlayer.setPlaybackEventsSuppressed?.(false);
        refreshSyncStatusFromPlayer();
        setEmbedSyncing(false);
      }, 600);
    },
    [getAdapter, markEmitted, refreshSyncStatusFromPlayer]
  );

  const runJoinVerifyCheck = useCallback(() => {
    if (!followHostOnly || Date.now() > joinVerifyUntilRef.current) {
      stopJoinVerification();
      return;
    }

    const result = evaluateGuestSync();
    if (!result) return;

    if (result.synced) {
      setSyncStatus("synced");
      setEmbedSyncing(false);
      return;
    }

    // Only correct when play state differs or guest is behind (never seek back while playing).
    const player = getAdapter();
    const local = player?.getCurrentTime() ?? 0;
    const behind = result.host.time - local;
    const needsCorrection =
      !result.playingMatch ||
      (!result.host.playing &&
        result.absDrift > JOIN_SYNC_TOLERANCE_SEC) ||
      (result.host.playing && behind > PLAYING_DRIFT_TOLERANCE_SEC);
    if (!needsCorrection) {
      setSyncStatus("synced");
      setEmbedSyncing(false);
      return;
    }

    applyCorrectionToHost(result.host);
  }, [
    followHostOnly,
    stopJoinVerification,
    evaluateGuestSync,
    applyCorrectionToHost,
    getAdapter,
  ]);

  const startJoinVerification = useCallback(() => {
    if (!followHostOnly) return;

    stopJoinVerification();
    joinVerifyUntilRef.current = Date.now() + JOIN_VERIFY_DURATION_MS;
    setJoinVerifyActive(true);

    runJoinVerifyCheck();
    joinVerifyIntervalRef.current = setInterval(
      runJoinVerifyCheck,
      JOIN_VERIFY_INTERVAL_MS
    );
    joinVerifyEndTimerRef.current = setTimeout(() => {
      stopJoinVerification();
      refreshSyncStatusFromPlayer();
    }, JOIN_VERIFY_DURATION_MS);
  }, [
    followHostOnly,
    stopJoinVerification,
    runJoinVerifyCheck,
    refreshSyncStatusFromPlayer,
  ]);

  const isEcho = useCallback((state: PlaybackState) => {
    if (state.playing !== playbackRef.current.playing) return false;

    const local = lastEmitted.current;
    if (!local) return false;
    if (Date.now() - local.at > ECHO_SUPPRESS_MS) return false;
    return (
      local.playing === state.playing &&
      Math.abs(local.time - state.time) < 3
    );
  }, []);

  const safeSeek = useCallback(
    (player: PlayerAdapter, targetTime: number, mode: SyncMode) => {
      if (!Number.isFinite(targetTime)) {
        refreshSyncStatusFromPlayer();
        if (!followHostOnly) setSyncStatus("synced");
        return false;
      }

      const local = player.getCurrentTime();
      const drift = targetTime - local;
      const cooledDown = Date.now() - lastSeekAt.current > SEEK_COOLDOWN_MS;

      if (
        (mode === "state" || mode === "play") &&
        playbackRef.current.playing &&
        targetTime < local - NO_JUMP_BACK_SEC
      ) {
        refreshSyncStatusFromPlayer();
        if (!followHostOnly) setSyncStatus("synced");
        return false;
      }

      // Guests who are playing: only catch up when behind, never snap backward.
      if (followHostOnly && playbackRef.current.playing && mode !== "seek") {
        if (targetTime <= local + PAUSE_DRIFT_SEC) {
          refreshSyncStatusFromPlayer();
          return false;
        }
      }

      const threshold =
        mode === "seek"
          ? 0.1
          : mode === "pause"
            ? PAUSE_DRIFT_SEC
            : SEEK_DRIFT_SEC;

      if (Math.abs(drift) < threshold) {
        refreshSyncStatusFromPlayer();
        if (!followHostOnly) setSyncStatus("synced");
        return false;
      }

      if (mode === "state" && !cooledDown) {
        const forwardCatchUp =
          followHostOnly &&
          playbackRef.current.playing &&
          targetTime > local + PAUSE_DRIFT_SEC;
        if (!forwardCatchUp) {
          setSyncStatus("drifting");
          return false;
        }
      }

      if (!followHostOnly) {
        setSyncStatus("correcting");
      }
      player.seek(targetTime);
      lastSeekAt.current = Date.now();
      window.setTimeout(
        () => refreshSyncStatusFromPlayer(),
        followHostOnly ? 400 : 1500
      );
      return true;
    },
    [followHostOnly, refreshSyncStatusFromPlayer]
  );

  const applyRemoteNow = useCallback(
    (state: PlaybackState, mode: SyncMode, player: PlayerAdapter) => {
      const embedPlayer = player as EmbedAdapter;
      embedPlayer.setPlaybackEventsSuppressed?.(true);
      isApplyingRemote.current = true;
      isDriver.current = false;

      if (mode === "seek" || mode === "play" || mode === "pause" || mode === "state") {
        safeSeek(player, state.time, mode);
      }

      setPlayback(state);
      markEmitted(state.time, state.playing);

      if (state.playing) {
        player.play();
      } else {
        player.pause();
      }

      isApplyingRemote.current = false;
      window.setTimeout(() => {
        embedPlayer.setPlaybackEventsSuppressed?.(false);
      }, 1200);
    },
    [safeSeek, markEmitted]
  );

  const cueGuestEmbedToHost = useCallback(() => {
    if (
      !embedManualStart ||
      embedSyncAppliedRef.current ||
      embedGuestStartedRef.current
    ) {
      return;
    }

    const host = getProjectedHostState();
    const player = getAdapter();
    if (!player) return;

    const embedPlayer = player as EmbedAdapter;
    if (player.isReady()) {
      const local = player.getCurrentTime();
      if (Number.isFinite(local) && Math.abs(local - host.time) < 2) return;
    }
    embedPlayer.prepareAtTime?.(host.time, false, true);
  }, [embedManualStart, getAdapter, getProjectedHostState]);

  const storeHostPlayback = useCallback(
    (target: PlaybackState, mode: SyncMode) => {
      const normalized = normalizePlayback(target);
      hostPlaybackRef.current = normalized;
      anchorHostTime(normalized);
      pendingRemoteRef.current = { state: normalized, mode };
      const awaitingGuestStart =
        embedManualStart &&
        !embedSyncAppliedRef.current &&
        !embedGuestStartedRef.current;
      setPlayback({
        time: normalized.time,
        playing: awaitingGuestStart ? false : normalized.playing,
      });
      markEmitted(normalized.time, normalized.playing);
      cueGuestEmbedToHost();
    },
    [markEmitted, anchorHostTime, cueGuestEmbedToHost, embedManualStart]
  );

  const lastForceGuestSyncAt = useRef(0);

  const forceGuestToHostState = useCallback(
    (host?: PlaybackState, options?: { immediate?: boolean }) => {
      const target = normalizePlayback(host ?? getProjectedHostState());
      const player = getAdapter();
      if (!player?.isReady()) return false;

      if (
        !options?.immediate &&
        Date.now() - lastForceGuestSyncAt.current < 800
      ) {
        return false;
      }
      lastForceGuestSyncAt.current = Date.now();

      hostPlaybackRef.current = target;
      anchorHostTime(target);

      applyRemoteNow({ time: target.time, playing: false }, "seek", player);

      if (target.playing) {
        applyRemoteNow(target, "play", player);
      } else {
        applyRemoteNow(target, "pause", player);
      }

      window.setTimeout(() => refreshSyncStatusFromPlayer(), 500);
      return true;
    },
    [getAdapter, getProjectedHostState, anchorHostTime, applyRemoteNow, refreshSyncStatusFromPlayer]
  );

  const applyHostSyncAfterUserStart = useCallback(
    (target: PlaybackState) =>
      forceGuestToHostState(target, { immediate: true }),
    [forceGuestToHostState]
  );

  const finishEmbedSyncWithMinDelay = useCallback(
    (_startedAt: number) => {
      embedSyncAppliedRef.current = true;
      setEmbedSyncing(false);
      refreshSyncStatusFromPlayer();
      const result = evaluateGuestSync();
      if (result && !result.synced) {
        setSyncStatus("drifting");
        applyCorrectionToHost(result.host);
      }
      startJoinVerification();
    },
    [
      evaluateGuestSync,
      applyCorrectionToHost,
      startJoinVerification,
      refreshSyncStatusFromPlayer,
    ]
  );

  const verifyEmbedSync = useCallback(
    (startedAt: number, attempt = 0) => {
      window.setTimeout(() => {
        const player = getAdapter();
        if (!player) {
          finishEmbedSyncWithMinDelay(startedAt);
          return;
        }

        const latest = getProjectedHostState();
        const local = player.getCurrentTime();
        const drift = Math.abs(local - latest.time);

        if (drift > JOIN_SYNC_TOLERANCE_SEC && attempt < 6) {
          forceGuestToHostState(latest, { immediate: true });
          verifyEmbedSync(startedAt, attempt + 1);
          return;
        }

        finishEmbedSyncWithMinDelay(startedAt);
      }, attempt === 0 ? 600 : 700);
    },
    [getAdapter, finishEmbedSyncWithMinDelay, getProjectedHostState, forceGuestToHostState]
  );

  const handleEmbedUserStarted = useCallback(() => {
    if (!embedManualStart || embedGuestStartedRef.current) return;

    embedGuestStartedRef.current = true;
    setEmbedNeedsUserStart(false);
    displayDriftRef.current = null;
    driftSpikeRef.current = null;
    setEmbedSyncing(true);

    const startedAt = Date.now();

    const runSync = () => {
      const applied = applyHostSyncAfterUserStart(getProjectedHostState());
      if (applied) {
        embedSyncAppliedRef.current = true;
        verifyEmbedSync(startedAt, 0);
      } else {
        setEmbedSyncing(false);
      }
    };

    const tryRunSync = () => {
      const player = getAdapter();
      if (!player?.isReady()) return false;
      runSync();
      return true;
    };

    if (tryRunSync()) return;

    const interval = setInterval(() => {
      if (tryRunSync()) clearInterval(interval);
    }, 50);
    window.setTimeout(() => clearInterval(interval), 3000);
  }, [
    embedManualStart,
    getAdapter,
    applyHostSyncAfterUserStart,
    verifyEmbedSync,
    getProjectedHostState,
  ]);

  /** Local-only catch-up — does not notify host or send WS messages. */
  const guestSyncToHost = useCallback(() => {
    if (!followHostOnly) return;

    if (embedManualStart && !embedSyncAppliedRef.current) {
      handleEmbedUserStarted();
      return;
    }

    displayDriftRef.current = null;
    driftSpikeRef.current = null;
    setEmbedSyncing(true);
    embedSyncAppliedRef.current = true;
    forceGuestToHostState(undefined, { immediate: true });
    window.setTimeout(() => {
      refreshSyncStatusFromPlayer();
      setEmbedSyncing(false);
    }, 800);
  }, [
    followHostOnly,
    embedManualStart,
    handleEmbedUserStarted,
    forceGuestToHostState,
    refreshSyncStatusFromPlayer,
  ]);

  const applyRemote = useCallback(
    (state: PlaybackState, mode: SyncMode = "state") => {
      const target = normalizePlayback(state);
      if (followHostOnly) {
        hostPlaybackRef.current = target;
        anchorHostTime(target);
      }
      const playStateChanged = target.playing !== playbackRef.current.playing;

      if (
        !followHostOnly &&
        mode === "state" &&
        isDriver.current &&
        !playStateChanged
      ) {
        return;
      }

      const isExplicitControl = mode === "play" || mode === "pause" || mode === "seek";
      if (!isExplicitControl && !followHostOnly && isEcho(target)) return;

      if (embedManualStart && !embedSyncAppliedRef.current) {
        storeHostPlayback(target, mode);
        if (embedGuestStartedRef.current) {
          forceGuestToHostState(getProjectedHostState(), { immediate: true });
        }
        return;
      }

      const player = getAdapter();
      if (!player) {
        pendingRemoteRef.current = { state: target, mode };
        setPlayback(target);
        markEmitted(target.time, target.playing);
        return;
      }

      const embedNotReady = kind === "embed" && !player.isReady();
      const videoNotReady = kind === "video" && !player.isReady();

      if (embedNotReady || videoNotReady) {
        pendingRemoteRef.current = { state: target, mode };
        setPlayback(target);
        markEmitted(target.time, target.playing);
        return;
      }

      pendingRemoteRef.current = null;
      applyRemoteNow(target, mode, player);

      if (followHostOnly && isExplicitControl) {
        refreshSyncStatusFromPlayer();
      }
    },
    [getAdapter, isEcho, kind, applyRemoteNow, markEmitted, embedManualStart, storeHostPlayback, followHostOnly, refreshSyncStatusFromPlayer, anchorHostTime, forceGuestToHostState, getProjectedHostState]
  );

  const applyRemoteJoin = useCallback(
    (state: PlaybackState) => {
      const target = normalizePlayback(state);
      hostPlaybackRef.current = target;
      anchorHostTime(target);

      if (followHostOnly || !canControl) {
        applyRemote(target, "state");
        if (followHostOnly && !embedManualStart) {
          startJoinVerification();
        }
        return;
      }

      const player = getAdapter();
      if (!player) {
        applyRemote(target, target.playing ? "play" : "pause");
        return;
      }

      const localTime = player.getCurrentTime();
      const localPlaying =
        player.isPlaying() ?? playbackRef.current.playing;
      const aheadBy = localTime - target.time;

      if (aheadBy > 4 && localPlaying) {
        isDriver.current = true;
        markEmitted(localTime, true);
        onState(localTime, true);
        setPlayback({ time: localTime, playing: true });
        return;
      }

      if (Math.abs(aheadBy) <= 4 && localPlaying === target.playing) {
        setPlayback({ time: localTime, playing: localPlaying });
        markEmitted(localTime, localPlaying);
        return;
      }

      applyRemote(target, target.playing ? "play" : "pause");
    },
    [applyRemote, canControl, followHostOnly, getAdapter, markEmitted, onState, embedManualStart, startJoinVerification, anchorHostTime]
  );

  const resetSyncForNewVideo = useCallback(() => {
    stopJoinVerification();
    if (embedSyncTimerRef.current) {
      clearTimeout(embedSyncTimerRef.current);
      embedSyncTimerRef.current = null;
    }
    isDriver.current = false;
    lastEmitted.current = null;
    pendingRemoteRef.current = null;
    embedGuestStartedRef.current = !embedManualStart;
    embedSyncAppliedRef.current = !embedManualStart && !followHostOnly;
    hostPlaybackRef.current = { time: 0, playing: false };
    hostTimeAnchorRef.current = { time: 0, at: 0, playing: false };
    setEmbedNeedsUserStart(embedManualStart);
    setEmbedSyncing(false);
  }, [embedManualStart, followHostOnly, stopJoinVerification]);

  // Room video info loads asynchronously over REST, so this hook usually mounts
  // before we know it's a YouTube embed. That makes `embedManualStart` flip from
  // false → true after mount, leaving the manual-start refs/state initialized
  // with stale defaults (guest treated as "already started"). Re-initialize the
  // YouTube-guest tracking on that transition so the guest is prompted to start
  // and then syncs to the host position instead of playing from the beginning.
  const prevManualStartRef = useRef(embedManualStart);
  useEffect(() => {
    if (prevManualStartRef.current === embedManualStart) return;
    prevManualStartRef.current = embedManualStart;

    stopJoinVerification();
    displayDriftRef.current = null;
    driftSpikeRef.current = null;

    if (embedManualStart) {
      embedGuestStartedRef.current = false;
      embedSyncAppliedRef.current = false;
      setEmbedNeedsUserStart(true);
    } else {
      embedGuestStartedRef.current = true;
      embedSyncAppliedRef.current = !followHostOnly;
      setEmbedNeedsUserStart(false);
    }
    setEmbedSyncing(false);
  }, [embedManualStart, followHostOnly, stopJoinVerification]);

  useEffect(() => {
    if (!followHostOnly || embedManualStart || embedSyncAppliedRef.current) return;

    const applyWhenReady = () => {
      const player = getAdapter();
      if (!player?.isReady()) return false;

      const host = normalizePlayback(hostPlaybackRef.current);
      const startedAt = Date.now();
      setEmbedSyncing(true);
      applyRemoteNow(host, "state", player);
      verifyEmbedSync(startedAt, 0);
      return true;
    };

    if (applyWhenReady()) return;

    const interval = setInterval(() => {
      if (applyWhenReady()) clearInterval(interval);
    }, 200);
    return () => clearInterval(interval);
  }, [followHostOnly, embedManualStart, getAdapter, applyRemoteNow, verifyEmbedSync]);

  useEffect(() => {
    return () => {
      if (embedSyncTimerRef.current) {
        clearTimeout(embedSyncTimerRef.current);
      }
      stopJoinVerification();
    };
  }, [stopJoinVerification]);

  useEffect(() => {
    const flushPending = () => {
      const pending = pendingRemoteRef.current;
      if (!pending) return;
      const player = getAdapter();
      if (!player) return;

      if (embedManualStart && !embedSyncAppliedRef.current) {
        // Keep the preview frame cued to the host position while the guest has
        // not yet pressed play, so starting later resumes from the host's spot.
        if (!embedGuestStartedRef.current) {
          cueGuestEmbedToHost();
        }
        return;
      }

      if (kind === "embed" && !player.isReady()) {
        return;
      }

      if (!player.isReady()) {
        return;
      }

      pendingRemoteRef.current = null;
      applyRemoteNow(pending.state, pending.mode, player);
    };

    flushPending();
    const interval = setInterval(flushPending, 200);
    return () => clearInterval(interval);
  }, [kind, getAdapter, applyRemoteNow, embedManualStart, cueGuestEmbedToHost]);

  useEffect(() => {
    const reconcile = () => {
      if (isApplyingRemote.current) return;
      if (embedManualStart && !embedSyncAppliedRef.current) return;

      const player = getAdapter();
      if (!player) return;

      const embedPlayer = player as EmbedAdapter;

      if (kind === "embed" && !player.isReady()) return;

      if (followHostOnly) {
        const host = getProjectedHostState();
        const local = player.getCurrentTime();
        const drift = Math.abs(local - host.time);
        const behind = host.time - local;

        const needsSeek =
          (!host.playing && drift > JOIN_SYNC_TOLERANCE_SEC) ||
          (host.playing && behind > PLAYING_DRIFT_TOLERANCE_SEC);

        if (needsSeek) {
          forceGuestToHostState(host);
        } else {
          refreshSyncStatusFromPlayer();
        }
      }

      const desired = followHostOnly ? getProjectedHostState() : playbackRef.current;
      const actual = player.isPlaying();

      if (desired.playing) {
        if (actual !== true) {
          embedPlayer.setPlaybackEventsSuppressed?.(true);
          player.play();
          window.setTimeout(() => {
            embedPlayer.setPlaybackEventsSuppressed?.(false);
          }, 400);
        }
        return;
      }

      if (actual !== false) {
        embedPlayer.setPlaybackEventsSuppressed?.(true);
        player.pause();
        window.setTimeout(() => {
          embedPlayer.setPlaybackEventsSuppressed?.(false);
        }, 300);
      }
    };

    reconcile();
    const interval = setInterval(reconcile, 300);
    return () => clearInterval(interval);
  }, [playback.playing, playback.time, kind, getAdapter, embedManualStart, followHostOnly, refreshSyncStatusFromPlayer, forceGuestToHostState, getProjectedHostState]);

  useEffect(() => {
    if (!followHostOnly) return;

    const tick = () => {
      const host = getProjectedHostState();
      const awaitingStart =
        embedManualStart &&
        !embedSyncAppliedRef.current &&
        !embedGuestStartedRef.current;

      setPlayback((prev) => {
        const nextPlaying = awaitingStart ? false : host.playing;
        if (
          Math.abs(prev.time - host.time) <= 0.05 &&
          prev.playing === nextPlaying
        ) {
          return prev;
        }
        return { time: host.time, playing: nextPlaying };
      });
    };

    tick();
    const interval = setInterval(tick, 250);
    return () => clearInterval(interval);
  }, [followHostOnly, getProjectedHostState, embedManualStart]);

  const handlePlay = useCallback(() => {
    if (followHostOnly || !canControl || isApplyingRemote.current) return;
    const time = getCurrentTime();
    isDriver.current = true;
    setPlayback({ time, playing: true });
    markEmitted(time, true);
    onPlay(time);
  }, [followHostOnly, canControl, getCurrentTime, markEmitted, onPlay]);

  const handlePause = useCallback(() => {
    if (followHostOnly || !canControl || isApplyingRemote.current) return;
    const time = getCurrentTime();
    isDriver.current = false;
    setPlayback({ time, playing: false });
    markEmitted(time, false);
    onPause(time);
  }, [followHostOnly, canControl, getCurrentTime, markEmitted, onPause]);

  const handleSeeked = useCallback(() => {
    if (followHostOnly || !canControl || isApplyingRemote.current) return;
    const time = getCurrentTime();
    isDriver.current = true;
    setPlayback((prev) => ({ ...prev, time }));
    markEmitted(time, playbackRef.current.playing);
    onSeek(time);
  }, [followHostOnly, canControl, getCurrentTime, markEmitted, onSeek]);

  const userPlay = useCallback(() => {
    if (!canControl) return;
    const player = getAdapter();
    if (!player) return;
    const time = getCurrentTime();
    isDriver.current = true;
    setPlayback({ time, playing: true });
    markEmitted(time, true);
    onPlay(time);
    player.play();
  }, [canControl, getAdapter, getCurrentTime, markEmitted, onPlay]);

  const userPause = useCallback(() => {
    if (!canControl) return;
    const player = getAdapter();
    if (!player) return;
    const time = getCurrentTime();
    isDriver.current = false;
    setPlayback({ time, playing: false });
    markEmitted(time, false);
    onPause(time);
    player.pause();
  }, [canControl, getAdapter, getCurrentTime, markEmitted, onPause]);

  const userSeek = useCallback(
    (time: number) => {
      if (!canControl) return;
      const player = getAdapter();
      if (!player) return;
      isDriver.current = true;
      player.seek(time);
      setPlayback((prev) => ({ ...prev, time }));
      markEmitted(time, playbackRef.current.playing);
      onSeek(time);
    },
    [canControl, getAdapter, markEmitted, onSeek]
  );

  const userSkip = useCallback(
    (delta: number) => {
      if (!canControl) return;
      const player = getAdapter();
      if (!player) return;
      const max = player.getDuration() || Infinity;
      const time = Math.max(0, Math.min(max, player.getCurrentTime() + delta));
      userSeek(time);
    },
    [canControl, getAdapter, userSeek]
  );

  useEffect(() => {
    if (!canControl || followHostOnly || !playback.playing) return;

    const tick = () => {
      const player = getAdapter();
      if (!player) return;
      const time = player.getCurrentTime();
      isDriver.current = true;
      setPlayback((prev) => ({ ...prev, time }));
      markEmitted(time, true);
      onState(time, true);
    };

    const interval = setInterval(tick, STATE_SYNC_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [canControl, followHostOnly, playback.playing, getAdapter, markEmitted, onState]);

  useEffect(() => {
    if (followHostOnly || kind !== "embed" || !playback.playing) return;

    const tick = () => {
      const player = getAdapter();
      if (!player) return;
      const time = player.getCurrentTime();
      setPlayback((prev) => (prev.time === time ? prev : { ...prev, time }));
    };

    const interval = setInterval(tick, 500);
    return () => clearInterval(interval);
  }, [kind, playback.playing, getAdapter, followHostOnly]);

  const refreshLocalTime = useCallback(() => {
    if (followHostOnly) {
      return playbackRef.current.time;
    }
    const player = getAdapter();
    if (!player) return null;
    const time = player.getCurrentTime();
    setPlayback((prev) => (prev.time === time ? prev : { ...prev, time }));
    return time;
  }, [getAdapter, followHostOnly]);

  useEffect(() => {
    if (followHostOnly || playback.playing) return;

    refreshLocalTime();
    const interval = setInterval(refreshLocalTime, 500);
    return () => clearInterval(interval);
  }, [followHostOnly, playback.playing, refreshLocalTime]);

  useEffect(() => {
    if (!followHostOnly) {
      displayDriftRef.current = null;
      driftSpikeRef.current = null;
      setSyncDriftSec(null);
      return;
    }

    const tick = () => refreshSyncRef.current();
    tick();
    const interval = setInterval(tick, SYNC_DRIFT_DISPLAY_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [followHostOnly]);

  return {
    playback,
    syncStatus,
    syncDriftSec,
    embedNeedsUserStart,
    embedSyncing,
    joinVerifyActive,
    applyRemote,
    applyRemoteJoin,
    resetSyncForNewVideo,
    handleEmbedUserStarted,
    handlePlay,
    handlePause,
    handleSeeked,
    userPlay,
    userPause,
    userSeek,
    userSkip,
    setPlayback,
    refreshLocalTime,
    guestSyncToHost,
  };
}

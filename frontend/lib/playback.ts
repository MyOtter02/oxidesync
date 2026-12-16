import type { PlaybackState } from "@/types";

/** Drift below this = synced; above this shows manual Synk button. */
export const GUEST_SYNC_TOLERANCE_SEC = 2;

export function formatDriftMs(driftMs: number): string {
  if (driftMs < 1000) return `${Math.round(driftMs)}ms`;
  const sec = driftMs / 1000;
  if (sec < GUEST_SYNC_TOLERANCE_SEC) return `${sec.toFixed(1)}s`;
  return `${sec.toFixed(1)}s`;
}

export function driftMsColorClass(driftMs: number): string {
  if (driftMs < GUEST_SYNC_TOLERANCE_SEC * 1000) return "text-green-400";
  return "text-yellow-400";
}

export function formatDriftSec(driftSec: number | null | undefined): string {
  if (driftSec == null) return "—";
  if (driftSec < 1) return `${Math.round(driftSec * 1000)}ms`;
  if (driftSec < GUEST_SYNC_TOLERANCE_SEC) return `${driftSec.toFixed(1)}s`;
  return `${driftSec.toFixed(1)}s behind`;
}

export function normalizePlayback(
  playback: PlaybackState | null | undefined
): PlaybackState {
  if (!playback || typeof playback !== "object") {
    return { time: 0, playing: false };
  }

  const time =
    typeof playback.time === "number" && Number.isFinite(playback.time)
      ? Math.max(0, playback.time)
      : 0;

  return {
    time,
    playing: !!playback.playing,
  };
}

/**
 * Module-level WARP install tracker.
 * Survives Settings unmount / tab switches by polling the backend job.
 */

import {
  fetchWarpInstallStatus,
  installWarp,
  type WarpInstallJobStatus,
  type WarpStatus,
  WarpInstallError,
} from "@/lib/privacyWarp";

export type WarpInstallUiState = {
  running: boolean;
  phase: string;
  progress: number;
  elapsedSec: number;
  message: string | null;
  error: string | null;
  needsPassword: boolean;
  status: WarpStatus | null;
};

type Listener = (state: WarpInstallUiState) => void;

const listeners = new Set<Listener>();
let pollId: number | null = null;
let state: WarpInstallUiState = {
  running: false,
  phase: "idle",
  progress: 0,
  elapsedSec: 0,
  message: null,
  error: null,
  needsPassword: false,
  status: null,
};

function emit() {
  for (const listener of listeners) listener(state);
}

function applyJob(job: WarpInstallJobStatus) {
  state = {
    running: job.running,
    phase: job.phase,
    progress: job.progress,
    elapsedSec: job.elapsed_sec,
    message: job.message || null,
    error: job.phase === "failed" ? job.message || "Install failed" : null,
    needsPassword: Boolean(job.needs_password),
    status: job.status,
  };
  emit();
  if (!job.running && (job.phase === "success" || job.phase === "failed")) {
    stopPollingSoon();
  }
}

function stopPollingSoon() {
  if (pollId != null) {
    window.clearInterval(pollId);
    pollId = null;
  }
}

function ensurePolling() {
  if (typeof window === "undefined") return;
  if (pollId != null) return;
  pollId = window.setInterval(() => {
    void fetchWarpInstallStatus()
      .then(applyJob)
      .catch(() => {
        /* keep last state */
      });
  }, 1000);
}

export function getWarpInstallState(): WarpInstallUiState {
  return state;
}

export function subscribeWarpInstall(listener: Listener): () => void {
  listeners.add(listener);
  listener(state);
  // Resume polling if a job may still be running.
  void fetchWarpInstallStatus()
    .then((job) => {
      applyJob(job);
      if (job.running) ensurePolling();
    })
    .catch(() => undefined);
  return () => {
    listeners.delete(listener);
  };
}

/** Kick off background install; returns immediately after the server accepts the job. */
export async function startWarpInstallBackground(
  password?: string
): Promise<void> {
  state = {
    ...state,
    running: true,
    phase: "running",
    progress: Math.max(state.progress, 4),
    elapsedSec: 0,
    message: "Starting WARP install in the background…",
    error: null,
    needsPassword: false,
  };
  emit();
  ensurePolling();

  try {
    const started = await installWarp(password);
    state = {
      ...state,
      message: started.message,
      status: started.status,
      running: true,
      phase: "running",
    };
    emit();
  } catch (e) {
    stopPollingSoon();
    const needsPassword =
      e instanceof WarpInstallError ? e.needsPassword : true;
    state = {
      ...state,
      running: false,
      phase: "failed",
      progress: 0,
      error: e instanceof Error ? e.message : "WARP install failed",
      needsPassword,
    };
    emit();
    throw e;
  }

  // Keep polling until backend marks success/failed.
  ensurePolling();
}

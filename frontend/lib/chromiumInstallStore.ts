/**
 * Module-level Playwright Chromium install tracker.
 * Survives Settings unmount / tab switches by polling the backend job.
 */

import {
  fetchTvProxyBrowserInstallStatus,
  installTvProxyBrowser,
  type TvBrowserInstallJobStatus,
  type TvProxyStatus,
} from "@/lib/tvProxy";

export type ChromiumInstallUiState = {
  running: boolean;
  phase: string;
  progress: number;
  elapsedSec: number;
  message: string | null;
  error: string | null;
  status: TvProxyStatus | null;
};

type Listener = (state: ChromiumInstallUiState) => void;

const listeners = new Set<Listener>();
let pollId: number | null = null;
let state: ChromiumInstallUiState = {
  running: false,
  phase: "idle",
  progress: 0,
  elapsedSec: 0,
  message: null,
  error: null,
  status: null,
};

function emit() {
  for (const listener of listeners) listener(state);
}

function applyJob(job: TvBrowserInstallJobStatus) {
  state = {
    running: job.running,
    phase: job.phase,
    progress: job.progress,
    elapsedSec: job.elapsed_sec,
    message: job.message || null,
    error: job.phase === "failed" ? job.message || "Install failed" : null,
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
    void fetchTvProxyBrowserInstallStatus()
      .then(applyJob)
      .catch(() => {
        /* keep last state */
      });
  }, 1000);
}

export function getChromiumInstallState(): ChromiumInstallUiState {
  return state;
}

export function subscribeChromiumInstall(listener: Listener): () => void {
  listeners.add(listener);
  listener(state);
  void fetchTvProxyBrowserInstallStatus()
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
export async function startChromiumInstallBackground(): Promise<void> {
  state = {
    ...state,
    running: true,
    phase: "running",
    progress: Math.max(state.progress, 4),
    elapsedSec: 0,
    message: "Starting Playwright Chromium install in the background…",
    error: null,
  };
  emit();
  ensurePolling();

  try {
    const started = await installTvProxyBrowser();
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
    state = {
      ...state,
      running: false,
      phase: "failed",
      progress: 0,
      error: e instanceof Error ? e.message : "Chromium install failed",
    };
    emit();
    throw e;
  }

  ensurePolling();
}

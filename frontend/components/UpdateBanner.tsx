"use client";

import { useEffect, useState } from "react";

import {
  checkForAppUpdate,
  openUpdateDownload,
  type AppUpdateCheck,
} from "@/lib/appUpdates";
import { isDesktopApp } from "@/lib/desktop";

const DISMISS_KEY = "oxidesync.update.dismissed";

function wasDismissedFor(tag: string): boolean {
  try {
    return sessionStorage.getItem(DISMISS_KEY) === tag;
  } catch {
    return false;
  }
}

function dismissFor(tag: string) {
  try {
    sessionStorage.setItem(DISMISS_KEY, tag);
  } catch {
    /* ignore */
  }
}

/** Runs a silent update check on desktop launch; shows a small banner if newer. */
export function UpdateBanner() {
  const [update, setUpdate] = useState<AppUpdateCheck | null>(null);

  useEffect(() => {
    if (!isDesktopApp()) return;

    const ac = new AbortController();
    void (async () => {
      const result = await checkForAppUpdate({ signal: ac.signal });
      if (ac.signal.aborted) return;
      if (!result.ok || !result.updateAvailable || !result.latestVersion) return;
      if (wasDismissedFor(result.latestVersion)) return;
      setUpdate(result);
    })();

    return () => ac.abort();
  }, []);

  if (!update?.latestVersion) return null;

  const downloadUrl = update.install?.url || update.htmlUrl;
  if (!downloadUrl) return null;

  return (
    <div
      className="fixed inset-x-0 bottom-0 z-[80] border-t border-accent/30 bg-surface-raised/95 px-4 py-3 backdrop-blur-md sm:px-6"
      role="status"
    >
      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3">
        <p className="font-body text-sm text-gray-200">
          Update available:{" "}
          <span className="font-mono text-accent-glow">{update.latestVersion}</span>
        </p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            className="cyber-btn"
            onClick={() => void openUpdateDownload(downloadUrl)}
          >
            Download
          </button>
          <button
            type="button"
            className="cyber-btn-ghost"
            onClick={() => {
              dismissFor(update.latestVersion!);
              setUpdate(null);
            }}
          >
            Later
          </button>
        </div>
      </div>
    </div>
  );
}

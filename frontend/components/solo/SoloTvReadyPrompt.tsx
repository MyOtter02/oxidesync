"use client";

import { useState } from "react";

import { openDesktopSettings } from "@/lib/desktopSettings";
import { isPlayOnTvError, type PlayOnTvError } from "@/lib/tvPlay";
import {
  installTvApp,
  startTvProxy,
  type TvReadyIssue,
} from "@/lib/tvProxy";

export interface SoloTvReadyPromptProps {
  error: PlayOnTvError | Error | string | null;
  onProxyStarted?: () => void;
  className?: string;
}

function issueFromError(
  error: PlayOnTvError | Error | string | null
): TvReadyIssue | "play_failed" | null {
  if (!error) return null;
  if (isPlayOnTvError(error)) return error.issue;
  const msg = (typeof error === "string" ? error : error.message).toLowerCase();
  if (msg.includes("not paired") || msg.includes("not set up") || msg.includes("setup")) {
    return "not_paired";
  }
  if (
    msg.includes("looks offline") ||
    msg.includes("unreachable") ||
    msg.includes("timed out") ||
    msg.includes("turn the tv on") ||
    msg.includes("cannot reach")
  ) {
    return "tv_off";
  }
  if (
    msg.includes("key server") ||
    msg.includes("package is") ||
    msg.includes("mac package") ||
    msg.includes("not installed on the tv") ||
    (msg.includes("oxidesolo") && msg.includes("install"))
  ) {
    return "update_needed";
  }
  if (msg.includes("proxy")) return "proxy_down";
  return "play_failed";
}

export function messageFromTvError(
  error: PlayOnTvError | Error | string | null
): string | null {
  if (!error) return null;
  if (typeof error === "string") return error;
  return error.message;
}

/** Error + CTA when Play on TV fails (setup missing, version mismatch, or proxy offline). */
export function SoloTvReadyPrompt({
  error,
  onProxyStarted,
  className = "",
}: SoloTvReadyPromptProps) {
  const [busyVariant, setBusyVariant] = useState<"light" | "default" | null>(
    null
  );
  const [proxyBusy, setProxyBusy] = useState(false);
  const [localMsg, setLocalMsg] = useState<string | null>(null);
  const issue = issueFromError(error);
  const message = localMsg || messageFromTvError(error);
  const busy = Boolean(busyVariant) || proxyBusy;

  if (!message) return null;

  const startProxy = async () => {
    setProxyBusy(true);
    setLocalMsg(null);
    try {
      await startTvProxy();
      setLocalMsg("TV proxy is online. Try Play on TV again.");
      onProxyStarted?.();
    } catch (e) {
      setLocalMsg(
        e instanceof Error
          ? `${e.message} Open Oxidesync on this computer and start the proxy from Settings → TV setup.`
          : "Could not start the proxy. Open Oxidesync on this computer and start it from Settings → TV setup."
      );
    } finally {
      setProxyBusy(false);
    }
  };

  const installApp = async (variant: "light" | "default") => {
    setBusyVariant(variant);
    setLocalMsg(null);
    try {
      const result = await installTvApp(variant);
      setLocalMsg(`${result.message} Try Play on TV again.`);
      onProxyStarted?.();
    } catch (e) {
      setLocalMsg(
        e instanceof Error
          ? e.message
          : "Could not install. Turn on Developer Mode → Key Server on the TV, then retry."
      );
    } finally {
      setBusyVariant(null);
    }
  };

  return (
    <div className={`solo-tv-ready-prompt ${className}`.trim()} role="alert">
      <p className="solo-tv-ready-prompt-msg">{message}</p>
      <div className="solo-tv-ready-prompt-actions">
        {issue === "not_paired" && (
          <button
            type="button"
            className="solo-btn-secondary"
            onClick={() => openDesktopSettings("tv")}
          >
            Open TV setup
          </button>
        )}
        {issue === "update_needed" && (
          <>
            <button
              type="button"
              className="solo-btn-primary"
              disabled={busy}
              onClick={() => void installApp("light")}
            >
              {busyVariant === "light" ? "Installing light…" : "Install light"}
            </button>
            <button
              type="button"
              className="solo-btn-secondary"
              disabled={busy}
              onClick={() => void installApp("default")}
            >
              {busyVariant === "default"
                ? "Installing default…"
                : "Install default"}
            </button>
            <button
              type="button"
              className="solo-btn-secondary"
              onClick={() => openDesktopSettings("tv")}
            >
              Open TV setup
            </button>
          </>
        )}
        {issue === "proxy_down" && (
          <>
            <button
              type="button"
              className="solo-btn-primary"
              disabled={busy}
              onClick={() => void startProxy()}
            >
              {proxyBusy ? "Starting…" : "Start TV proxy"}
            </button>
            <button
              type="button"
              className="solo-btn-secondary"
              onClick={() => openDesktopSettings("proxy")}
            >
              Open Proxy
            </button>
          </>
        )}
        {issue === "tv_off" && (
          <button
            type="button"
            className="solo-btn-secondary"
            onClick={() => openDesktopSettings("tv")}
          >
            Open TV setup
          </button>
        )}
        {issue === "play_failed" && (
          <button
            type="button"
            className="solo-btn-secondary"
            onClick={() => openDesktopSettings("tv")}
          >
            Open TV setup
          </button>
        )}
      </div>
    </div>
  );
}

"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { ProgressActionButton } from "@/components/solo/ProgressActionButton";
import { rememberPrivacyEgress } from "@/lib/privacyEmbed";
import {
  connectWarp,
  fetchWarpStatus,
  WarpInstallError,
  type WarpStatus,
} from "@/lib/privacyWarp";
import { setTvProxyEgress } from "@/lib/tvProxy";
import {
  getWarpInstallState,
  startWarpInstallBackground,
  subscribeWarpInstall,
} from "@/lib/warpInstallStore";
import { dismissWarpSecurePrompt } from "@/lib/warpSecurePrompt";

type WarpSecureNetworkPromptProps = {
  open: boolean;
  /** Stream plugin name that triggered the prompt (for copy). */
  pluginName?: string | null;
  onClose: () => void;
};

type Phase = "install" | "connect" | null;

/**
 * First-run popup when enabling a streaming plugin: offer Cloudflare WARP
 * so desktop (+ TV) traffic leaves the Mac through a more private tunnel.
 */
export function WarpSecureNetworkPrompt({
  open,
  pluginName = null,
  onClose,
}: WarpSecureNetworkPromptProps) {
  const titleId = useId();
  const onCloseRef = useRef(onClose);
  const [warp, setWarp] = useState<WarpStatus | null>(null);
  const [macPassword, setMacPassword] = useState("");
  const [passwordPrompt, setPasswordPrompt] = useState(false);
  const [phase, setPhase] = useState<Phase>(null);
  const [progress, setProgress] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  const finishAndClose = () => {
    dismissWarpSecurePrompt();
    onCloseRef.current();
  };

  useEffect(() => {
    if (!open) return;
    setMacPassword("");
    setPasswordPrompt(false);
    setPhase(null);
    setProgress(0);
    setElapsedSec(0);
    setMessage(null);
    setError(null);
    setBusy(false);
    let cancelled = false;
    void fetchWarpStatus()
      .then((status) => {
        if (cancelled) return;
        setWarp(status);
        if (status.installed && status.connected) {
          dismissWarpSecurePrompt();
          onCloseRef.current();
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    return subscribeWarpInstall((next) => {
      if (next.status) setWarp(next.status);
      if (next.running || next.phase === "running") {
        setPhase("install");
        setProgress(next.progress);
        setElapsedSec(next.elapsedSec);
        setBusy(true);
        if (next.message) setMessage(next.message);
        setError(null);
      } else if (next.phase === "success") {
        setProgress(100);
        setMessage(
          next.message || "Cloudflare WARP installed — connecting…"
        );
        setMacPassword("");
        setPasswordPrompt(false);
        setError(null);
        rememberPrivacyEgress({ privacy: true, proxy: null });
        void (async () => {
          try {
            setPhase("connect");
            setProgress(12);
            const result = await connectWarp();
            setWarp(result.status);
            rememberPrivacyEgress({ privacy: true, proxy: null });
            setMessage(result.message || "WARP connected — network is secured");
            setProgress(100);
            window.setTimeout(() => finishAndClose(), 700);
          } catch (e) {
            setError(
              e instanceof Error
                ? e.message
                : "Installed, but could not connect WARP yet"
            );
            setPhase(null);
            setBusy(false);
            setProgress(0);
            setElapsedSec(0);
          }
        })();
      } else if (next.phase === "failed") {
        setError(next.error || next.message || "WARP install failed");
        setPhase(null);
        setProgress(0);
        setElapsedSec(0);
        setBusy(false);
        if (next.needsPassword) {
          setMacPassword("");
          setPasswordPrompt(true);
        } else {
          setPasswordPrompt(false);
        }
      }
    });
  }, [open]);

  useEffect(() => {
    if (!open || phase !== "connect") return;
    const start = Date.now();
    const id = window.setInterval(() => {
      const elapsed = Date.now() - start;
      setElapsedSec(Math.floor(elapsed / 1000));
      setProgress(88 * (1 - Math.exp(-elapsed / 12_000)));
    }, 200);
    return () => window.clearInterval(id);
  }, [open, phase]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      if (!busy) finishAndClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open, busy, onClose]);

  if (!open || typeof document === "undefined") return null;

  const runWarpInstall = async (password?: string) => {
    if (getWarpInstallState().running) {
      setMessage("WARP install already running in the background");
      return;
    }
    setPasswordPrompt(false);
    setBusy(true);
    setPhase("install");
    setProgress(4);
    setElapsedSec(0);
    setError(null);
    setMessage(
      "WARP install running in the background — approve UAC if prompted"
    );
    try {
      await startWarpInstallBackground(password);
      void setTvProxyEgress({ privacy_egress: true }).catch(() => undefined);
      rememberPrivacyEgress({ privacy: true, proxy: null });
    } catch (e) {
      const needsPassword =
        e instanceof WarpInstallError ? e.needsPassword : false;
      setError(e instanceof Error ? e.message : "WARP install failed");
      setBusy(false);
      setPhase(null);
      if (needsPassword) {
        setMacPassword("");
        setPasswordPrompt(true);
      }
    }
  };

  const onInstallClick = () => {
    if (getWarpInstallState().running) {
      setMessage("WARP install already running in the background");
      return;
    }
    setError(null);
    // macOS Homebrew needs a login password; Windows winget uses UAC instead.
    if (warp?.needs_password) {
      setMacPassword("");
      setPasswordPrompt(true);
      return;
    }
    void runWarpInstall();
  };

  const onInstallWithPassword = async () => {
    const password = macPassword.trim();
    if (!password) {
      setError("Enter your login password to continue.");
      return;
    }
    setMacPassword("");
    await runWarpInstall(password);
  };

  const onConnect = async () => {
    setBusy(true);
    setPhase("connect");
    setProgress(8);
    setElapsedSec(0);
    setError(null);
    try {
      const result = await connectWarp();
      setWarp(result.status);
      void setTvProxyEgress({ privacy_egress: true }).catch(() => undefined);
      rememberPrivacyEgress({ privacy: true, proxy: null });
      setMessage(result.message || "WARP connected");
      setProgress(100);
      window.setTimeout(() => finishAndClose(), 600);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not connect WARP");
      setPhase(null);
      setProgress(0);
      setElapsedSec(0);
      setBusy(false);
    }
  };

  const installed = Boolean(warp?.installed);
  const connected = Boolean(warp?.connected);

  return createPortal(
    <div
      className="solo-warp-secure-backdrop"
      role="presentation"
      data-oxide="warp-secure-prompt"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) finishAndClose();
      }}
    >
      <div
        className="solo-warp-secure"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <header className="solo-warp-secure-head">
          <div>
            <p className="solo-warp-secure-kicker">Secure network</p>
            <h2 id={titleId} className="solo-warp-secure-title">
              Install Cloudflare WARP
            </h2>
          </div>
          <button
            type="button"
            className="solo-warp-secure-close"
            aria-label="Close"
            disabled={busy && phase === "install"}
            onClick={() => finishAndClose()}
          >
            ✕
          </button>
        </header>

        <p className="solo-warp-secure-body">
          {pluginName
            ? `${pluginName} is ready.`
            : "Your streaming plugin is ready."}{" "}
          Cloudflare WARP tunnels this computer through Cloudflare so desktop
          and TV streams leave your network more privately — no router setup.
        </p>

        <p className="solo-warp-secure-meta">
          {connected
            ? "WARP connected"
            : installed
              ? "WARP installed · not connected"
              : "WARP not installed"}
          {warp?.brew_available ? " · tools ready" : ""}
        </p>

        {warp?.hint ? (
          <p className="solo-warp-secure-status is-warn">{warp.hint}</p>
        ) : null}
        {message ? (
          <p className="solo-warp-secure-status">{message}</p>
        ) : null}
        {error ? (
          <p className="solo-warp-secure-status is-error">{error}</p>
        ) : null}

        <div className="solo-warp-secure-actions">
          {!installed || phase === "install" || passwordPrompt ? (
            <ProgressActionButton
              mode={
                phase === "install"
                  ? "running"
                  : passwordPrompt
                    ? "password"
                    : "idle"
              }
              progress={progress}
              elapsedSec={elapsedSec}
              label="Install Cloudflare WARP"
              runningLabel="Installing WARP"
              blocked={busy && phase !== "install"}
              password={macPassword}
              onPasswordChange={setMacPassword}
              onPasswordSubmit={() => void onInstallWithPassword()}
              onPasswordCancel={() => {
                setPasswordPrompt(false);
                setMacPassword("");
                setError(null);
              }}
              passwordLabel="Password needed to install WARP"
              passwordPlaceholder="Login password"
              onClick={onInstallClick}
            />
          ) : !connected || phase === "connect" ? (
            <ProgressActionButton
              mode={phase === "connect" ? "running" : "idle"}
              progress={progress}
              elapsedSec={elapsedSec}
              label="Connect WARP"
              runningLabel="Connecting WARP"
              blocked={busy && phase !== "connect"}
              onClick={() => void onConnect()}
            />
          ) : (
            <p className="solo-warp-secure-status">
              WARP is connected. You are good to stream.
            </p>
          )}

          <button
            type="button"
            className="solo-btn-secondary"
            disabled={busy && phase === "install"}
            onClick={() => finishAndClose()}
          >
            {busy && phase === "install" ? "Keep installing in background" : "Not now"}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

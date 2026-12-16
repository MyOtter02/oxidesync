"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { ProgressActionButton } from "@/components/solo/ProgressActionButton";
import {
  IconAlert,
  IconBrowser,
  IconCheck,
  IconChevron,
  IconChromium,
  IconDownload,
  IconProxy,
  IconRoute,
  IconShield,
  IconTv,
} from "@/components/solo/SoloIcons";
import {
  fetchTvProxyStatus,
  setTvProxyBrowser,
  setTvProxyEgress,
  startTvProxy,
  stopTvProxy,
  type TvProxyStatus,
} from "@/lib/tvProxy";
import { rememberPrivacyEgress } from "@/lib/privacyEmbed";
import {
  connectWarp,
  disconnectWarp,
  fetchWarpStatus,
  WarpInstallError,
  type WarpStatus,
} from "@/lib/privacyWarp";
import {
  fetchBrewInstallJob,
  startBrewSetupInstall,
} from "@/lib/homebrewSetup";
import {
  getWarpInstallState,
  startWarpInstallBackground,
  subscribeWarpInstall,
} from "@/lib/warpInstallStore";
import {
  getChromiumInstallState,
  startChromiumInstallBackground,
  subscribeChromiumInstall,
} from "@/lib/chromiumInstallStore";
import { sendMacIpToTv } from "@/lib/homeTvs";

type WarpPhase = "install" | "connect" | "disconnect" | null;
type SecurityModal = "browser" | "warp" | "egress" | null;

type TvProxyPanelProps = {
  /** Compact variant for the LG wizard proxy step. */
  compact?: boolean;
};

function ProxySwitch({
  label,
  description,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  description?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      className={`solo-tv-proxy-switch${disabled ? " is-disabled" : ""}`}
      onClick={() => {
        if (!disabled) onChange(!checked);
      }}
    >
      <span className="solo-tv-proxy-switch-copy">
        <span className="solo-tv-proxy-switch-label">{label}</span>
        {description ? (
          <span className="solo-tv-proxy-switch-desc">{description}</span>
        ) : null}
      </span>
      <span
        className={`solo-tv-proxy-switch-track${checked ? " is-on" : ""}`}
        aria-hidden
      >
        <span className="solo-tv-proxy-switch-thumb" />
      </span>
    </button>
  );
}

export function TvProxyPanel({ compact = false }: TvProxyPanelProps) {
  const [proxy, setProxy] = useState<TvProxyStatus | null>(null);
  const [warp, setWarp] = useState<WarpStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [warpPhase, setWarpPhase] = useState<WarpPhase>(null);
  const [warpProgress, setWarpProgress] = useState(0);
  const [warpElapsed, setWarpElapsed] = useState(0);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [egressDraft, setEgressDraft] = useState("");
  const [privacyDraft, setPrivacyDraft] = useState(true);
  const [macPassword, setMacPassword] = useState("");
  const [warpPasswordPrompt, setWarpPasswordPrompt] = useState(false);
  const [brewPasswordPrompt, setBrewPasswordPrompt] = useState(false);
  const [brewPhase, setBrewPhase] = useState<"install" | null>(null);
  const [brewProgress, setBrewProgress] = useState(0);
  const [brewElapsed, setBrewElapsed] = useState(0);
  const [chromiumPhase, setChromiumPhase] = useState<"install" | null>(null);
  const [chromiumProgress, setChromiumProgress] = useState(0);
  const [chromiumElapsed, setChromiumElapsed] = useState(0);
  const [securityModal, setSecurityModal] = useState<SecurityModal>(null);
  const [browserDraft, setBrowserDraft] = useState("default");
  const egressSeeded = useRef(false);
  const modalTitleId = useId();
  const modalPanelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    return subscribeChromiumInstall((next) => {
      if (next.status) setProxy(next.status);
      if (next.running || next.phase === "running") {
        setChromiumPhase("install");
        setChromiumProgress(next.progress);
        setChromiumElapsed(next.elapsedSec);
        if (next.message) setMessage(next.message);
        setError(null);
      } else if (next.phase === "success") {
        setChromiumProgress(100);
        setMessage(
          next.message ||
            "Playwright Chromium ready — you can leave Settings anytime"
        );
        setError(null);
        window.setTimeout(() => {
          setChromiumPhase(null);
          setChromiumProgress(0);
          setChromiumElapsed(0);
        }, 600);
        void fetchTvProxyStatus()
          .then(setProxy)
          .catch(() => undefined);
      } else if (next.phase === "failed") {
        setError(next.error || next.message || "Chromium install failed");
        setChromiumPhase(null);
        setChromiumProgress(0);
        setChromiumElapsed(0);
      }
    });
  }, []);

  useEffect(() => {
    return subscribeWarpInstall((next) => {
      if (next.status) setWarp(next.status);
      if (next.running || next.phase === "running") {
        setWarpPhase("install");
        setWarpProgress(next.progress);
        setWarpElapsed(next.elapsedSec);
        setBusy(true);
        if (next.message) setMessage(next.message);
        setError(null);
      } else if (next.phase === "success") {
        setWarpProgress(100);
        setMessage(
          next.message ||
            "Cloudflare WARP installed — you can leave Settings anytime"
        );
        setMacPassword("");
        setWarpPasswordPrompt(false);
        setError(null);
        rememberPrivacyEgress({
          privacy: true,
          proxy: egressDraft.trim() || null,
        });
        setPrivacyDraft(true);
        window.setTimeout(() => {
          setWarpPhase(null);
          setWarpProgress(0);
          setWarpElapsed(0);
          setBusy(false);
        }, 600);
        void fetchWarpStatus()
          .then(setWarp)
          .catch(() => undefined);
      } else if (next.phase === "failed") {
        setError(next.error || next.message || "WARP install failed");
        setWarpPhase(null);
        setWarpProgress(0);
        setWarpElapsed(0);
        setBusy(false);
        if (next.needsPassword) {
          setMacPassword("");
          setWarpPasswordPrompt(true);
        } else {
          setWarpPasswordPrompt(false);
        }
      }
    });
  }, [egressDraft]);

  useEffect(() => {
    if (warpPhase !== "connect") return;
    const start = Date.now();
    const id = window.setInterval(() => {
      const elapsed = Date.now() - start;
      setWarpElapsed(Math.floor(elapsed / 1000));
      setWarpProgress(88 * (1 - Math.exp(-elapsed / 12_000)));
    }, 100);
    return () => window.clearInterval(id);
  }, [warpPhase]);

  const refresh = useCallback(async () => {
    try {
      const [next, warpNext] = await Promise.all([
        fetchTvProxyStatus(),
        fetchWarpStatus().catch(() => null),
      ]);
      setProxy(next);
      if (warpNext) {
        setWarp(warpNext);
      }
      if (!egressSeeded.current) {
        setEgressDraft(next.egress_proxy ?? "");
        setPrivacyDraft(
          next.privacy_egress === undefined ? true : Boolean(next.privacy_egress)
        );
        egressSeeded.current = true;
      }
      rememberPrivacyEgress({
        privacy:
          next.privacy_egress === undefined ? true : Boolean(next.privacy_egress),
        proxy: next.egress_proxy ?? null,
      });
      if (next.error) setError(next.error);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not read proxy status");
    }
  }, []);

  useEffect(() => {
    void refresh();
    const id = window.setInterval(() => void refresh(), 4000);
    return () => window.clearInterval(id);
  }, [refresh]);

  useEffect(() => {
    if (!securityModal) return;
    if (securityModal === "browser") {
      setBrowserDraft(proxy?.browser_id ?? "default");
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setSecurityModal(null);
      }
    };
    window.addEventListener("keydown", onKey);
    window.setTimeout(() => {
      modalPanelRef.current
        ?.querySelector<HTMLElement>("button, input, [href]")
        ?.focus();
    }, 40);
    return () => window.removeEventListener("keydown", onKey);
  }, [securityModal, proxy?.browser_id]);

  const running = Boolean(proxy?.running);
  const browserId = proxy?.browser_id ?? "default";
  const options = proxy?.browser_options ?? [
    {
      id: "default",
      label: "Default (Playwright Chromium)",
      path: null,
      available: true,
    },
  ];

  const onSaveBrowser = async () => {
    if (browserDraft === browserId) {
      setSecurityModal(null);
      setMessage("Stream browser unchanged");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await setTvProxyBrowser(browserDraft);
      setProxy(result.status);
      setMessage(
        result.status.running
          ? `${result.message} · stop and start the proxy to apply`
          : result.message
      );
      setSecurityModal(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not set browser");
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const onStart = async () => {
    if (proxy?.browser_ready === false) {
      setError(
        proxy.browser_hint ||
          "Stream browser is not ready. Install Playwright Chromium or switch back to Default."
      );
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const next = await startTvProxy();
      setProxy(next);
      if (next.browser_ready === false) {
        setError(
          next.browser_hint ||
            "Proxy started, but stream browser is not ready for TV resolve."
        );
      } else {
        setMessage(`Proxy running at ${next.origin}`);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Start failed");
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const onStop = async () => {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const next = await stopTvProxy();
      setProxy(next);
      if (next.running) {
        setError(
          "Proxy is still running. Try Stop again, or quit any serve-tv process on port 3005."
        );
      } else {
        setMessage("Proxy stopped");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Stop failed");
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const onSendMacIp = async () => {
    setBusy(true);
    setError(null);
    setMessage("Sending this computer’s LAN IP to the TV…");
    try {
      const ip = (proxy?.lan_ip || "").trim();
      const result = await sendMacIpToTv({
        ip: ip && ip !== "127.0.0.1" ? ip : undefined,
      });
      setMessage(result.detail || result.message);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not send LAN IP");
    } finally {
      setBusy(false);
    }
  };

  const onInstall = async () => {
    if (proxy?.node_available === false) {
      setError(
        "Node.js is missing. Install the runtime tools first, then retry Playwright."
      );
      return;
    }
    if (getChromiumInstallState().running) {
      setMessage("Chromium install already running in the background");
      return;
    }
    setError(null);
    setMessage(
      "Chromium install running in the background — safe to leave Settings"
    );
    setChromiumPhase("install");
    setChromiumProgress(4);
    setChromiumElapsed(0);
    try {
      await startChromiumInstallBackground();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Install failed");
      setChromiumPhase(null);
      setChromiumProgress(0);
      setChromiumElapsed(0);
      await refresh();
    }
  };

  const pollBrewInstall = async () => {
    const start = Date.now();
    setBrewPhase("install");
    setBusy(true);
    for (;;) {
      const elapsed = Date.now() - start;
      setBrewElapsed(Math.floor(elapsed / 1000));
      setBrewProgress(90 * (1 - Math.exp(-elapsed / 20_000)));
      let job;
      try {
        job = await fetchBrewInstallJob();
      } catch {
        await new Promise((r) => window.setTimeout(r, 1500));
        continue;
      }
      if (job.phase === "success") {
        setBrewProgress(100);
        setMessage(job.message || "Node.js tools ready");
        setBrewPasswordPrompt(false);
        setMacPassword("");
        setError(null);
        window.setTimeout(() => {
          setBrewPhase(null);
          setBrewProgress(0);
          setBrewElapsed(0);
          setBusy(false);
        }, 500);
        await refresh();
        return;
      }
      if (job.phase === "failed") {
        setError(job.message || "Tool install failed");
        setBrewPhase(null);
        setBrewProgress(0);
        setBrewElapsed(0);
        setBusy(false);
        if (job.needs_password) {
          setBrewPasswordPrompt(true);
          setMacPassword("");
        }
        return;
      }
      await new Promise((r) => window.setTimeout(r, 1500));
    }
  };

  const onInstallBrewClick = () => {
    setError(null);
    setMacPassword("");
    setBrewPasswordPrompt(true);
  };

  const onInstallBrewWithPassword = async () => {
    if (!macPassword.trim() && proxy?.brew_available === false) {
      setError("Enter your login password to continue.");
      return;
    }
    setBrewPasswordPrompt(false);
    setError(null);
    setMessage("Installing runtime tools…");
    try {
      await startBrewSetupInstall({
        password: macPassword,
        installNode: true,
      });
      void pollBrewInstall();
    } catch (e) {
      const err = e as Error & { needsPassword?: boolean };
      setError(err.message || "Tool install failed");
      setBusy(false);
      if (err.needsPassword) {
        setBrewPasswordPrompt(true);
        setMacPassword("");
      }
    }
  };

  const onSaveEgress = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await setTvProxyEgress({
        egress_proxy: egressDraft.trim(),
        privacy_egress: privacyDraft,
      });
      setProxy(result.status);
      setEgressDraft(result.status.egress_proxy ?? "");
      setPrivacyDraft(Boolean(result.status.privacy_egress));
      rememberPrivacyEgress({
        privacy: Boolean(result.status.privacy_egress),
        proxy: result.status.egress_proxy ?? null,
      });
      setMessage(result.message);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save privacy egress");
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const finishWarpProgress = () => {
    setWarpProgress(100);
    window.setTimeout(() => {
      setWarpPhase(null);
      setWarpProgress(0);
      setWarpElapsed(0);
    }, 450);
  };

  const onInstallWarpClick = () => {
    if (getWarpInstallState().running) {
      setMessage("WARP install already running in the background");
      return;
    }
    setError(null);
    // macOS Homebrew needs a login password; Windows winget uses UAC instead.
    if (warp?.needs_password) {
      setMacPassword("");
      setWarpPasswordPrompt(true);
      return;
    }
    void onInstallWarpDirect();
  };

  const onInstallWarpDirect = async (password?: string) => {
    if (getWarpInstallState().running) {
      setMessage("WARP install already running in the background");
      return;
    }
    setWarpPasswordPrompt(false);
    setError(null);
    setMessage(
      "WARP install running in the background — approve UAC if prompted"
    );
    try {
      await startWarpInstallBackground(password);
      if (!privacyDraft) {
        setPrivacyDraft(true);
        void setTvProxyEgress({ privacy_egress: true });
      }
      rememberPrivacyEgress({
        privacy: true,
        proxy: egressDraft.trim() || null,
      });
    } catch (e) {
      const needsPw =
        e instanceof WarpInstallError ? e.needsPassword : false;
      setError(e instanceof Error ? e.message : "WARP install failed");
      if (needsPw) {
        setMacPassword("");
        setWarpPasswordPrompt(true);
      }
    }
  };

  const onInstallWarpWithPassword = async () => {
    if (!macPassword.trim()) {
      setError("Enter your login password to continue.");
      return;
    }
    const password = macPassword;
    setMacPassword("");
    await onInstallWarpDirect(password);
  };

  const onConnectWarp = async () => {
    setBusy(true);
    setWarpPhase("connect");
    setWarpProgress(8);
    setWarpElapsed(0);
    setError(null);
    try {
      const result = await connectWarp();
      setWarp(result.status);
      setPrivacyDraft(true);
      rememberPrivacyEgress({
        privacy: true,
        proxy: egressDraft.trim() || null,
      });
      setMessage(result.message);
      finishWarpProgress();
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not connect WARP");
      setWarpPhase(null);
      setWarpProgress(0);
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const onDisconnectWarp = async () => {
    setBusy(true);
    setWarpPhase("disconnect");
    setError(null);
    try {
      const result = await disconnectWarp();
      setWarp(result.status);
      setMessage(result.message);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not disconnect WARP");
      await refresh();
    } finally {
      setWarpPhase(null);
      setBusy(false);
    }
  };

  const chromiumReady = Boolean(proxy?.playwright_ready);
  const browserReady = Boolean(proxy?.browser_ready);
  const needsChromium = !browserReady;
  const isAppleHost =
    typeof navigator !== "undefined" &&
    (/Mac|iPhone|iPad/i.test(navigator.platform || "") ||
      /Macintosh/i.test(navigator.userAgent || ""));
  const needsRuntimeTools =
    proxy?.node_available === false ||
    (isAppleHost && proxy?.brew_available === false);

  return (
    <div className={`solo-tv-proxy-panel ${compact ? "is-compact" : ""}`}>
      {!compact && (
        <div className="solo-settings-block-head solo-tv-proxy-head">
          <div className="solo-tv-proxy-head-main">
            <span className="solo-tv-proxy-section-icon" aria-hidden>
              <IconProxy />
            </span>
            <div>
              <h3 className="solo-tv-proxy-title">TV proxy</h3>
              <p className="solo-tv-proxy-copy">
                Streams for the TV go through this computer. Chromium stream
                browser is recommended for reliable TV resolve.
              </p>
            </div>
          </div>
          <span
            className={`solo-tv-proxy-pill ${running ? "is-on" : "is-off"}`}
          >
            {running ? "Online" : "Offline"}
          </span>
        </div>
      )}

      {running && proxy?.origin && (
        <p className="solo-tv-proxy-status is-on">
          Running at {proxy.origin}
          {proxy.detached !== false ? " · stays on after quit" : ""}
        </p>
      )}

      {proxy?.script_found === false && (
        <p className="solo-tv-proxy-status is-warn">
          TV proxy files are missing from this install. Rebuild the desktop
          package (includes bundled TV scripts), or open Oxidesync from the
          oxidesync repo.
        </p>
      )}

      {needsRuntimeTools && (
        <div className="solo-tv-proxy-field">
          <span className="solo-tv-proxy-label">Runtime tools</span>
          <span className="solo-tv-proxy-hint">
            {isAppleHost
              ? "This computer needs Homebrew + Node for Playwright, WARP, and the TV proxy. One button installs both."
              : "This computer needs Node.js for Playwright, WARP, and the TV proxy. Install Node.js 22+, then restart Oxidesync."}
          </span>
          {isAppleHost ? (
            <ProgressActionButton
              mode={
                brewPhase === "install"
                  ? "running"
                  : brewPasswordPrompt
                    ? "password"
                    : "idle"
              }
              progress={brewProgress}
              elapsedSec={brewElapsed}
              label="Install Homebrew + Node"
              runningLabel="Installing runtime tools"
              blocked={busy && brewPhase !== "install"}
              icon={<IconDownload />}
              password={macPassword}
              onPasswordChange={setMacPassword}
              onPasswordSubmit={() => void onInstallBrewWithPassword()}
              onPasswordCancel={() => {
                setBrewPasswordPrompt(false);
                setMacPassword("");
                setError(null);
              }}
              passwordLabel="Password needed to install tools"
              passwordPlaceholder="Login password"
              onClick={onInstallBrewClick}
            />
          ) : (
            <p className="solo-tv-proxy-status is-warn">
              Download Node.js from nodejs.org, or install via winget / apt /
              your package manager — then restart the app.
            </p>
          )}
        </div>
      )}

      <div className="solo-tv-proxy-security-grid is-with-browser">
        <button
          type="button"
          className="solo-tv-proxy-security-card is-wide"
          onClick={() => setSecurityModal("browser")}
        >
          <span className="solo-tv-proxy-security-icon is-browser" aria-hidden>
            <IconChromium />
          </span>
          <span className="solo-tv-proxy-security-body">
            <span className="solo-tv-proxy-security-top">
              <span className="solo-tv-proxy-security-title">Stream browser</span>
              <span className="solo-tv-proxy-badge is-recommended">
                <IconTv />
                Recommended
              </span>
              <span
                className={`solo-tv-proxy-badge ${
                  browserReady ? "is-ready" : "is-needed"
                }`}
              >
                {browserReady ? (
                  <>
                    <IconCheck />
                    Ready
                  </>
                ) : (
                  <>
                    <IconAlert />
                    Needs Chromium
                  </>
                )}
              </span>
            </span>
            <span className="solo-tv-proxy-security-meta">
              {proxy?.browser_label ?? "Default (Playwright Chromium)"}
              {needsChromium ? " · install required" : " · tap to change"}
            </span>
          </span>
          <span className="solo-tv-proxy-security-chevron" aria-hidden>
            <IconChevron />
          </span>
        </button>

        <button
          type="button"
          className="solo-tv-proxy-security-card"
          onClick={() => setSecurityModal("warp")}
        >
          <span className="solo-tv-proxy-security-icon" aria-hidden>
            <IconShield />
          </span>
          <span className="solo-tv-proxy-security-body">
            <span className="solo-tv-proxy-security-top">
              <span className="solo-tv-proxy-security-title">Cloudflare WARP</span>
              <span className="solo-tv-proxy-badge is-security">Security</span>
            </span>
            <span className="solo-tv-proxy-security-meta">
              {warp?.connected
                ? "Connected"
                : warpPhase === "install"
                  ? "Installing…"
                  : warp?.installed
                    ? "Installed · tap to connect"
                    : "Not installed · tap to set up"}
            </span>
          </span>
          <span className="solo-tv-proxy-security-chevron" aria-hidden>
            <IconChevron />
          </span>
        </button>

        <button
          type="button"
          className="solo-tv-proxy-security-card"
          onClick={() => setSecurityModal("egress")}
        >
          <span className="solo-tv-proxy-security-icon" aria-hidden>
            <IconRoute />
          </span>
          <span className="solo-tv-proxy-security-body">
            <span className="solo-tv-proxy-security-top">
              <span className="solo-tv-proxy-security-title">
                Advanced egress
              </span>
              <span className="solo-tv-proxy-badge is-security">Security</span>
            </span>
            <span className="solo-tv-proxy-security-meta">
              {privacyDraft ? "Privacy on" : "Privacy off"}
              {egressDraft.trim()
                ? " · custom proxy"
                : warp?.connected
                  ? " · WARP path"
                  : " · direct"}
            </span>
          </span>
          <span className="solo-tv-proxy-security-chevron" aria-hidden>
            <IconChevron />
          </span>
        </button>
      </div>

      {(proxy?.egress_proxy ||
        proxy?.privacy_egress ||
        warp?.connected) && (
        <p className="solo-tv-proxy-meta">
          Active: {warp?.connected ? "WARP" : proxy?.egress_proxy || "direct"}
          {proxy?.privacy_egress ? " · privacy on" : ""}
          {proxy?.lan_ip && proxy.lan_ip !== "127.0.0.1"
            ? ` · LAN IP ${proxy.lan_ip}`
            : ""}
        </p>
      )}

      <div className="solo-tv-proxy-actions">
        {!running ? (
          <button
            type="button"
            className="solo-btn-primary"
            disabled={busy || proxy?.script_found === false}
            onClick={() => void onStart()}
          >
            {busy ? "Starting…" : "Start TV proxy"}
          </button>
        ) : (
          <button
            type="button"
            className="solo-btn-primary solo-tv-proxy-stop"
            disabled={busy}
            onClick={() => void onStop()}
          >
            {busy ? "Stopping…" : "Stop TV proxy"}
          </button>
        )}
        <button
          type="button"
          className="solo-btn-secondary"
          disabled={busy || !proxy?.lan_ip || proxy.lan_ip === "127.0.0.1"}
          onClick={() => void onSendMacIp()}
        >
          {busy ? "Sending…" : "Send LAN IP to TV"}
        </button>
      </div>

      {message && !error && (
        <p className="solo-tv-proxy-status is-info">{message}</p>
      )}
      {error && <p className="solo-tv-proxy-status is-warn">{error}</p>}

      {securityModal &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="solo-tv-proxy-modal-backdrop"
            role="presentation"
            onClick={(e) => {
              if (e.target === e.currentTarget) setSecurityModal(null);
            }}
          >
            <div
              ref={modalPanelRef}
              className="solo-tv-proxy-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby={modalTitleId}
            >
              <header className="solo-tv-proxy-modal-head">
                <div className="solo-tv-proxy-modal-head-main">
                  <span
                    className={`solo-tv-proxy-security-icon is-modal${
                      securityModal === "browser" ? " is-browser" : ""
                    }`}
                    aria-hidden
                  >
                    {securityModal === "browser" ? (
                      <IconChromium />
                    ) : securityModal === "warp" ? (
                      <IconShield />
                    ) : (
                      <IconRoute />
                    )}
                  </span>
                  <div>
                    <p className="solo-tv-proxy-browser-kicker">
                      {securityModal === "browser" ? (
                        <span className="solo-tv-proxy-badge is-recommended">
                          <IconTv />
                          Recommended for TV proxy
                        </span>
                      ) : (
                        <span className="solo-tv-proxy-badge is-security">
                          Security
                        </span>
                      )}
                    </p>
                    <h3 id={modalTitleId} className="solo-tv-proxy-modal-title">
                      {securityModal === "browser"
                        ? "Stream browser"
                        : securityModal === "warp"
                          ? "Cloudflare WARP"
                          : "Advanced egress"}
                    </h3>
                  </div>
                </div>
                <button
                  type="button"
                  className="solo-btn-secondary solo-tv-proxy-modal-close"
                  onClick={() => setSecurityModal(null)}
                >
                  Close
                </button>
              </header>

              <div className="solo-tv-proxy-modal-body">
                {securityModal === "browser" ? (
                  <>
                    <p className="solo-tv-proxy-hint">
                      TV stream resolve needs Chromium. Keep Default
                      (Playwright Chromium) unless you want another installed
                      Chromium browser.
                    </p>

                    {needsChromium ? (
                      <div className="solo-tv-proxy-browser-need">
                        <span className="solo-tv-proxy-browser-need-icon" aria-hidden>
                          <IconAlert />
                        </span>
                        <div>
                          <p className="solo-tv-proxy-browser-need-title">
                            Chromium required
                          </p>
                          <p className="solo-tv-proxy-browser-need-copy">
                            Install Playwright Chromium before starting the TV
                            proxy so streams can resolve on webOS.
                          </p>
                        </div>
                      </div>
                    ) : null}

                    <div
                      className="solo-tv-proxy-browser-options"
                      role="radiogroup"
                      aria-label="Stream browser"
                    >
                      {options.map((opt) => {
                        const selected = opt.id === browserDraft;
                        const disabled =
                          busy || (!opt.available && opt.id !== "default");
                        const isDefault = opt.id === "default";
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            role="radio"
                            aria-checked={selected}
                            disabled={disabled}
                            className={`solo-tv-proxy-browser-option ${
                              selected ? "is-selected" : ""
                            }`}
                            onClick={() => {
                              if (!disabled) setBrowserDraft(opt.id);
                            }}
                          >
                            <span
                              className="solo-tv-proxy-browser-option-icon"
                              aria-hidden
                            >
                              {isDefault ? <IconChromium /> : <IconBrowser />}
                            </span>
                            <span className="solo-tv-proxy-browser-option-body">
                              <span className="solo-tv-proxy-browser-option-label">
                                {isDefault
                                  ? "Default (Playwright Chromium)"
                                  : opt.label}
                              </span>
                              <span className="solo-tv-proxy-browser-option-meta">
                                {isDefault
                                  ? "Best for TV proxy"
                                  : !opt.available
                                    ? "Not installed"
                                    : "Installed Chromium"}
                              </span>
                            </span>
                            {isDefault ? (
                              <span className="solo-tv-proxy-browser-option-tag">
                                Rec
                              </span>
                            ) : null}
                          </button>
                        );
                      })}
                    </div>

                    {proxy?.browser_hint && (
                      <p className="solo-tv-proxy-status is-warn">
                        {proxy.browser_hint}
                      </p>
                    )}

                    <ProgressActionButton
                      className="solo-tv-proxy-install"
                      mode={chromiumPhase === "install" ? "running" : "idle"}
                      progress={chromiumProgress}
                      elapsedSec={chromiumElapsed}
                      label={
                        chromiumReady
                          ? "Repair / reinstall Chromium"
                          : "Install Chromium"
                      }
                      runningLabel="Installing Chromium"
                      blocked={busy && chromiumPhase !== "install"}
                      icon={<IconDownload />}
                      onClick={() => void onInstall()}
                    />

                    <button
                      type="button"
                      className="solo-btn-primary"
                      disabled={busy}
                      onClick={() => void onSaveBrowser()}
                    >
                      {busy ? "Saving…" : "Save stream browser"}
                    </button>
                  </>
                ) : securityModal === "warp" ? (
                  <>
                    <p className="solo-tv-proxy-hint">
                      Default privacy path for desktop + TV. WARP tunnels this
                      computer through Cloudflare with no router setup. Install
                      runs in the background — you can leave Settings anytime.
                    </p>
                    <p className="solo-tv-proxy-meta">
                      {warp?.connected
                        ? "WARP connected"
                        : warp?.installed
                          ? "WARP installed · not connected"
                          : "WARP not installed"}
                      {warp?.brew_available ? " · tools ready" : ""}
                    </p>
                    {warp?.hint && (
                      <p className="solo-tv-proxy-status is-warn">{warp.hint}</p>
                    )}

                    {warp?.installed &&
                    warpPhase !== "install" &&
                    !warpPasswordPrompt ? (
                      <ProxySwitch
                        label="Connect WARP"
                        description="Route desktop + TV traffic through Cloudflare"
                        checked={Boolean(warp.connected) || warpPhase === "connect"}
                        disabled={
                          busy ||
                          warpPhase === "connect" ||
                          warpPhase === "disconnect"
                        }
                        onChange={(next) => {
                          if (next) void onConnectWarp();
                          else void onDisconnectWarp();
                        }}
                      />
                    ) : (
                      <ProgressActionButton
                        mode={
                          warpPhase === "install"
                            ? "running"
                            : warpPasswordPrompt
                              ? "password"
                              : "idle"
                        }
                        progress={warpProgress}
                        elapsedSec={warpElapsed}
                        label="Install Cloudflare WARP"
                        runningLabel="Installing WARP"
                        blocked={busy && warpPhase !== "install"}
                        icon={<IconDownload />}
                        password={macPassword}
                        onPasswordChange={setMacPassword}
                        onPasswordSubmit={() => void onInstallWarpWithPassword()}
                        onPasswordCancel={() => {
                          setWarpPasswordPrompt(false);
                          setMacPassword("");
                          setError(null);
                        }}
                        passwordLabel="Password needed to install WARP"
                        passwordPlaceholder="Login password"
                        onClick={onInstallWarpClick}
                      />
                    )}
                  </>
                ) : (
                  <>
                    <p className="solo-tv-proxy-hint">
                      Leave the proxy empty when using WARP. Only set a
                      SOCKS/HTTP URL if you use Clash/SSH instead. Restart the
                      TV proxy after changing this.
                    </p>

                    <ProxySwitch
                      label="Privacy mode"
                      description="Hide OxideSync Referer on desktop + WebRTC hardening on TV Chromium"
                      checked={privacyDraft}
                      disabled={busy}
                      onChange={setPrivacyDraft}
                    />

                    <label className="solo-tv-proxy-field">
                      <span className="solo-tv-proxy-label">
                        Custom egress URL
                      </span>
                      <input
                        className="solo-tv-proxy-input"
                        type="text"
                        placeholder="socks5://127.0.0.1:1080 (optional)"
                        value={egressDraft}
                        disabled={busy}
                        onChange={(e) => setEgressDraft(e.target.value)}
                        autoComplete="off"
                        spellCheck={false}
                      />
                    </label>

                    <button
                      type="button"
                      className="solo-btn-primary"
                      disabled={busy}
                      onClick={() => void onSaveEgress()}
                    >
                      {busy ? "Saving…" : "Save privacy settings"}
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}

"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { ProgressActionButton } from "@/components/solo/ProgressActionButton";
import {
  IconAlert,
  IconDownload,
  IconProxy,
  IconTv,
} from "@/components/solo/SoloIcons";
import { apiUrl } from "@/lib/backend";
import {
  fetchHomeTvs,
  getPreferredTvId,
} from "@/lib/homeTvs";
import type { ResolvedDesktopSettingsTab } from "@/lib/desktopSettings";
import { apiFetch } from "@/lib/ngrok";
import {
  fetchTvDevCredentials,
  fetchTvPairingStatus,
  fetchTvProxyStatus,
  fetchTvReachability,
  installTvApp,
  startTvProxy,
  type TvPairingStatus,
  type TvProxyStatus,
} from "@/lib/tvProxy";

function isKeyServerInstallError(message: string): boolean {
  return /key server|developer mode|timed out|econnrefused|unreachable|no route|host is down|novacom/i.test(
    message
  );
}

function savedSetupPassphrase(): { ip: string; passphrase: string } | null {
  try {
    const raw = localStorage.getItem("oxidesync_lg_setup_v1");
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      ip?: string;
      passphrase?: string;
    };
    const passphrase = (parsed.passphrase || "").trim();
    if (!passphrase) return null;
    return { ip: (parsed.ip || "").trim(), passphrase };
  } catch {
    return null;
  }
}

export type SettingsHealthAlert = {
  id: string;
  severity: "error" | "warn";
  title: string;
  message: string;
  icon: "tv" | "proxy" | "alert";
  /** Prefill reconnect form when SSH key is broken. */
  repair?: {
    deviceId: string;
    ip: string;
  };
  action?: {
    label: string;
    kind: "tab" | "start_proxy" | "reconnect" | "install_tv";
    tab?: ResolvedDesktopSettingsTab;
  };
};

function missingInstallRequirements(pairing: TvPairingStatus): string[] {
  const missing: string[] = [];
  const err = (pairing.error || "").trim();
  if (/passphrase|privatekey|openssh|ssh key/i.test(err)) {
    missing.push(
      "TV SSH key is broken. Reconnect with Key Server ON and the current passphrase."
    );
  }
  if (pairing.needs_key_server) {
    missing.push(
      "Developer Mode → Key Server is off or unreachable on the TV."
    );
  }
  if (pairing.ipk_found === false) {
    missing.push("No OxideSolo package (.ipk) found on this computer.");
  }
  if (!pairing.paired) {
    missing.push("No TV is paired yet.");
  }
  return missing;
}

type SettingsHealthBannersProps = {
  active: boolean;
  onGoTab: (tab: ResolvedDesktopSettingsTab) => void;
};

async function collectHealthAlerts(): Promise<SettingsHealthAlert[]> {
  const alerts: SettingsHealthAlert[] = [];

  let pairing: TvPairingStatus | null = null;
  let proxy: TvProxyStatus | null = null;
  let repairDeviceId = "lg-tv";
  let repairIp = "";
  let tvLabel = "TV";
  let onlineCount = 0;
  let pairedCount = 0;

  try {
    pairing = await fetchTvPairingStatus();
  } catch {
    pairing = null;
  }

  try {
    proxy = await fetchTvProxyStatus();
  } catch {
    proxy = null;
  }

  try {
    const listed = await fetchHomeTvs();
    pairedCount = listed.devices.length;
    onlineCount = listed.devices.filter((d) => d.online).length;
    const preferred = getPreferredTvId();
    const my =
      (preferred && listed.devices.find((d) => d.id === preferred)) ||
      listed.devices.find((d) => d.online) ||
      listed.devices.find((d) => d.id === "lg-tv") ||
      listed.devices[0] ||
      null;
    if (my) {
      tvLabel = my.label || "TV";
      repairDeviceId = my.id;
      repairIp = (my.ip || "").trim();
    }
  } catch {
    /* optional */
  }

  // Connection / SSH / offline noise only when no TV is active.
  const noActiveTv = onlineCount === 0;

  if (!pairing?.paired && pairedCount === 0) {
    alerts.push({
      id: "not-paired",
      severity: "warn",
      title: "No TV paired",
      message:
        "Pair a TV in TV setup and install OxideSolo so Play on TV can work.",
      icon: "tv",
      action: { label: "Open TV setup", kind: "tab", tab: "tv" },
    });
  } else if (pairing?.paired || pairedCount > 0) {
    const pairingError = (pairing?.error || "").trim();
    const passphraseBroken =
      /passphrase|privatekey|openssh|ssh key/i.test(pairingError);

    if (passphraseBroken) {
      // Always offer reconnect when SSH auth is broken — even if a TV still
      // looks "online". Install / Send Mac IP will keep failing until fixed.
      alerts.push({
        id: "tv-ssh-broken",
        severity: "warn",
        title: "TV connection key is broken",
        message:
          "Key Server ON on the TV, then paste the current 6-character passphrase below and tap Reconnect TV.",
        icon: "alert",
        repair: { deviceId: repairDeviceId, ip: repairIp },
        action: { label: "Reconnect", kind: "reconnect" },
      });
    } else if (noActiveTv && pairing?.needs_key_server) {
      alerts.push({
        id: "tv-key-server",
        severity: "warn",
        title: "Key Server required",
        message:
          "Turn on Developer Mode → Key Server on the TV so Oxidesync can check and update OxideSolo.",
        icon: "tv",
        action: { label: "Open TV setup", kind: "tab", tab: "tv" },
      });
    } else if (pairing?.update_available) {
      const pkg = pairing.package_version || "latest";
      const inst = pairing.installed_version;
      alerts.push({
        id: "tv-wrong-app",
        severity: "warn",
        title: "Install OxideSolo update",
        message: inst
          ? `TV has ${inst} · local package ${pkg}`
          : `OxideSolo ${pkg} is ready to install on the TV`,
        icon: "alert",
        action: { label: "Install", kind: "install_tv" },
      });
    } else if (
      noActiveTv &&
      pairing?.package_version &&
      !pairing.installed_version &&
      pairingError
    ) {
      alerts.push({
        id: "tv-version-unknown",
        severity: "warn",
        title: "Could not check TV app version",
        message: pairingError,
        icon: "alert",
        action: { label: "Open TV setup", kind: "tab", tab: "tv" },
      });
    }

    if (noActiveTv) {
      try {
        const reach = await fetchTvReachability();
        if (!repairIp && reach.ip) repairIp = reach.ip;
        if (!reach.reachable && reach.message) {
          alerts.push({
            id: "tv-offline",
            severity: "warn",
            title: "TV is offline",
            message: reach.message,
            icon: "tv",
            action: { label: "Open TV setup", kind: "tab", tab: "tv" },
          });
        }
      } catch {
        alerts.push({
          id: "tv-check-failed",
          severity: "warn",
          title: "Could not check TV",
          message:
            "Turn the TV on, keep Developer Mode active, then reopen Settings.",
          icon: "tv",
          action: { label: "Open TV setup", kind: "tab", tab: "tv" },
        });
      }

      // Prefer listed offline state when reachability did not already alert.
      if (
        pairedCount > 0 &&
        !alerts.some((a) => a.id === "tv-offline" || a.id === "tv-check-failed")
      ) {
        alerts.push({
          id: "tv-offline",
          severity: "warn",
          title: `${tvLabel} is offline`,
          message:
            "Turn the TV on and keep Developer Mode active so Oxidesync can reach it.",
          icon: "tv",
          action: { label: "Open TV setup", kind: "tab", tab: "tv" },
        });
      }
    }

    // Keep repair IP on the SSH alert if reachability found it later.
    const ssh = alerts.find((a) => a.id === "tv-ssh-broken");
    if (ssh?.repair && !ssh.repair.ip && repairIp) {
      ssh.repair.ip = repairIp;
    }
  }

  if (!proxy?.running) {
    alerts.push({
      id: "proxy-closed",
      severity: "warn",
      title: "TV proxy is closed",
      message:
        "Streams for the TV go through this computer. Start the proxy before Play on TV.",
      icon: "proxy",
      action: { label: "Start TV proxy", kind: "start_proxy" },
    });
  } else {
    const lan = (proxy.lan_ip || "").trim();
    if (!lan || lan === "127.0.0.1") {
      alerts.push({
        id: "mac-ip-wrong",
        severity: "warn",
        title: "LAN IP looks wrong for the TV",
        message:
          "This computer reports a loopback IP. Join the same Wi-Fi as the TV, then send the LAN IP from Proxy.",
        icon: "alert",
        action: { label: "Open Proxy", kind: "tab", tab: "proxy" },
      });
    }

    if (proxy.browser_ready === false) {
      alerts.push({
        id: "browser-not-ready",
        severity: "warn",
        title: "Stream browser not ready",
        message:
          proxy.browser_hint ||
          "Install Playwright Chromium on the Proxy tab. TV resolve needs Chromium.",
        icon: "proxy",
        action: { label: "Open Proxy", kind: "tab", tab: "proxy" },
      });
    }
  }

  return alerts;
}

async function reconnectTv(opts: {
  deviceId: string;
  ip: string;
  passphrase: string;
}): Promise<string> {
  const res = await apiFetch(apiUrl("/tv-setup/pair"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      device: opts.deviceId,
      ip: opts.ip.trim(),
      passphrase: opts.passphrase.trim(),
    }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    message?: string;
    detail?: string | null;
  };
  if (!res.ok || data.ok === false) {
    throw new Error(data.message || "Could not reconnect TV");
  }
  return data.detail || data.message || "TV reconnected";
}

export function SettingsHealthBanners({
  active,
  onGoTab,
}: SettingsHealthBannersProps) {
  const [alerts, setAlerts] = useState<SettingsHealthAlert[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [repairOpen, setRepairOpen] = useState(false);
  const [repairIp, setRepairIp] = useState("");
  const [repairPass, setRepairPass] = useState("");
  const [repairDevice, setRepairDevice] = useState("lg-tv");
  const [repairError, setRepairError] = useState<string | null>(null);
  const [installProgress, setInstallProgress] = useState(0);
  const [installElapsed, setInstallElapsed] = useState(0);
  const [installVariant, setInstallVariant] = useState<
    "light" | "default" | null
  >(null);
  const [keyConfirm, setKeyConfirm] = useState<{
    deviceId: string;
    ip: string;
    passphrase: string;
  } | null>(null);
  const installing = busyId === "tv-wrong-app";
  const installLock = useRef(false);
  const keyServerFailCount = useRef(0);
  const repairOpenRef = useRef(false);
  const repairBusyRef = useRef(false);
  const repairIpTouchedRef = useRef(false);
  const repairPassRef = useRef("");
  const repairIpRef = useRef("");
  const repairDeviceRef = useRef("lg-tv");

  repairOpenRef.current = repairOpen;
  repairPassRef.current = repairPass;
  repairIpRef.current = repairIp;
  repairDeviceRef.current = repairDevice;

  const closeRepairForm = useCallback(() => {
    repairOpenRef.current = false;
    repairIpTouchedRef.current = false;
    setRepairOpen(false);
    setRepairPass("");
    repairPassRef.current = "";
    setRepairError(null);
  }, []);

  const refresh = useCallback(async () => {
    if (installLock.current || repairBusyRef.current) return;
    try {
      const next = await collectHealthAlerts();
      setAlerts(next);
      const ssh = next.find((a) => a.id === "tv-ssh-broken");
      if (ssh?.repair) {
        setRepairDevice(ssh.repair.deviceId);
        repairDeviceRef.current = ssh.repair.deviceId;
        // Prefill IP only until the user edits it (polling must not wipe typing).
        if (!repairIpTouchedRef.current && ssh.repair.ip) {
          setRepairIp(ssh.repair.ip);
          repairIpRef.current = ssh.repair.ip;
        }
        setRepairOpen(true);
        repairOpenRef.current = true;
      } else if (!repairOpenRef.current) {
        // Never clear passphrase / close form while the user is reconnecting.
        closeRepairForm();
      }
    } catch {
      setAlerts([
        {
          id: "health-failed",
          severity: "warn",
          title: "Could not check TV / proxy",
          message: "Backend may be offline. Restart Oxidesync and try again.",
          icon: "alert",
        },
      ]);
    }
  }, [closeRepairForm]);

  useEffect(() => {
    if (!active) return;
    void refresh();
    // Pause polling while passphrase / key-confirm UI is open.
    if (repairOpen || keyConfirm) return;
    const id = window.setInterval(() => void refresh(), 5000);
    return () => window.clearInterval(id);
  }, [active, refresh, repairOpen, keyConfirm]);

  useEffect(() => {
    if (!installing) return;
    const start = Date.now();
    const id = window.setInterval(() => {
      const elapsed = Date.now() - start;
      setInstallElapsed(Math.floor(elapsed / 1000));
      setInstallProgress(90 * (1 - Math.exp(-elapsed / 16_000)));
    }, 100);
    return () => window.clearInterval(id);
  }, [installing]);

  if (
    !alerts.length &&
    !actionMsg &&
    !actionError &&
    !repairOpen &&
    !keyConfirm
  ) {
    return null;
  }

  const onReconnect = async () => {
    const ip = repairIpRef.current.trim();
    const passphrase = repairPassRef.current.trim();
    const deviceId = repairDeviceRef.current.trim() || "lg-tv";
    if (!ip || !passphrase) {
      setRepairError("Enter the TV IP and 6-character passphrase.");
      return;
    }
    repairBusyRef.current = true;
    setBusyId("tv-ssh-broken");
    setRepairError(null);
    setActionMsg(null);
    setActionError(null);
    try {
      const msg = await reconnectTv({
        deviceId,
        ip,
        passphrase,
      });
      setActionMsg(msg);
      closeRepairForm();
      await refresh();
    } catch (e) {
      setRepairError(
        e instanceof Error ? e.message : "Could not reconnect TV"
      );
    } finally {
      repairBusyRef.current = false;
      setBusyId(null);
    }
  };

  const openKeyConfirm = async (deviceHint?: string) => {
    const deviceId =
      (deviceHint || "").trim() ||
      repairDeviceRef.current.trim() ||
      "lg-tv";
    let ip = repairIpRef.current.trim();
    let passphrase = "";
    try {
      const creds = await fetchTvDevCredentials(deviceId);
      if (creds.ip) ip = creds.ip;
      if (creds.passphrase) passphrase = creds.passphrase;
      if (creds.device) repairDeviceRef.current = creds.device;
    } catch {
      /* fall through to local draft */
    }
    if (!passphrase) {
      const saved = savedSetupPassphrase();
      if (saved) {
        passphrase = saved.passphrase;
        if (!ip && saved.ip) ip = saved.ip;
      }
    }
    setKeyConfirm({
      deviceId: repairDeviceRef.current.trim() || deviceId,
      ip,
      passphrase,
    });
    setActionError(null);
  };

  const onInstallTv = async (variant: "light" | "default" = "light") => {
    if (installLock.current) return;
    installLock.current = true;
    setBusyId("tv-wrong-app");
    setInstallVariant(variant);
    setInstallProgress(6);
    setInstallElapsed(0);
    setActionMsg(null);
    setActionError(null);
    setKeyConfirm(null);
    try {
      let pairing: TvPairingStatus;
      try {
        pairing = await fetchTvPairingStatus();
      } catch {
        throw new Error(
          "Could not check TV status. Is the desktop backend running?"
        );
      }
      const missing = missingInstallRequirements(pairing);
      if (missing.length) {
        throw new Error(missing.join(" "));
      }
      const result = await installTvApp(variant);
      keyServerFailCount.current = 0;
      setInstallProgress(100);
      setActionMsg(result.message);
      window.setTimeout(() => {
        setBusyId(null);
        setInstallVariant(null);
        setInstallProgress(0);
        setInstallElapsed(0);
      }, 450);
      await refresh();
    } catch (e) {
      const message =
        e instanceof Error ? e.message : "Could not install on TV";
      if (isKeyServerInstallError(message)) {
        keyServerFailCount.current += 1;
        if (keyServerFailCount.current >= 2) {
          setBusyId(null);
          setInstallVariant(null);
          setInstallProgress(0);
          setInstallElapsed(0);
          await openKeyConfirm();
          return;
        }
      }
      setActionError(message);
      setBusyId(null);
      setInstallVariant(null);
      setInstallProgress(0);
      setInstallElapsed(0);
    } finally {
      installLock.current = false;
    }
  };

  const onAction = async (alert: SettingsHealthAlert) => {
    const action = alert.action;
    if (!action) return;
    setActionMsg(null);
    setActionError(null);
    setRepairError(null);

    if (action.kind === "tab" && action.tab) {
      onGoTab(action.tab);
      return;
    }

    if (action.kind === "reconnect") {
      if (alert.repair) {
        setRepairDevice(alert.repair.deviceId);
        repairDeviceRef.current = alert.repair.deviceId;
        if (alert.repair.ip && !repairIpTouchedRef.current) {
          setRepairIp(alert.repair.ip);
          repairIpRef.current = alert.repair.ip;
        }
      }
      setRepairOpen(true);
      repairOpenRef.current = true;
      return;
    }

    if (action.kind === "start_proxy") {
      setBusyId(alert.id);
      try {
        await startTvProxy();
        setActionMsg("TV proxy started");
        await refresh();
      } catch (e) {
        setActionError(
          e instanceof Error ? e.message : "Could not start TV proxy"
        );
      } finally {
        setBusyId(null);
      }
      return;
    }

    if (action.kind === "install_tv") {
      void onInstallTv();
    }
  };

  return (
    <div className="solo-settings-health" role="region" aria-label="TV and proxy status">
      {actionMsg && (
        <p className="solo-settings-health-toast" role="status">
          {actionMsg}
        </p>
      )}
      {actionError && (
        <p className="solo-settings-health-toast is-warn" role="alert">
          {actionError}
        </p>
      )}
      {keyConfirm ? (
        <div
          className="solo-settings-health-banner is-warn is-repair"
          role="alert"
        >
          <span className="solo-settings-health-icon" aria-hidden>
            <IconAlert />
          </span>
          <div className="solo-settings-health-copy">
            <p className="solo-settings-health-title">
              Still blocked after Key Server tip
            </p>
            <p className="solo-settings-health-msg">
              Install failed again. Check the Developer Mode passphrase on the
              TV. Is this the same code shown under Key Server right now?
            </p>
            <div className="solo-settings-health-key-confirm">
              {keyConfirm.ip ? (
                <p className="solo-settings-health-key-meta">
                  TV IP on file: <code>{keyConfirm.ip}</code>
                </p>
              ) : null}
              {keyConfirm.passphrase ? (
                <p className="solo-settings-health-key-code" aria-label="Stored passphrase">
                  {keyConfirm.passphrase}
                </p>
              ) : (
                <p className="solo-settings-health-msg">
                  No passphrase stored on this computer. Update it below.
                </p>
              )}
              <div className="solo-settings-health-repair-actions">
                <button
                  type="button"
                  className="solo-btn-primary"
                  disabled={Boolean(busyId)}
                  onClick={() => {
                    // Passphrase confirmed — do not ask about the key again
                    // on the next Key Server-like failure; show the real error.
                    keyServerFailCount.current = 0;
                    setKeyConfirm(null);
                    void onInstallTv();
                  }}
                >
                  Yes, retry install
                </button>
                <button
                  type="button"
                  className="solo-btn-secondary"
                  disabled={Boolean(busyId)}
                  onClick={() => {
                    const next = keyConfirm;
                    setKeyConfirm(null);
                    setRepairDevice(next.deviceId);
                    repairDeviceRef.current = next.deviceId;
                    if (next.ip) {
                      setRepairIp(next.ip);
                      repairIpRef.current = next.ip;
                    }
                    setRepairPass(next.passphrase);
                    repairPassRef.current = next.passphrase;
                    repairIpTouchedRef.current = Boolean(next.ip);
                    setRepairOpen(true);
                    repairOpenRef.current = true;
                    setRepairError(null);
                  }}
                >
                  No, update passphrase
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
      {alerts.map((alert) => {
        const isInstall = alert.action?.kind === "install_tv";
        return (
          <div
            key={alert.id}
            className={`solo-settings-health-banner is-${alert.severity}${
              alert.id === "tv-ssh-broken" && repairOpen ? " is-repair" : ""
            }${isInstall ? " is-install" : ""}`}
            role="alert"
          >
            <span className="solo-settings-health-icon" aria-hidden>
              {alert.icon === "tv" ? (
                <IconTv />
              ) : alert.icon === "proxy" ? (
                <IconProxy />
              ) : (
                <IconAlert />
              )}
            </span>
            <div className="solo-settings-health-copy">
              <p className="solo-settings-health-title">{alert.title}</p>
              <p className="solo-settings-health-msg">{alert.message}</p>
              {isInstall ? (
                <div className="solo-settings-health-install">
                  <ProgressActionButton
                    mode={
                      installing && installVariant === "light"
                        ? "running"
                        : "idle"
                    }
                    progress={
                      installing && installVariant === "light"
                        ? installProgress
                        : 0
                    }
                    elapsedSec={
                      installing && installVariant === "light"
                        ? installElapsed
                        : 0
                    }
                    label="Install light"
                    runningLabel="Installing light"
                    blocked={Boolean(busyId) && !(installing && installVariant === "light")}
                    icon={<IconDownload />}
                    onClick={() => void onInstallTv("light")}
                  />
                  <ProgressActionButton
                    mode={
                      installing && installVariant === "default"
                        ? "running"
                        : "idle"
                    }
                    progress={
                      installing && installVariant === "default"
                        ? installProgress
                        : 0
                    }
                    elapsedSec={
                      installing && installVariant === "default"
                        ? installElapsed
                        : 0
                    }
                    label="Install default"
                    runningLabel="Installing default"
                    blocked={
                      Boolean(busyId) &&
                      !(installing && installVariant === "default")
                    }
                    icon={<IconDownload />}
                    onClick={() => void onInstallTv("default")}
                  />
                  <p className="solo-settings-health-install-hint">
                    Light loads UI from this computer. Default is the full offline
                    package.
                  </p>
                </div>
              ) : null}
              {alert.id === "tv-ssh-broken" && repairOpen ? (
                <div className="solo-settings-health-repair">
                  <label className="solo-settings-health-field">
                    <span>TV IP</span>
                    <input
                      className="solo-tv-proxy-input"
                      type="text"
                      autoComplete="off"
                      spellCheck={false}
                      placeholder="192.168.1.x"
                      value={repairIp}
                      disabled={busyId === "tv-ssh-broken"}
                      onChange={(e) => {
                        repairIpTouchedRef.current = true;
                        repairIpRef.current = e.target.value;
                        setRepairIp(e.target.value);
                      }}
                    />
                  </label>
                  <label className="solo-settings-health-field">
                    <span>Passphrase</span>
                    <input
                      className="solo-tv-proxy-input"
                      type="text"
                      autoComplete="off"
                      spellCheck={false}
                      placeholder="6 characters from Developer Mode"
                      value={repairPass}
                      disabled={busyId === "tv-ssh-broken"}
                      onChange={(e) => {
                        repairPassRef.current = e.target.value;
                        setRepairPass(e.target.value);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          void onReconnect();
                        }
                      }}
                    />
                  </label>
                  {repairError ? (
                    <p className="solo-settings-health-repair-error">
                      {repairError}
                    </p>
                  ) : null}
                  <div className="solo-settings-health-repair-actions">
                    <button
                      type="button"
                      className="solo-btn-primary"
                      disabled={busyId === "tv-ssh-broken"}
                      onClick={() => void onReconnect()}
                    >
                      {busyId === "tv-ssh-broken"
                        ? "Reconnecting…"
                        : "Reconnect TV"}
                    </button>
                    <button
                      type="button"
                      className="solo-btn-secondary"
                      disabled={busyId === "tv-ssh-broken"}
                      onClick={() => onGoTab("tv")}
                    >
                      Open TV setup
                    </button>
                    <button
                      type="button"
                      className="solo-btn-secondary"
                      disabled={busyId === "tv-ssh-broken"}
                      onClick={() => closeRepairForm()}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
            {alert.action &&
            !isInstall &&
            !(alert.id === "tv-ssh-broken" && repairOpen) ? (
              <button
                type="button"
                className="solo-btn-secondary solo-settings-health-action"
                disabled={busyId === alert.id}
                onClick={() => void onAction(alert)}
              >
                {busyId === alert.id ? "Working…" : alert.action.label}
              </button>
            ) : null}
          </div>
        );
      })}
      {repairOpen && !alerts.some((a) => a.id === "tv-ssh-broken") ? (
        <div
          className="solo-settings-health-banner is-warn is-repair"
          role="alert"
        >
          <span className="solo-settings-health-icon" aria-hidden>
            <IconAlert />
          </span>
          <div className="solo-settings-health-copy">
            <p className="solo-settings-health-title">Reconnect TV</p>
            <p className="solo-settings-health-msg">
              Paste the current Developer Mode passphrase, then tap Reconnect TV.
            </p>
            <div className="solo-settings-health-repair">
              <label className="solo-settings-health-field">
                <span>TV IP</span>
                <input
                  className="solo-tv-proxy-input"
                  type="text"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="192.168.1.x"
                  value={repairIp}
                  disabled={busyId === "tv-ssh-broken"}
                  onChange={(e) => {
                    repairIpTouchedRef.current = true;
                    repairIpRef.current = e.target.value;
                    setRepairIp(e.target.value);
                  }}
                />
              </label>
              <label className="solo-settings-health-field">
                <span>Passphrase</span>
                <input
                  className="solo-tv-proxy-input"
                  type="text"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="6 characters from Developer Mode"
                  value={repairPass}
                  disabled={busyId === "tv-ssh-broken"}
                  onChange={(e) => {
                    repairPassRef.current = e.target.value;
                    setRepairPass(e.target.value);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      void onReconnect();
                    }
                  }}
                />
              </label>
              {repairError ? (
                <p className="solo-settings-health-repair-error">{repairError}</p>
              ) : null}
              <div className="solo-settings-health-repair-actions">
                <button
                  type="button"
                  className="solo-btn-primary"
                  disabled={busyId === "tv-ssh-broken"}
                  onClick={() => void onReconnect()}
                >
                  {busyId === "tv-ssh-broken"
                    ? "Reconnecting…"
                    : "Reconnect TV"}
                </button>
                <button
                  type="button"
                  className="solo-btn-secondary"
                  disabled={busyId === "tv-ssh-broken"}
                  onClick={() => closeRepairForm()}
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { CyberWindow } from "@/components/CyberWindow";
import { ProgressActionButton } from "@/components/solo/ProgressActionButton";
import { apiUrl } from "@/lib/backend";
import { openDesktopSettings } from "@/lib/desktopSettings";
import { apiFetch } from "@/lib/ngrok";
import { sendMacIpToTv } from "@/lib/homeTvs";
import { openExternal } from "@/lib/openExternal";

type SetupAction =
  | "pair"
  | "install-light"
  | "install-default"
  | "proxy-start"
  | "send-ip";

type ConfirmAction = "install-light" | "install-default" | null;

export interface LgTvSetupProps {
  /**
   * Render the wizard inside a parent modal (e.g. Settings).
   * No trigger button and no full-screen page takeover.
   */
  embedded?: boolean;
  /**
   * Ares device to rebind on Connect (`lg-tv`, `lg-tv-2`, …).
   * Defaults to My TV (`lg-tv`). Ignored when `addNew` is true.
   */
  deviceId?: string;
  /** Allocate a new `lg-tv-N` instead of updating My TV. */
  addNew?: boolean;
}

const LG_DEV_SIGNUP =
  "https://webostv.developer.lge.com/develop/getting-started/developer-mode-app";
const LG_CONTENT_STORE_HINT =
  "On the TV open LG Content Store and search for “Developer Mode”.";

const STORAGE_KEY = "oxidesync_lg_setup_v1";

type SetupPath = "full" | "installed";

/** One screen = one job. Legacy ids remap in normalizeStep. */
type StepId =
  | "welcome"
  | "dev-mode"
  | "connect"
  | "install"
  | "proxy"
  | "done";

const FULL_STEPS: StepId[] = [
  "welcome",
  "dev-mode",
  "connect",
  "install",
  "proxy",
  "done",
];

const INSTALLED_STEPS: StepId[] = [
  "welcome",
  "connect",
  "proxy",
  "done",
];

const LEGACY_STEP: Record<string, StepId> = {
  welcome: "welcome",
  signup: "dev-mode",
  "install-dev": "dev-mode",
  "login-dev": "dev-mode",
  checkboxes: "dev-mode",
  "dev-mode": "dev-mode",
  credentials: "connect",
  connect: "connect",
  cli: "install",
  "install-solo": "install",
  install: "install",
  proxy: "proxy",
  done: "done",
};

function normalizeStep(
  raw: string | undefined,
  path: SetupPath
): StepId {
  const list = stepsFor(path);
  const mapped = raw ? LEGACY_STEP[raw] ?? "welcome" : "welcome";
  return list.includes(mapped) ? mapped : "welcome";
}

interface TvBrowserOption {
  id: string;
  label: string;
  path: string | null;
  available: boolean;
}

interface TvProxyStatus {
  running: boolean;
  port: number;
  lan_ip: string;
  origin: string;
  error: string | null;
  script_found: boolean;
  detached?: boolean;
  browser_id?: string;
  browser_label?: string;
  browser_path?: string | null;
  playwright_ready?: boolean;
  browser_ready?: boolean;
  browser_hint?: string | null;
  browser_options?: TvBrowserOption[];
}

interface CliStatus {
  installed: boolean;
  version: string | null;
  tools_dir: string;
  ipk_found: boolean;
  ipk_path: string | null;
  error: string | null;
}

interface AppVersionStatus {
  app_id: string;
  package_version: string | null;
  installed_version: string | null;
  installed: boolean;
  update_available: boolean;
  needs_key_server: boolean;
  paired: boolean;
  ipk_found: boolean;
  error: string | null;
}

interface ActionResult {
  ok: boolean;
  message: string;
  detail?: string | null;
}

interface SavedSetup {
  step: StepId;
  path: SetupPath;
  ip: string;
  passphrase: string;
  keyServerOn: boolean;
  devModeOn: boolean;
}

function stepsFor(path: SetupPath): StepId[] {
  return path === "installed" ? INSTALLED_STEPS : FULL_STEPS;
}

function loadSaved(): SavedSetup {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) throw new Error("empty");
    const parsed = JSON.parse(raw) as Partial<SavedSetup>;
    const path: SetupPath =
      parsed.path === "installed" ? "installed" : "full";
    return {
      step: normalizeStep(parsed.step, path),
      path,
      ip: parsed.ip ?? "",
      passphrase: parsed.passphrase ?? "",
      keyServerOn: Boolean(parsed.keyServerOn),
      devModeOn: Boolean(parsed.devModeOn),
    };
  } catch {
    return {
      step: "welcome",
      path: "full",
      ip: "",
      passphrase: "",
      keyServerOn: false,
      devModeOn: false,
    };
  }
}

async function fetchProxyStatus(): Promise<TvProxyStatus> {
  const res = await apiFetch(apiUrl("/tv-proxy/status"));
  if (!res.ok) throw new Error("Could not read TV proxy status");
  return (await res.json().catch(() => ({}))) as TvProxyStatus;
}

async function startProxy(): Promise<TvProxyStatus> {
  const res = await apiFetch(apiUrl("/tv-proxy/start"), { method: "POST" });
  const data = (await res.json().catch(() => ({}))) as TvProxyStatus;
  if (!res.ok) throw new Error(data.error || "Could not start TV proxy");
  return data;
}

async function fetchCliStatus(): Promise<CliStatus> {
  const res = await apiFetch(apiUrl("/tv-setup/cli/status"));
  if (!res.ok) throw new Error("Could not read CLI status");
  return (await res.json().catch(() => ({}))) as CliStatus;
}

async function fetchAppVersion(): Promise<AppVersionStatus> {
  const res = await apiFetch(apiUrl("/tv-setup/app-version"));
  if (!res.ok) throw new Error("Could not read TV app version");
  return (await res.json().catch(() => ({}))) as AppVersionStatus;
}

async function postAction(path: string, body?: unknown): Promise<ActionResult> {
  let res: Response;
  try {
    res = await apiFetch(apiUrl(path), {
      method: "POST",
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/load failed|failed to fetch|backend offline/i.test(msg)) {
      throw new Error(
        "Could not reach Oxidesync on this Mac. Restart the desktop app, then Connect again."
      );
    }
    throw err;
  }
  const data = (await res.json().catch(() => ({}))) as ActionResult;
  if (!res.ok || data.ok === false) {
    throw new Error(data.message || "Action failed");
  }
  return data;
}

function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  label: string
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      reject(
        new Error(
          `${label} timed out. Keep Dev Mode + Key Server ON, then try again.`
        )
      );
    }, ms);
    promise.then(
      (value) => {
        window.clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        window.clearTimeout(timer);
        reject(err);
      }
    );
  });
}

function Progress({ step, path }: { step: StepId; path: SetupPath }) {
  const list = stepsFor(path);
  const i = Math.max(0, list.indexOf(step));
  const total = list.length;
  const pct = Math.round(((i + 1) / total) * 100);
  return (
    <div className="mb-4 space-y-1.5">
      <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-gray-500">
        <span>
          Step {i + 1} of {total}
          {path === "installed" ? " · quick" : ""}
        </span>
        <span>{pct}%</span>
      </div>
      <div className="h-1 overflow-hidden border border-accent/20 bg-surface-overlay">
        <div
          className="h-full bg-accent shadow-cyber-glow transition-all duration-300"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

function CheckRow({
  checked,
  onChange,
  title,
  hint,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  title: string;
  hint: string;
}) {
  return (
    <label className="flex cursor-pointer items-start gap-3 border border-accent/25 bg-surface-overlay px-3 py-2.5 transition hover:border-accent/50">
      <input
        type="checkbox"
        className="mt-0.5 h-4 w-4 accent-[var(--cyber-blue,#2b50c0)]"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span>
        <span className="block font-display text-[11px] font-bold uppercase tracking-wider text-gray-100">
          {title}
        </span>
        <span className="mt-0.5 block font-body text-xs text-gray-400">
          {hint}
        </span>
      </span>
    </label>
  );
}

function PathCard({
  label,
  desc,
  cta,
  onClick,
  secondary,
  emphasize,
}: {
  label: string;
  desc: string;
  cta: string;
  onClick: () => void;
  secondary?: boolean;
  /** Green primary CTA (Connect). */
  emphasize?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`solo-lg-path-card flex min-h-0 flex-col items-start gap-2 border p-3.5 text-left transition hover:-translate-y-px sm:p-4 ${
        emphasize
          ? "solo-lg-path-card-connect border-emerald-400/35 bg-emerald-500/10 hover:border-emerald-300/55 hover:bg-emerald-500/15"
          : secondary
            ? "border-accent/25 bg-surface-overlay hover:border-accent/45"
            : "border-accent/40 bg-accent/10 shadow-cyber-glow hover:border-accent/60 hover:bg-accent/15"
      }`}
    >
      <span className="font-display text-[11px] font-bold uppercase tracking-[0.18em] text-white">
        {label}
      </span>
      <span className="flex-1 font-body text-sm leading-relaxed text-gray-300">
        {desc}
      </span>
      <span
        className={
          emphasize
            ? "solo-lg-connect-cta"
            : "font-mono text-[10px] uppercase tracking-widest text-accent-glow"
        }
      >
        {cta}
      </span>
    </button>
  );
}

export function LgTvSetup({
  embedded = false,
  deviceId = "lg-tv",
  addNew = false,
}: LgTvSetupProps) {
  const [open, setOpen] = useState(embedded);
  const [mounted, setMounted] = useState(false);
  const [action, setAction] = useState<SetupAction | null>(null);
  const [confirm, setConfirm] = useState<ConfirmAction>(null);
  const [progress, setProgress] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);
  const busyLock = useRef(false);
  const busy = Boolean(action);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [proxy, setProxy] = useState<TvProxyStatus | null>(null);
  const [cli, setCli] = useState<CliStatus | null>(null);
  const [appVersion, setAppVersion] = useState<AppVersionStatus | null>(null);

  const [step, setStep] = useState<StepId>("welcome");
  const [path, setPath] = useState<SetupPath>("full");
  const [ip, setIp] = useState("");
  const [passphrase, setPassphrase] = useState("");
  const [devModeOn, setDevModeOn] = useState(false);
  const [keyServerOn, setKeyServerOn] = useState(false);

  useEffect(() => {
    if (!action) return;
    const start = Date.now();
    const id = window.setInterval(() => {
      const elapsed = Date.now() - start;
      setElapsedSec(Math.floor(elapsed / 1000));
      setProgress(92 * (1 - Math.exp(-elapsed / 14_000)));
    }, 100);
    return () => window.clearInterval(id);
  }, [action]);

  useEffect(() => {
    setConfirm(null);
  }, [step]);

  const actionGen = useRef(0);

  const runLocked = useCallback(
    async (
      kind: SetupAction,
      work: (alive: () => boolean) => Promise<void>
    ) => {
      if (busyLock.current) return;
      const gen = ++actionGen.current;
      const alive = () => actionGen.current === gen;
      busyLock.current = true;
      setConfirm(null);
      setAction(kind);
      setProgress(6);
      setElapsedSec(0);
      setError(null);
      let settled = false;
      const unlock = () => {
        if (settled) return;
        settled = true;
        setAction(null);
        setProgress(0);
        setElapsedSec(0);
        busyLock.current = false;
      };
      // Hard UI unlock if a request hangs past the server timeout.
      const watchdog = window.setTimeout(() => {
        if (!alive()) return;
        actionGen.current += 1;
        setError(
          "Still waiting — timed out. Check the TV Key Server, then try again."
        );
        unlock();
      }, 55_000);
      try {
        await work(alive);
        if (!alive()) return;
        setProgress(100);
      } catch (e) {
        if (!alive()) return;
        setError(e instanceof Error ? e.message : "Action failed");
      } finally {
        window.clearTimeout(watchdog);
        if (alive()) window.setTimeout(unlock, 400);
      }
    },
    []
  );

  const requestConfirm = (kind: Exclude<ConfirmAction, null>) => {
    if (busyLock.current || busy) return;
    setError(null);
    setConfirm((prev) => (prev === kind ? null : kind));
  };

  useEffect(() => {
    const saved = loadSaved();
    setStep(saved.step);
    setPath(saved.path);
    setIp(saved.ip);
    setPassphrase(saved.passphrase);
    setDevModeOn(saved.devModeOn);
    setKeyServerOn(saved.keyServerOn);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          step,
          path,
          ip,
          passphrase,
          keyServerOn,
          devModeOn,
        })
      );
    } catch {
      // ignore
    }
  }, [step, path, ip, passphrase, keyServerOn, devModeOn]);

  const close = useCallback(() => {
    if (embedded) return;
    setOpen(false);
  }, [embedded]);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (embedded) {
      setOpen(true);
      return;
    }
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        close();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, close, embedded]);

  const refreshProxy = useCallback(async () => {
    try {
      const next = await fetchProxyStatus();
      setProxy(next);
      if (next.error) setError(next.error);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Proxy status failed");
    }
  }, []);

  const refreshCli = useCallback(async () => {
    try {
      const next = await fetchCliStatus();
      setCli(next);
    } catch (e) {
      setError(e instanceof Error ? e.message : "CLI status failed");
    }
  }, []);

  const refreshAppVersion = useCallback(async () => {
    try {
      const next = await fetchAppVersion();
      setAppVersion(next);
    } catch {
      // Pairing may not be ready yet.
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    void refreshProxy();
    void refreshCli();
    void refreshAppVersion();
    const id = window.setInterval(() => {
      void refreshProxy();
      void refreshAppVersion();
    }, 4000);
    return () => window.clearInterval(id);
  }, [open, refreshProxy, refreshCli, refreshAppVersion]);

  // Also check for updates when the setup button is visible (paired TVs).
  useEffect(() => {
    void refreshAppVersion();
    const id = window.setInterval(() => {
      void refreshAppVersion();
    }, 30000);
    return () => window.clearInterval(id);
  }, [refreshAppVersion]);

  const go = (next: StepId) => {
    setError(null);
    setInfo(null);
    setStep(next);
  };

  const startFullInstall = () => {
    setPath("full");
    go("dev-mode");
  };

  const startAlreadyInstalled = () => {
    setPath("installed");
    go("connect");
  };

  const nextStep = () => {
    const list = stepsFor(path);
    const i = list.indexOf(step);
    if (i >= 0 && i < list.length - 1) go(list[i + 1]);
  };

  const prevStep = () => {
    const list = stepsFor(path);
    const i = list.indexOf(step);
    if (i > 0) go(list[i - 1]);
    else if (step !== "welcome") go("welcome");
  };

  /** Connect / install always uses the IP currently typed in the form. */
  const pairPayload = () => {
    const body: Record<string, unknown> = {
      ip: ip.trim(),
      passphrase: passphrase.trim(),
    };
    if (addNew) {
      body.add_new = true;
    } else {
      body.device = deviceId.trim() || "lg-tv";
    }
    return body;
  };

  const onPair = () =>
    void runLocked("pair", async (alive) => {
      setInfo("Connecting to the TV…");
      // Proxy may already be up from a previous Connect — don't block on it.
      if (!proxy?.running) {
        try {
          setInfo("Starting Mac TV proxy…");
          const nextProxy = await withTimeout(
            startProxy(),
            15_000,
            "Starting proxy"
          );
          if (!alive()) return;
          setProxy(nextProxy);
        } catch (proxyErr) {
          if (!alive()) return;
          setInfo(
            proxyErr instanceof Error
              ? proxyErr.message
              : "TV proxy did not start. Trying connection anyway…"
          );
        }
      }
      try {
        await withTimeout(
          postAction("/tv-setup/ping", { ip: ip.trim() }),
          5_000,
          "Checking TV"
        );
      } catch (pingErr) {
        if (!alive()) return;
        setInfo(
          pingErr instanceof Error
            ? pingErr.message
            : "TV port not reachable yet. Trying pair anyway…"
        );
      }
      if (!alive()) return;
      const result = await withTimeout(
        postAction("/tv-setup/pair", pairPayload()),
        45_000,
        "Connect"
      );
      if (!alive()) return;
      setInfo(result.message);
      await refreshAppVersion();
      if (!alive()) return;
      void refreshProxy();
      go(path === "installed" ? "proxy" : "install");
    });

  const onInstallSolo = (variant: "light" | "default" = "light") =>
    void runLocked(
      variant === "default" ? "install-default" : "install-light",
      async (alive) => {
        setInfo(
          variant === "default"
            ? "Installing OxideSolo full package on the TV…"
            : "Installing OxideSolo on the TV…"
        );
        if (!cli?.installed) {
          await withTimeout(
            postAction("/tv-setup/cli/install"),
            120_000,
            "Installing CLI"
          );
          if (!alive()) return;
          await refreshCli();
        }
        if (!alive()) return;
        if (ip.trim() && passphrase.trim()) {
          await withTimeout(
            postAction("/tv-setup/pair", pairPayload()),
            45_000,
            "Connect"
          );
          if (!alive()) return;
        }
        const result = await withTimeout(
          postAction("/tv-setup/install-app", { variant }),
          120_000,
          "Install"
        );
        if (!alive()) return;
        setInfo(result.message);
        await refreshAppVersion();
        if (!alive()) return;
        go("proxy");
      }
    );

  const onStartProxy = () =>
    void runLocked("proxy-start", async (alive) => {
      const next = await withTimeout(startProxy(), 15_000, "Starting proxy");
      if (!alive()) return;
      setProxy(next);
      setInfo(`Proxy running at ${next.origin}`);
    });

  const canAdvanceDevMode = devModeOn && keyServerOn;
  const canAdvanceCredentials =
    ip.trim().length > 0 && passphrase.trim().length > 0;
  const running = Boolean(proxy?.running);
  const macIp = (proxy?.lan_ip || "").trim();

  const macLastOctet = macIp.includes(".")
    ? macIp.split(".").pop() || ""
    : "";
  const macIsHomePrefix = /^192\.168\.1\.\d{1,3}$/.test(macIp);
  const onSendMacIp = () =>
    void runLocked("send-ip", async (alive) => {
      setInfo("Sending this Mac’s IP to the TV…");
      const result = await withTimeout(
        sendMacIpToTv({
          ip: macIp && macIp !== "127.0.0.1" ? macIp : undefined,
          device: addNew ? undefined : deviceId.trim() || undefined,
        }),
        20_000,
        "Sending Mac IP"
      );
      if (!alive()) return;
      setInfo(result.detail || result.message);
    });

  const macIpCard =
    macIp && macIp !== "127.0.0.1" ? (
      <div className="space-y-1.5 border border-accent/35 bg-accent/10 px-3 py-3">
        <p className="font-display text-[10px] font-bold uppercase tracking-wider text-gray-300">
          Type this on the TV
        </p>
        <p className="font-mono text-xl font-bold tracking-wide text-white sm:text-2xl">
          {macIsHomePrefix ? (
            <>
              <span className="text-gray-500">192.168.1.</span>
              <span className="text-emerald-300">{macLastOctet}</span>
            </>
          ) : (
            macIp
          )}
        </p>
        <ProgressActionButton
          className="w-full"
          mode={action === "send-ip" ? "running" : "idle"}
          progress={action === "send-ip" ? progress : 0}
          elapsedSec={action === "send-ip" ? elapsedSec : 0}
          label="Send Mac IP to TV"
          runningLabel="Sending Mac IP"
          blocked={busy && action !== "send-ip"}
          onClick={onSendMacIp}
        />
      </div>
    ) : (
      <div className="border border-amber-500/30 bg-amber-500/10 px-3 py-2 font-mono text-[11px] text-amber-200">
        Start the proxy below to show this Mac’s IP.
      </div>
    );

  const windowTitle = useMemo(() => {
    switch (step) {
      case "welcome":
        return "LG_TV_SETUP.EXE";
      case "dev-mode":
        return "DEV_MODE.EXE";
      case "connect":
        return "CONNECT_TV.EXE";
      case "install":
        return "INSTALL_SOLO.EXE";
      case "proxy":
        return "MAC_PROXY.EXE";
      case "done":
        return "SETUP_COMPLETE.EXE";
      default:
        return "LG_TV_SETUP.EXE";
    }
  }, [step]);

  const heading = useMemo(() => {
    switch (step) {
      case "welcome":
        return "Set up your LG TV";
      case "dev-mode":
        return "Turn on Developer Mode";
      case "connect":
        return "Connect this Mac to the TV";
      case "install":
        return "Install OxideSolo on the TV";
      case "proxy":
        return "Start the Mac proxy";
      case "done":
        return "You’re ready";
      default:
        return "LG TV setup";
    }
  }, [step]);

  const nextDisabled =
    busy ||
    (step === "dev-mode" && !canAdvanceDevMode) ||
    (step === "connect" && !canAdvanceCredentials) ||
    (step === "proxy" && !running) ||
    step === "welcome" ||
    step === "install";

  const updateAvailable = Boolean(appVersion?.update_available);
  const needsKeyServer = Boolean(appVersion?.needs_key_server);
  const versionError = (appVersion?.error || "").trim();
  const sshKeyBroken =
    /passphrase|privatekey|openssh|ssh key/i.test(versionError);

  const updateBanner =
    updateAvailable || needsKeyServer || sshKeyBroken ? (
    <div className="space-y-2 border border-accent/40 bg-accent/10 p-3 shadow-cyber-glow">
      <p className="font-display text-[11px] font-bold uppercase tracking-wider text-white">
        {sshKeyBroken
          ? "TV key needs reconnect"
          : updateAvailable
            ? "TV app update available"
            : "Key Server required"}
      </p>
      <p className="font-mono text-[11px] text-gray-300">
        {sshKeyBroken
          ? versionError
          : updateAvailable
            ? `Installed ${appVersion?.installed_version ?? "none"} → package ${
                appVersion?.package_version ?? "?"
              }`
            : "Turn on Developer Mode → Key Server on the TV so Oxidesync can install or update OxideSolo."}
      </p>
      {(needsKeyServer || updateAvailable) && !sshKeyBroken && (
        <p className="font-mono text-[10px] text-amber-300">
          On the TV: Developer Mode → Key Server ON, then install from here.
        </p>
      )}
      {sshKeyBroken ? (
        <>
          <p className="font-mono text-[10px] text-amber-300">
            Open Connect in this wizard, paste the current 6-character
            passphrase with Key Server ON, then check for updates again.
          </p>
          <button
            type="button"
            className="cyber-btn-secondary w-full"
            disabled={busy}
            onClick={() => go("connect")}
          >
            Reconnect TV
          </button>
        </>
      ) : confirm === "install-light" ? (
        <div className="space-y-2">
          <p className="font-mono text-[10px] text-amber-200">
            Confirm light install on the TV? Key Server must stay ON.
          </p>
          <ProgressActionButton
            className="w-full"
            mode={action === "install-light" ? "running" : "idle"}
            progress={action === "install-light" ? progress : 0}
            elapsedSec={action === "install-light" ? elapsedSec : 0}
            label="Confirm light"
            runningLabel="Installing light"
            blocked={busy && action !== "install-light"}
            onClick={() => onInstallSolo("light")}
          />
          <button
            type="button"
            className="cyber-btn-ghost w-full"
            disabled={busy}
            onClick={() => setConfirm(null)}
          >
            Cancel
          </button>
        </div>
      ) : confirm === "install-default" ? (
        <div className="space-y-2">
          <p className="font-mono text-[10px] text-amber-200">
            Confirm default (full) install on the TV? Key Server must stay ON.
          </p>
          <ProgressActionButton
            className="w-full"
            mode={action === "install-default" ? "running" : "idle"}
            progress={action === "install-default" ? progress : 0}
            elapsedSec={action === "install-default" ? elapsedSec : 0}
            label="Confirm default"
            runningLabel="Installing default"
            blocked={busy && action !== "install-default"}
            onClick={() => onInstallSolo("default")}
          />
          <button
            type="button"
            className="cyber-btn-ghost w-full"
            disabled={busy}
            onClick={() => setConfirm(null)}
          >
            Cancel
          </button>
        </div>
      ) : (
        <div className="space-y-2">
          <ProgressActionButton
            className="w-full"
            mode="idle"
            progress={0}
            elapsedSec={0}
            label={
              updateAvailable
                ? `Install light ${appVersion?.package_version ?? ""}`.trim()
                : "Install light"
            }
            runningLabel="Installing light"
            blocked={busy || appVersion?.ipk_found === false}
            onClick={() => requestConfirm("install-light")}
          />
          <ProgressActionButton
            className="w-full"
            mode="idle"
            progress={0}
            elapsedSec={0}
            label={
              updateAvailable
                ? `Install default ${appVersion?.package_version ?? ""}`.trim()
                : "Install default"
            }
            runningLabel="Installing default"
            blocked={busy || appVersion?.ipk_found === false}
            onClick={() => requestConfirm("install-default")}
          />
          <p className="font-mono text-[10px] text-gray-500">
            Light loads UI from this Mac. Default is the full offline package.
          </p>
        </div>
      )}
      {!sshKeyBroken && appVersion?.ipk_found === false && (
        <p className="font-mono text-[10px] text-amber-300">
          No .ipk in webos/dist. Build the TV package first.
        </p>
      )}
    </div>
  ) : null;

  const wizardHeader = (
    <div className="mb-3 flex items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="cyber-tagline text-[10px] tracking-[0.25em]">
          OxideSolo · webOS
        </p>
        <h2 className="mt-1 font-display text-sm font-bold uppercase tracking-wider text-white sm:text-base">
          {heading}
        </h2>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <span
          className={`rounded-sm border px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider ${
            running
              ? "border-emerald-400/40 bg-emerald-500/10 text-emerald-300"
              : "border-accent/25 bg-surface-overlay text-gray-500"
          }`}
        >
          {running ? "proxy on" : "proxy off"}
        </span>
        {!embedded && (
          <button type="button" className="cyber-btn-ghost" onClick={close}>
            Close
          </button>
        )}
      </div>
    </div>
  );

  const wizardInner = (
    <div className="solo-lg-setup-shell">
      <div className="solo-lg-setup-top">
        {wizardHeader}
        {step !== "welcome" && <Progress step={step} path={path} />}
      </div>
      <div className="solo-lg-setup-scroll">
        {(step === "welcome" || step === "install" || step === "done") &&
          updateBanner && <div className="mb-4">{updateBanner}</div>}

        {step === "welcome" && (
          <div className="space-y-4">
            <p className="font-body text-sm leading-relaxed text-gray-300">
              One path at a time. Same Wi-Fi as the TV.
            </p>
            {appVersion?.installed &&
              appVersion.installed_version &&
              !updateAvailable && (
                <div className="border border-accent/25 bg-surface-overlay px-3 py-2 font-mono text-[11px] text-gray-400">
                  TV already has OxideSolo {appVersion.installed_version}
                </div>
              )}
            <div className="solo-lg-path-grid">
              <PathCard
                label="Add device"
                desc="Developer Mode, connect, then install OxideSolo."
                cta="Add device →"
                onClick={startFullInstall}
                secondary
              />
              <PathCard
                label="Connect"
                desc="Reconnect and start the Mac proxy."
                cta="Connect →"
                onClick={startAlreadyInstalled}
                emphasize
              />
            </div>
          </div>
        )}

        {step === "dev-mode" && (
          <div className="space-y-3">
            <ol className="list-decimal space-y-2 pl-4 font-body text-sm leading-relaxed text-gray-300">
              <li>
                Create or sign in to an LG developer account.{" "}
                <button
                  type="button"
                  className="solo-settings-text-link inline font-inherit"
                  onClick={() => void openExternal(LG_DEV_SIGNUP)}
                >
                  Open signup →
                </button>
              </li>
              <li>{LG_CONTENT_STORE_HINT}</li>
              <li>
                Open Developer Mode on the TV and sign in with that account.
              </li>
              <li>
                Turn on both switches below on the TV, then tick them here.
              </li>
            </ol>
            <div className="space-y-2">
              <CheckRow
                checked={devModeOn}
                onChange={setDevModeOn}
                title="Dev Mode Status → ON"
                hint="TV may restart once."
              />
              <CheckRow
                checked={keyServerOn}
                onChange={setKeyServerOn}
                title="Key Server → ON"
                hint="Needed so this Mac can pair. Keep it on for the next step."
              />
            </div>
            <p className="font-mono text-[10px] text-gray-500">
              The TV then shows an IP and passphrase. You enter those next.
            </p>
            {!canAdvanceDevMode && (
              <p className="font-mono text-[10px] text-amber-300">
                Tick both boxes to continue.
              </p>
            )}
          </div>
        )}

        {step === "connect" && (
          <div className="space-y-3">
            <p className="font-body text-sm leading-relaxed text-gray-300">
              Copy IP and passphrase from the Developer Mode app on the TV.
            </p>
            <label className="block space-y-1">
              <span className="font-display text-[10px] font-bold uppercase tracking-wider text-gray-400">
                TV IP
              </span>
              <input
                type="text"
                autoComplete="off"
                spellCheck={false}
                placeholder="e.g. 192.168.1.40"
                value={ip}
                onChange={(e) => setIp(e.target.value)}
                className="cyber-input"
              />
            </label>
            <label className="block space-y-1">
              <span className="font-display text-[10px] font-bold uppercase tracking-wider text-gray-400">
                Passphrase
              </span>
              <input
                type="text"
                autoComplete="off"
                spellCheck={false}
                placeholder="Under Key Server"
                value={passphrase}
                onChange={(e) => setPassphrase(e.target.value)}
                className="cyber-input"
              />
            </label>
            {path === "installed" && (
              <button
                type="button"
                className="cyber-btn-ghost w-full text-center"
                disabled={busy}
                onClick={() => go("proxy")}
              >
                Skip · proxy only
              </button>
            )}
          </div>
        )}

        {step === "install" && (
          <div className="space-y-3">
            <p className="font-body text-sm leading-relaxed text-gray-300">
              Keep Key Server ON. Install puts OxideSolo on the TV.
            </p>
            {!cli?.ipk_found && (
              <p className="font-mono text-[11px] text-amber-300">
                No TV package found in this build. Rebuild the desktop app,
                then retry.
              </p>
            )}
            {confirm === "install-light" ? (
              <div className="space-y-2">
                <p className="font-mono text-[10px] text-amber-200">
                  Confirm light install on this TV?
                </p>
                <ProgressActionButton
                  className="w-full"
                  mode={action === "install-light" ? "running" : "idle"}
                  progress={action === "install-light" ? progress : 0}
                  elapsedSec={action === "install-light" ? elapsedSec : 0}
                  label="Confirm light"
                  runningLabel="Installing light"
                  blocked={busy && action !== "install-light"}
                  onClick={() => onInstallSolo("light")}
                />
                <button
                  type="button"
                  className="cyber-btn-ghost w-full"
                  disabled={busy}
                  onClick={() => setConfirm(null)}
                >
                  Cancel
                </button>
              </div>
            ) : confirm === "install-default" ? (
              <div className="space-y-2">
                <p className="font-mono text-[10px] text-amber-200">
                  Confirm default (full) install on this TV?
                </p>
                <ProgressActionButton
                  className="w-full"
                  mode={action === "install-default" ? "running" : "idle"}
                  progress={action === "install-default" ? progress : 0}
                  elapsedSec={action === "install-default" ? elapsedSec : 0}
                  label="Confirm default"
                  runningLabel="Installing default"
                  blocked={busy && action !== "install-default"}
                  onClick={() => onInstallSolo("default")}
                />
                <button
                  type="button"
                  className="cyber-btn-ghost w-full"
                  disabled={busy}
                  onClick={() => setConfirm(null)}
                >
                  Cancel
                </button>
              </div>
            ) : (
              <>
                <ProgressActionButton
                  className="w-full"
                  mode="idle"
                  progress={0}
                  elapsedSec={0}
                  label="Install light"
                  runningLabel="Installing light"
                  blocked={busy || cli?.ipk_found === false}
                  onClick={() => requestConfirm("install-light")}
                />
                <ProgressActionButton
                  className="w-full"
                  mode="idle"
                  progress={0}
                  elapsedSec={0}
                  label="Install default"
                  runningLabel="Installing default"
                  blocked={busy || cli?.ipk_found === false}
                  onClick={() => requestConfirm("install-default")}
                />
              </>
            )}
            <p className="font-mono text-[10px] text-gray-500">
              Light loads UI from this Mac. Default is the full offline package.
            </p>
          </div>
        )}

        {step === "proxy" && (
          <div className="space-y-3">
            <p className="font-body text-sm leading-relaxed text-gray-300">
              The TV plays through this Mac. Start the proxy, then use the IP
              below in OxideSolo on the TV.
            </p>
            {!proxy?.script_found && (
              <p className="font-mono text-[11px] text-amber-300">
                Proxy files missing from this install. Rebuild the desktop app.
              </p>
            )}
            {!running ? (
              <ProgressActionButton
                className="w-full"
                mode={action === "proxy-start" ? "running" : "idle"}
                progress={action === "proxy-start" ? progress : 0}
                elapsedSec={action === "proxy-start" ? elapsedSec : 0}
                label="Start proxy"
                runningLabel="Starting proxy"
                blocked={
                  (busy && action !== "proxy-start") ||
                  proxy?.script_found === false
                }
                onClick={onStartProxy}
              />
            ) : (
              <div className="border border-emerald-500/25 bg-emerald-500/10 px-3 py-2 font-mono text-[11px] text-emerald-200">
                Proxy running
                {proxy?.origin ? ` at ${proxy.origin}` : ""}
                {" · stays on after quit"}
              </div>
            )}
            {macIpCard}
            <button
              type="button"
              className="solo-settings-text-link"
              onClick={() => openDesktopSettings("proxy")}
            >
              Advanced proxy settings →
            </button>
          </div>
        )}

        {step === "done" && (
          <div className="space-y-3">
            <p className="font-body text-sm leading-relaxed text-gray-300">
              Open <strong className="text-gray-100">OxideSolo</strong> on the
              TV and play. Leave this Mac on the same Wi-Fi.
            </p>
            {macIpCard}
            <div className="flex flex-col gap-2 sm:flex-row">
              <button
                type="button"
                className="cyber-btn-secondary flex-1"
                onClick={() => {
                  setPath("full");
                  go("welcome");
                }}
              >
                Restart guide
              </button>
              <button
                type="button"
                className="cyber-btn flex-1"
                onClick={() => {
                  if (embedded) go("welcome");
                  else close();
                }}
              >
                Done
              </button>
            </div>
          </div>
        )}

        {info && !error && (
          <p className="mt-3 font-mono text-[11px] text-emerald-300">{info}</p>
        )}
        {error && (
          <p className="mt-3 font-mono text-[11px] text-red-400">{error}</p>
        )}
      </div>

      {step !== "welcome" && (
        <div className="solo-lg-setup-footer">
          <button
            type="button"
            className="cyber-btn-secondary flex-1"
            disabled={busy}
            onClick={prevStep}
          >
            Back
          </button>
          {step === "connect" ? (
            <ProgressActionButton
              className="solo-lg-connect-btn flex-[1.35]"
              mode={action === "pair" ? "running" : "idle"}
              progress={action === "pair" ? progress : 0}
              elapsedSec={action === "pair" ? elapsedSec : 0}
              label="Connect →"
              runningLabel="Connecting"
              blocked={(busy && action !== "pair") || !canAdvanceCredentials}
              onClick={onPair}
            />
          ) : step !== "done" && step !== "install" ? (
            <button
              type="button"
              className="cyber-btn flex-1"
              disabled={nextDisabled}
              onClick={nextStep}
            >
              {step === "proxy" ? "Finish →" : "Next →"}
            </button>
          ) : null}
        </div>
      )}
    </div>
  );

  if (embedded) {
    return (
      <div className="solo-lg-setup-embedded" aria-label="LG TV setup">
        {wizardInner}
      </div>
    );
  }

  const modal =
    open && mounted
      ? createPortal(
          <div
            className="solo-lg-setup-overlay"
            role="dialog"
            aria-modal
            aria-label="LG TV setup"
            onClick={(e) => {
              if (e.target === e.currentTarget) close();
            }}
          >
            <div className="solo-lg-setup-panel">
              <CyberWindow
                title={windowTitle}
                variant="dark"
                className="flex min-h-0 flex-1 flex-col"
              >
                {wizardInner}
              </CyberWindow>
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <div className="mt-3 space-y-2">
      <button
        type="button"
        className="cyber-btn-secondary flex w-full items-center justify-center gap-2"
        onClick={() => setOpen(true)}
      >
        LG TV
        <span className="font-mono text-[10px] uppercase tracking-wider text-gray-500">
          setup
        </span>
        {updateAvailable && (
          <span className="border border-accent/50 bg-accent/20 px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-wider text-accent-glow">
            update
          </span>
        )}
      </button>

      {!open && updateBanner}
      {modal}
    </div>
  );
}

import { apiUrl } from "@/lib/backend";
import { apiFetch } from "@/lib/ngrok";

export interface TvBrowserOption {
  id: string;
  label: string;
  path: string | null;
  available: boolean;
}

export interface TvProxyStatus {
  running: boolean;
  port: number;
  lan_ip: string;
  origin: string;
  error: string | null;
  script_found: boolean;
  detached?: boolean;
  /** `default` = Playwright Chromium (recommended). */
  browser_id?: string;
  browser_label?: string;
  browser_path?: string | null;
  playwright_ready?: boolean;
  /** Selected browser can actually launch for TV resolve. */
  browser_ready?: boolean;
  browser_hint?: string | null;
  browser_options?: TvBrowserOption[];
  /** SOCKS/HTTP proxy for Chromium + media egress (null/empty = direct). */
  egress_proxy?: string | null;
  /** Extra Chromium privacy (WebRTC IP leak hardening). */
  privacy_egress?: boolean;
  brew_available?: boolean;
  node_available?: boolean;
}

export interface TvBrowserActionResult {
  ok: boolean;
  message: string;
  detail?: string | null;
  status: TvProxyStatus;
}

export interface TvPairingStatus {
  paired: boolean;
  installed: boolean;
  installed_version: string | null;
  package_version: string | null;
  update_available: boolean;
  needs_key_server: boolean;
  ipk_found: boolean;
  error: string | null;
}

export async function fetchTvProxyStatus(): Promise<TvProxyStatus> {
  const res = await apiFetch(apiUrl("/tv-proxy/status"));
  if (!res.ok) throw new Error("Could not read TV proxy status");
  return (await res.json().catch(() => ({}))) as TvProxyStatus;
}

export async function startTvProxy(): Promise<TvProxyStatus> {
  const res = await apiFetch(apiUrl("/tv-proxy/start"), { method: "POST" });
  const data = (await res.json().catch(() => ({}))) as TvProxyStatus;
  if (!res.ok) throw new Error(data.error || "Could not start TV proxy");
  // Publish desktop profiles + theme + Sub/Dub prefs as soon as the proxy is up.
  try {
    const { pushProfilesToProxy } = await import("@/lib/profiles");
    void pushProfilesToProxy();
  } catch {
    /* ignore */
  }
  try {
    const { pushThemeToProxy, readStoredUserCss } = await import("@/lib/theme");
    const { readActiveThemeId } = await import("@/lib/themeMarketplace");
    void pushThemeToProxy({
      css: readStoredUserCss("desktop"),
      themeId: readActiveThemeId("desktop"),
    });
  } catch {
    /* ignore */
  }
  try {
    const { pushPlaybackPrefsToProxy } = await import("@/lib/playbackPrefs");
    void pushPlaybackPrefsToProxy();
  } catch {
    /* ignore */
  }
  return data;
}

export async function stopTvProxy(): Promise<TvProxyStatus> {
  const res = await apiFetch(apiUrl("/tv-proxy/stop"), { method: "POST" });
  if (!res.ok) throw new Error("Could not stop TV proxy");
  return (await res.json().catch(() => ({}))) as TvProxyStatus;
}

export async function setTvProxyBrowser(
  browser: string
): Promise<TvBrowserActionResult> {
  const res = await apiFetch(apiUrl("/tv-proxy/browser"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ browser }),
  });
  const data = (await res.json().catch(() => ({}))) as TvBrowserActionResult;
  if (!res.ok || data.ok === false) {
    throw new Error(data.message || "Could not set TV proxy browser");
  }
  return data;
}

export async function setTvProxyEgress(opts: {
  egress_proxy?: string;
  privacy_egress?: boolean;
}): Promise<TvBrowserActionResult> {
  const res = await apiFetch(apiUrl("/tv-proxy/egress"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(opts),
  });
  const data = (await res.json().catch(() => ({}))) as TvBrowserActionResult;
  if (!res.ok || data.ok === false) {
    throw new Error(data.message || "Could not save privacy egress");
  }
  return data;
}

export interface TvBrowserInstallJobStatus {
  phase: "idle" | "running" | "success" | "failed" | string;
  running: boolean;
  message: string;
  detail?: string | null;
  elapsed_sec: number;
  progress: number;
  status: TvProxyStatus;
}

/** Start Playwright Chromium install in the background (does not block). */
export async function installTvProxyBrowser(): Promise<TvBrowserActionResult> {
  const res = await apiFetch(apiUrl("/tv-proxy/browser/install"), {
    method: "POST",
  });
  const data = (await res.json().catch(() => ({}))) as TvBrowserActionResult;
  if (!res.ok || data.ok === false) {
    throw new Error(data.message || "Could not install Playwright Chromium");
  }
  return data;
}

/** Poll background Playwright Chromium install progress. */
export async function fetchTvProxyBrowserInstallStatus(): Promise<TvBrowserInstallJobStatus> {
  const res = await apiFetch(apiUrl("/tv-proxy/browser/install/status"));
  if (!res.ok) throw new Error("Could not read Chromium install status");
  return (await res.json().catch(() => ({
    phase: "failed",
    running: false,
    message: "Could not read Chromium install status",
    elapsed_sec: 0,
    progress: 0,
    status: {} as TvProxyStatus,
  }))) as TvBrowserInstallJobStatus;
}

export async function fetchTvPairingStatus(): Promise<TvPairingStatus> {
  const res = await apiFetch(apiUrl("/tv-setup/app-version"));
  if (!res.ok) throw new Error("Could not read TV pairing status");
  const data = (await res.json().catch(() => ({}))) as {
    paired?: boolean;
    installed?: boolean;
    installed_version?: string | null;
    package_version?: string | null;
    update_available?: boolean;
    needs_key_server?: boolean;
    ipk_found?: boolean;
    error?: string | null;
  };
  return {
    paired: Boolean(data.paired),
    installed: Boolean(data.installed),
    installed_version: data.installed_version ?? null,
    package_version: data.package_version ?? null,
    update_available: Boolean(data.update_available),
    needs_key_server: Boolean(data.needs_key_server),
    ipk_found: data.ipk_found !== false,
    error: data.error ?? null,
  };
}

export interface TvDevCredentials {
  ok: boolean;
  device: string;
  ip: string | null;
  passphrase: string | null;
  message: string;
}

/** Stored Developer Mode IP + passphrase from this Mac (novacom devices). */
export async function fetchTvDevCredentials(
  device?: string | null
): Promise<TvDevCredentials> {
  const qs =
    device && device.trim()
      ? `?device=${encodeURIComponent(device.trim())}`
      : "";
  const res = await apiFetch(apiUrl(`/tv-setup/dev-credentials${qs}`));
  const data = (await res.json().catch(() => ({}))) as Partial<TvDevCredentials>;
  return {
    ok: Boolean(data.ok),
    device: data.device || "lg-tv",
    ip: data.ip ?? null,
    passphrase: data.passphrase ?? null,
    message: data.message || "Could not read stored credentials",
  };
}

/** Install / update OxideSolo IPK on the paired TV (Key Server must be ON). */
export async function installTvApp(
  variant: "light" | "default" = "light"
): Promise<{ ok: boolean; message: string }> {
  const res = await apiFetch(apiUrl("/tv-setup/install-app"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    // Axum Json extractor requires a JSON body + Content-Type.
    body: JSON.stringify({ variant }),
  });
  const raw = await res.text().catch(() => "");
  let data: { ok?: boolean; message?: string } = {};
  if (raw) {
    try {
      data = JSON.parse(raw) as { ok?: boolean; message?: string };
    } catch {
      data = { message: raw.slice(0, 280) };
    }
  }
  if (!res.ok || data.ok === false) {
    throw new Error(
      data.message ||
        "Could not install on TV. Turn on Developer Mode → Key Server, then retry."
    );
  }
  return { ok: true, message: data.message || "OxideSolo installed on TV" };
}

export type TvReadyIssue =
  | "not_paired"
  | "proxy_down"
  | "tv_off"
  | "update_needed";

export interface TvReachabilityStatus {
  paired: boolean;
  reachable: boolean;
  ip: string | null;
  port: number;
  message: string;
}

export interface TvReadyResult {
  ok: boolean;
  issue?: TvReadyIssue;
  message?: string;
  proxy?: TvProxyStatus | null;
  pairing?: TvPairingStatus | null;
  reachability?: TvReachabilityStatus | null;
}

export async function fetchTvReachability(
  device?: string | null
): Promise<TvReachabilityStatus> {
  const qs =
    device && device.trim()
      ? `?device=${encodeURIComponent(device.trim())}`
      : "";
  const res = await apiFetch(apiUrl(`/tv-setup/reachability${qs}`));
  if (!res.ok) throw new Error("Could not check whether the TV is on");
  return (await res.json().catch(() => ({
    paired: false,
    reachable: false,
    ip: null,
    port: 0,
    message: "Could not check whether the TV is on",
  }))) as TvReachabilityStatus;
}

/**
 * Full readiness check for Settings / health UI (pairing + version + proxy + TV).
 * Not used on the Send to TV hot path — that only checks proxy (see playOnTv).
 */
export async function checkTvReady(
  device?: string | null
): Promise<TvReadyResult> {
  let pairing: TvPairingStatus | null = null;
  let proxy: TvProxyStatus | null = null;
  let reachability: TvReachabilityStatus | null = null;

  try {
    pairing = await fetchTvPairingStatus();
  } catch {
    return {
      ok: false,
      issue: "not_paired",
      message:
        "No TV is set up yet. Open TV setup to pair a TV and install OxideSolo.",
      pairing: null,
      proxy: null,
    };
  }

  if (!pairing.paired) {
    return {
      ok: false,
      issue: "not_paired",
      message:
        "No TV is set up yet. Open TV setup to pair a TV and install OxideSolo.",
      pairing,
      proxy: null,
    };
  }

  // Wrong / missing TV build — prompt install; Key Server must be ON to push the IPK.
  if (pairing.update_available) {
    const pkg = pairing.package_version || "latest";
    const inst = pairing.installed_version;
    const versionLine = inst
      ? `TV has OxideSolo ${inst}; Mac package is ${pkg}.`
      : `OxideSolo ${pkg} is not installed on the TV yet.`;
    return {
      ok: false,
      issue: "update_needed",
      message: `${versionLine} Turn on Developer Mode → Key Server on the TV, then install.`,
      pairing,
      proxy: null,
    };
  }

  // Proxy + reachability in parallel once pairing is confirmed.
  const [proxyResult, reachResult] = await Promise.allSettled([
    fetchTvProxyStatus(),
    fetchTvReachability(device),
  ]);

  if (proxyResult.status === "rejected") {
    return {
      ok: false,
      issue: "proxy_down",
      message:
        "TV proxy is offline. Open Oxidesync on this computer and start the TV proxy from Settings → TV setup.",
      pairing,
      proxy: null,
    };
  }
  proxy = proxyResult.value;

  if (!proxy.running) {
    return {
      ok: false,
      issue: "proxy_down",
      message:
        "TV proxy is offline. Start it here, or open Oxidesync on this computer and start the proxy from Settings → TV setup.",
      pairing,
      proxy,
    };
  }

  if (reachResult.status === "rejected") {
    return {
      ok: false,
      issue: "tv_off",
      message:
        "Could not check whether the TV is on. Turn it on and try again.",
      pairing,
      proxy,
      reachability: null,
    };
  }
  reachability = reachResult.value;

  if (!reachability.reachable) {
    return {
      ok: false,
      issue: "tv_off",
      message:
        reachability.message ||
        "TV looks offline. Turn it on, keep Developer Mode active, then try again.",
      pairing,
      proxy,
      reachability,
    };
  }

  return { ok: true, pairing, proxy, reachability };
}

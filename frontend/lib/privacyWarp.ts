import { apiUrl } from "@/lib/backend";
import { apiFetch } from "@/lib/ngrok";

export interface WarpStatus {
  installed: boolean;
  cli_found: boolean;
  connected: boolean;
  status_text: string;
  app_path: string | null;
  cli_path: string | null;
  brew_available: boolean;
  hint: string | null;
  download_url: string;
  needs_password?: boolean;
}

export interface WarpActionResult {
  ok: boolean;
  message: string;
  detail?: string | null;
  status: WarpStatus;
  needs_password?: boolean;
}

export class WarpInstallError extends Error {
  needsPassword: boolean;
  detail: string | null;

  constructor(
    message: string,
    opts?: { needsPassword?: boolean; detail?: string | null }
  ) {
    super(message);
    this.name = "WarpInstallError";
    this.needsPassword = Boolean(opts?.needsPassword);
    this.detail = opts?.detail ?? null;
  }
}

export async function fetchWarpStatus(): Promise<WarpStatus> {
  const res = await apiFetch(apiUrl("/privacy/warp"));
  if (!res.ok) throw new Error("Could not read Cloudflare WARP status");
  return (await res.json()) as WarpStatus;
}

export interface WarpInstallJobStatus {
  phase: string;
  running: boolean;
  message: string;
  detail?: string | null;
  needs_password: boolean;
  elapsed_sec: number;
  progress: number;
  status: WarpStatus;
}

/** Start install job (returns immediately; brew runs in backend background). */
export async function installWarp(password?: string): Promise<WarpActionResult> {
  const res = await apiFetch(apiUrl("/privacy/warp/install"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      password: password?.trim() ? password : undefined,
    }),
  });
  const data = (await res.json()) as WarpActionResult;
  if (!res.ok || !data.ok) {
    throw new WarpInstallError(
      data.message || "Could not install Cloudflare WARP",
      {
        needsPassword: Boolean(data.needs_password ?? data.status?.needs_password),
        detail: data.detail ?? null,
      }
    );
  }
  return data;
}

export async function fetchWarpInstallStatus(): Promise<WarpInstallJobStatus> {
  const res = await apiFetch(apiUrl("/privacy/warp/install/status"));
  if (!res.ok) throw new Error("Could not read WARP install status");
  return (await res.json()) as WarpInstallJobStatus;
}

export async function connectWarp(): Promise<WarpActionResult> {
  const res = await apiFetch(apiUrl("/privacy/warp/connect"), {
    method: "POST",
  });
  const data = (await res.json()) as WarpActionResult;
  if (!res.ok || !data.ok) {
    throw new Error(data.message || "Could not connect Cloudflare WARP");
  }
  return data;
}

export async function disconnectWarp(): Promise<WarpActionResult> {
  const res = await apiFetch(apiUrl("/privacy/warp/disconnect"), {
    method: "POST",
  });
  const data = (await res.json()) as WarpActionResult;
  if (!res.ok || !data.ok) {
    throw new Error(data.message || "Could not disconnect Cloudflare WARP");
  }
  return data;
}

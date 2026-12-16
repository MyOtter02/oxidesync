import { apiUrl } from "@/lib/backend";
import { apiFetch } from "@/lib/ngrok";

export interface BrewSetupStatus {
  brew_available: boolean;
  brew_path?: string | null;
  node_available: boolean;
  node_path?: string | null;
  npm_available?: boolean;
  hint?: string | null;
}

export interface BrewInstallJobStatus {
  phase: "idle" | "running" | "success" | "failed";
  message: string;
  detail?: string | null;
  needs_password?: boolean;
  status: BrewSetupStatus;
}

export async function fetchBrewSetupStatus(): Promise<BrewSetupStatus> {
  const res = await apiFetch(apiUrl("/setup/homebrew"));
  if (!res.ok) throw new Error("Could not read Homebrew status");
  return (await res.json()) as BrewSetupStatus;
}

export async function startBrewSetupInstall(opts?: {
  password?: string;
  installNode?: boolean;
}): Promise<{ ok: boolean; message: string; needs_password?: boolean }> {
  const res = await apiFetch(apiUrl("/setup/homebrew/install"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      password: opts?.password || "",
      install_node: opts?.installNode !== false,
    }),
  });
  const data = (await res.json()) as {
    ok?: boolean;
    message?: string;
    needs_password?: boolean;
  };
  if (!res.ok || !data.ok) {
    const err = new Error(data.message || "Homebrew install failed") as Error & {
      needsPassword?: boolean;
    };
    err.needsPassword = Boolean(data.needs_password);
    throw err;
  }
  return {
    ok: true,
    message: data.message || "Homebrew install started",
    needs_password: data.needs_password,
  };
}

export async function fetchBrewInstallJob(): Promise<BrewInstallJobStatus> {
  const res = await apiFetch(apiUrl("/setup/homebrew/install/status"));
  if (!res.ok) throw new Error("Could not read Homebrew install status");
  return (await res.json()) as BrewInstallJobStatus;
}

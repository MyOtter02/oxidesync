import { resolveTvProxyOrigin } from "@/lib/tvProxyOrigin";

export type TvRemoteAction =
  | "play"
  | "pause"
  | "toggle"
  | "skip"
  | "seek"
  | "reserver"
  | "next";

const CONTROL_FLAG = "oxidesync_solo_tv_control";

export function setTvControlEnabled(on: boolean) {
  if (typeof window === "undefined") return;
  try {
    if (on) localStorage.setItem(CONTROL_FLAG, "1");
    else localStorage.removeItem(CONTROL_FLAG);
  } catch {
    /* ignore */
  }
}

export function isTvControlEnabled(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return localStorage.getItem(CONTROL_FLAG) === "1";
  } catch {
    return false;
  }
}

export async function sendTvRemote(input: {
  action: TvRemoteAction;
  delta?: number;
  time?: number;
  server?: string | null;
  season?: number;
  episode?: number;
}): Promise<boolean> {
  const origin = await resolveTvProxyOrigin();
  if (!origin) return false;
  try {
    const res = await fetch(`${origin}/tv/remote`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
      cache: "no-store",
    });
    return res.ok;
  } catch {
    return false;
  }
}

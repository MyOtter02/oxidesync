/**
 * Mirror desktop host plugin enablement to the TV via Mac TV proxy.
 * TV has no Extensions UI / plugin folder — it inherits the host snapshot.
 */
import { isDesktopApp } from "@/lib/desktop";
import { getActiveProfileId } from "@/lib/profiles";
import { resolveTvProxyOrigin, tvProxyOriginSync } from "@/lib/tvProxyOrigin";
import { isWebOsBuild } from "@/lib/webos";

import type { InstalledPluginState, PluginHostSnapshot } from "./types";

function profileQuery(): string {
  const id = getActiveProfileId();
  return id ? `?profileId=${encodeURIComponent(id)}` : "";
}

export type HostPluginSnapshot = PluginHostSnapshot & {
  updatedAt?: number;
};

async function proxyOrigin(): Promise<string | null> {
  return (
    tvProxyOriginSync() || (await resolveTvProxyOrigin().catch(() => null))
  );
}

/** Desktop (and other non-TV clients) own enablement; push when proxy is up. */
export function shouldPushPluginsToHost(): boolean {
  if (typeof window === "undefined") return false;
  if (isWebOsBuild()) return false;
  return isDesktopApp() || process.env.NEXT_PUBLIC_DESKTOP === "1";
}

/** TV / webOS UI pulls; never manages Extensions locally. */
export function shouldPullPluginsFromHost(): boolean {
  if (typeof window === "undefined") return false;
  return isWebOsBuild();
}

export async function pushPluginsToProxy(
  snapshot: PluginHostSnapshot
): Promise<boolean> {
  if (!shouldPushPluginsToHost()) return false;
  const origin = await proxyOrigin();
  if (!origin) return false;
  try {
    const res = await fetch(`${origin}/tv/plugins${profileQuery()}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        installed: snapshot.installed,
        activeStreamPluginId: snapshot.activeStreamPluginId,
        profileId: getActiveProfileId(),
      }),
      cache: "no-store",
      keepalive: true,
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function fetchPluginsFromProxy(): Promise<HostPluginSnapshot | null> {
  const origin = await proxyOrigin();
  if (!origin) return null;
  try {
    const res = await fetch(`${origin}/tv/plugins${profileQuery()}`, {
      cache: "no-store",
    });
    if (!res.ok) return null;
    const data = (await res.json()) as HostPluginSnapshot;
    if (!data || !Array.isArray(data.installed)) return null;
    return {
      installed: data.installed.filter(
        (p): p is InstalledPluginState =>
          !!p && typeof p.id === "string"
      ),
      activeStreamPluginId:
        typeof data.activeStreamPluginId === "string"
          ? data.activeStreamPluginId
          : null,
      updatedAt: Number(data.updatedAt) || 0,
    };
  } catch {
    return null;
  }
}

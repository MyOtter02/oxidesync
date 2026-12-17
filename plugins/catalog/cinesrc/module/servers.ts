import {
  cyclePreferredStreamServer,
  formatStreamServerLabel,
  getPreferredStreamServer,
  setPreferredStreamServer,
  subscribeStreamServer,
} from "@/lib/plugins/servers";

const PLUGIN_ID = "cinesrc";

/** Host `lastserver` values for this provider (null = auto). */
export const STREAM_SERVERS: Array<string | null> = [
  null,
  "nebula",
  "lisbon",
  "wave",
  "orbit",
  "storm",
  "aurora",
  "light",
];

export function getPreferredServer(): string | null {
  let raw = getPreferredStreamServer(PLUGIN_ID);
  // One-time migrate from the old single-provider storage key.
  if (!raw && typeof window !== "undefined") {
    try {
      const legacy = localStorage.getItem("oxidesync_cinesrc_server");
      if (legacy && legacy !== "auto" && legacy !== "null") {
        setPreferredStreamServer(PLUGIN_ID, legacy, STREAM_SERVERS);
        raw = getPreferredStreamServer(PLUGIN_ID);
      }
    } catch {
      /* ignore */
    }
  }
  if (!raw) return null;
  return STREAM_SERVERS.includes(raw) ? raw : null;
}

export function setPreferredServer(server: string | null): void {
  setPreferredStreamServer(PLUGIN_ID, server, STREAM_SERVERS);
}

export function listPreferredServers(): Array<string | null> {
  return [...STREAM_SERVERS];
}

export function cyclePreferredServer(): string | null {
  return cyclePreferredStreamServer(PLUGIN_ID, STREAM_SERVERS);
}

export function subscribeServer(cb: () => void): () => void {
  return subscribeStreamServer(PLUGIN_ID, cb);
}

export function serverLabel(server: string | null): string {
  return formatStreamServerLabel(server);
}

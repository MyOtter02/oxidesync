import { apiUrl } from "@/lib/backend";
import { apiFetch } from "@/lib/ngrok";

export type HomeTv = {
  id: string;
  label: string;
  ip: string | null;
  online: boolean;
  brand: string;
  description?: string | null;
};

/** Device-wide (not per profile): which TV is “My TV” in setup. */
const PREFERRED_KEY = "oxidesync_my_tv";
/** Device-wide custom labels for paired TVs. */
const LABELS_KEY = "oxidesync_tv_labels_v1";

type LabelMap = Record<string, string>;

function readLabels(): LabelMap {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(LABELS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as LabelMap;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function writeLabels(map: LabelMap) {
  if (typeof window === "undefined") return;
  localStorage.setItem(LABELS_KEY, JSON.stringify(map));
}

export function getPreferredTvId(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const id = localStorage.getItem(PREFERRED_KEY);
    return id && id.trim() ? id.trim() : null;
  } catch {
    return null;
  }
}

export function setPreferredTvId(id: string | null) {
  if (typeof window === "undefined") return;
  if (!id) {
    localStorage.removeItem(PREFERRED_KEY);
    return;
  }
  localStorage.setItem(PREFERRED_KEY, id);
}

export function setHomeTvLabel(id: string, label: string) {
  const next = { ...readLabels() };
  const trimmed = label.trim();
  if (!trimmed) delete next[id];
  else next[id] = trimmed.slice(0, 40);
  writeLabels(next);
}

function clearHomeTvLocalState(id: string) {
  const next = { ...readLabels() };
  delete next[id];
  writeLabels(next);
  if (getPreferredTvId() === id) {
    setPreferredTvId(null);
  }
}

/** Send this computer’s LAN proxy IP to OxideSolo on the TV (explicit action). */
export async function sendMacIpToTv(opts?: {
  ip?: string;
  device?: string;
}): Promise<{ ok: boolean; message: string; detail?: string | null }> {
  const res = await apiFetch(apiUrl("/tv-setup/send-mac-ip"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      ip: opts?.ip || undefined,
      device: opts?.device || undefined,
    }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    message?: string;
    detail?: string | null;
  };
  if (!res.ok || data.ok === false) {
    throw new Error(data.message || "Could not send LAN IP to TV");
  }
  return {
    ok: true,
    message: data.message || "LAN IP sent to TV",
    detail: data.detail ?? null,
  };
}

/** Unpair a TV from this computer (ares device + local label / My TV preference). */
export async function deleteHomeTv(id: string): Promise<void> {
  const res = await apiFetch(apiUrl("/tv-setup/devices/remove"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ device: id }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    message?: string;
  };
  if (!res.ok || data.ok === false) {
    throw new Error(data.message || "Could not remove TV");
  }
  clearHomeTvLocalState(id);
}

function applyLocalLabels(devices: HomeTv[]): HomeTv[] {
  const labels = readLabels();
  return devices.map((tv) => {
    const local = labels[tv.id];
    return local ? { ...tv, label: local } : tv;
  });
}

export async function fetchHomeTvs(): Promise<{
  devices: HomeTv[];
  message: string;
}> {
  const res = await apiFetch(apiUrl("/tv-setup/devices"));
  if (!res.ok) throw new Error("Could not list home TVs");
  const data = (await res.json().catch(() => ({}))) as {
    devices?: HomeTv[];
    message?: string;
  };
  const devices = applyLocalLabels(
    Array.isArray(data.devices) ? data.devices : []
  );
  return {
    devices,
    message: data.message || "",
  };
}

/** Split inventory into My TV (preferred) and the rest. */
export function partitionHomeTvs(devices: HomeTv[]): {
  myTv: HomeTv | null;
  otherTvs: HomeTv[];
} {
  if (devices.length === 0) return { myTv: null, otherTvs: [] };
  const preferred = getPreferredTvId();
  const myTv =
    (preferred && devices.find((d) => d.id === preferred)) ||
    devices.find((d) => d.id === "lg-tv") ||
    devices[0];
  const otherTvs = devices.filter((d) => d.id !== myTv.id);
  return { myTv, otherTvs };
}

export type PlayTvTarget =
  | { kind: "device"; device: HomeTv }
  | { kind: "pick"; devices: HomeTv[] }
  | { kind: "none"; message: string };

/**
 * Pick which TV should receive Play on TV.
 * Device-wide (shared by every profile): one paired TV sends immediately;
 * two or more always open the picker so the user chooses.
 */
export async function resolvePlayTvTarget(
  forcedDeviceId?: string | null
): Promise<PlayTvTarget> {
  let devices: HomeTv[] = [];
  try {
    const listed = await fetchHomeTvs();
    devices = listed.devices;
  } catch {
    return {
      kind: "none",
      message: "Could not reach TV setup. Is the desktop backend running?",
    };
  }

  if (devices.length === 0) {
    return {
      kind: "none",
      message: "No TVs paired yet. Open TV setup to add one.",
    };
  }

  if (forcedDeviceId) {
    const hit = devices.find((d) => d.id === forcedDeviceId);
    if (!hit) {
      return { kind: "none", message: "That TV is no longer paired." };
    }
    if (!hit.online) {
      return {
        kind: "none",
        message: `${hit.label} looks offline. Turn it on and try again.`,
      };
    }
    return { kind: "device", device: hit };
  }

  // One TV on the list → send straight there (must be online).
  if (devices.length === 1) {
    const only = devices[0];
    if (!only.online) {
      return {
        kind: "none",
        message: `${only.label} looks offline. Turn it on and try again.`,
      };
    }
    return { kind: "device", device: only };
  }

  // Several TVs → always ask (online first, then offline so the list is complete).
  const preferred = getPreferredTvId();
  const ranked = [...devices].sort((a, b) => {
    if (a.online !== b.online) return a.online ? -1 : 1;
    if (preferred) {
      if (a.id === preferred) return -1;
      if (b.id === preferred) return 1;
    }
    return a.label.localeCompare(b.label);
  });
  return { kind: "pick", devices: ranked };
}

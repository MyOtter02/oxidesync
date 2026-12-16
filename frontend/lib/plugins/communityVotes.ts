/**
 * Community upvote / downvote + install counts for plugin directory entries.
 * Stats are local to this profile/device — not an Oxidesync endorsement.
 */

import { profileStorageKey } from "@/lib/profiles";

export type CommunityVote = "up" | "down" | null;

type VoteMap = Record<string, "up" | "down">;
type InstallMap = Record<string, number>;

const EVENT = "oxidesync-plugin-community-votes";
const INSTALL_EVENT = "oxidesync-plugin-community-installs";

function storageKey(): string {
  return profileStorageKey("plugin_community_votes_v1");
}

function installStorageKey(): string {
  return profileStorageKey("plugin_community_installs_v1");
}

function readMap(): VoteMap {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(storageKey());
    if (!raw) return {};
    const parsed = JSON.parse(raw) as VoteMap;
    if (!parsed || typeof parsed !== "object") return {};
    const out: VoteMap = {};
    for (const [id, v] of Object.entries(parsed)) {
      if (v === "up" || v === "down") out[id] = v;
    }
    return out;
  } catch {
    return {};
  }
}

function writeMap(map: VoteMap): void {
  try {
    localStorage.setItem(storageKey(), JSON.stringify(map));
  } catch {
    /* ignore quota */
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(EVENT, { detail: map }));
  }
}

export function getCommunityVote(pluginId: string): CommunityVote {
  const v = readMap()[pluginId];
  return v === "up" || v === "down" ? v : null;
}

export function getCommunityVoteCounts(pluginId: string): {
  up: number;
  down: number;
  score: number;
  mine: CommunityVote;
} {
  const mine = getCommunityVote(pluginId);
  const up = mine === "up" ? 1 : 0;
  const down = mine === "down" ? 1 : 0;
  return { up, down, score: up - down, mine };
}

/**
 * Toggle vote: same button again clears; opposite switches.
 */
export function setCommunityVote(
  pluginId: string,
  vote: "up" | "down"
): CommunityVote {
  const id = pluginId.trim();
  if (!id) return null;
  const map = readMap();
  const prev = map[id];
  if (prev === vote) {
    delete map[id];
    writeMap(map);
    return null;
  }
  map[id] = vote;
  writeMap(map);
  return vote;
}

export function clearCommunityVote(pluginId: string): void {
  const map = readMap();
  if (!(pluginId in map)) return;
  delete map[pluginId];
  writeMap(map);
}

function readInstallMap(): InstallMap {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(installStorageKey());
    if (!raw) return {};
    const parsed = JSON.parse(raw) as InstallMap;
    if (!parsed || typeof parsed !== "object") return {};
    const out: InstallMap = {};
    for (const [id, n] of Object.entries(parsed)) {
      const count = Number(n);
      if (Number.isFinite(count) && count > 0) out[id] = Math.floor(count);
    }
    return out;
  } catch {
    return {};
  }
}

function writeInstallMap(map: InstallMap): void {
  try {
    localStorage.setItem(installStorageKey(), JSON.stringify(map));
  } catch {
    /* ignore quota */
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(INSTALL_EVENT, { detail: map }));
  }
}

/** Lifetime install count on this profile/device (not a global marketplace total). */
export function getCommunityInstallCount(pluginId: string): number {
  return readInstallMap()[pluginId.trim()] || 0;
}

/**
 * Record a successful first-time (or re-after-remove) install.
 * Pass `isNewInstall: true` when the plugin was not already in the installed list.
 */
export function recordCommunityInstall(
  pluginId: string,
  opts?: { isNewInstall?: boolean }
): number {
  const id = pluginId.trim();
  if (!id) return 0;
  if (opts?.isNewInstall === false) return getCommunityInstallCount(id);
  const map = readInstallMap();
  map[id] = (map[id] || 0) + 1;
  writeInstallMap(map);
  return map[id];
}

export function compareCommunityScore(aId: string, bId: string): number {
  const a = getCommunityVoteCounts(aId).score;
  const b = getCommunityVoteCounts(bId).score;
  if (b !== a) return b - a;
  const aInstalls = getCommunityInstallCount(aId);
  const bInstalls = getCommunityInstallCount(bId);
  if (bInstalls !== aInstalls) return bInstalls - aInstalls;
  return aId.localeCompare(bId);
}

export function subscribeCommunityVotes(listener: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const onCustom = () => listener();
  const onStorage = (e: StorageEvent) => {
    if (e.key === storageKey() || e.key === installStorageKey()) listener();
  };
  window.addEventListener(EVENT, onCustom);
  window.addEventListener(INSTALL_EVENT, onCustom);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(EVENT, onCustom);
    window.removeEventListener(INSTALL_EVENT, onCustom);
    window.removeEventListener("storage", onStorage);
  };
}

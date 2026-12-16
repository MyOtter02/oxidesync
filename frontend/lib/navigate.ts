import { soloWatchPath } from "@/lib/catalog";
import {
  clearPartyPickSession,
  getPartyPickSession,
  setPartyPickSession,
  type PartyPickSession,
} from "@/lib/partyRoomSession";
import {
  isWebOsPackaged,
  resolveWebOsUrl,
  withTvParam,
} from "@/lib/webos";

function assignAppUrl(path: string) {
  const target = isWebOsPackaged() ? resolveWebOsUrl(path) : withTvParam(path);
  window.location.assign(target);
}

function replaceAppUrl(path: string) {
  const target = isWebOsPackaged() ? resolveWebOsUrl(path) : withTvParam(path);
  window.location.replace(target);
}

function rememberPendingUsername(roomId: string, username?: string) {
  const name = username?.trim();
  if (!name || typeof sessionStorage === "undefined") return;
  try {
    sessionStorage.setItem(`pending_username_${roomId}`, name);
  } catch {
    /* ignore */
  }
}

/** Full-page navigation to a watch room (required for static export / Tauri). */
export function navigateToWatch(roomId: string, code: string) {
  assignAppUrl(`/watch/${roomId}?code=${encodeURIComponent(code)}`);
}

/** Full-page navigation into solo catalog playback. */
export function navigateToSoloWatch(
  media: "movie" | "tv",
  id: number,
  season = 1,
  episode = 1,
  resumeSeconds?: number,
  options?: { contentKind?: "anime" | "general" }
) {
  assignAppUrl(
    soloWatchPath(media, id, season, episode, resumeSeconds, options)
  );
}

/** Return to the home screen (static export / Tauri-safe). */
export function navigateToHome() {
  // Desktop + OxideSolo / webOS all land on the catalog.
  replaceAppUrl("/solo/");
}

/** Open the catalog while staying linked to an active party room. */
export function navigateToCatalogForParty(session: PartyPickSession) {
  setPartyPickSession(session);
  // So "Back to room" can auto-join without the name screen.
  rememberPendingUsername(session.roomId, session.username);
  navigateToHome();
}

/** Return from catalog pick-mode into the active party room. */
export function navigateBackToPartyRoom(session?: PartyPickSession | null) {
  const active = session ?? getPartyPickSession();
  if (!active?.roomId || !active?.code) {
    navigateToHome();
    return;
  }
  rememberPendingUsername(active.roomId, active.username);
  clearPartyPickSession();
  navigateToWatch(active.roomId, active.code);
}

/** Drop per-room session keys after leaving or closing a room. */
export function clearRoomSession(roomId: string) {
  if (typeof sessionStorage === "undefined") return;
  sessionStorage.removeItem(`host_key_${roomId}`);
  sessionStorage.removeItem(`share_url_${roomId}`);
  sessionStorage.removeItem(`tunnel_error_${roomId}`);
  const pick = getPartyPickSession();
  if (pick?.roomId === roomId) clearPartyPickSession();
}

const HOME_FLASH_KEY = "oxidesync_home_flash";

/** Show a one-time message on the home page after redirect. */
export function redirectHomeWithFlash(message: string) {
  if (typeof sessionStorage !== "undefined") {
    sessionStorage.setItem(HOME_FLASH_KEY, message);
  }
  navigateToHome();
}

export function consumeHomeFlash(): string | null {
  if (typeof sessionStorage === "undefined") return null;
  const message = sessionStorage.getItem(HOME_FLASH_KEY);
  if (message) sessionStorage.removeItem(HOME_FLASH_KEY);
  return message;
}

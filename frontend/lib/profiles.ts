/**
 * Local multi-user profiles (max 5).
 *
 * Per profile: plugins, continue watching, bookmarks, watched, reviews,
 * Letterboxd username / sync, stream-server prefs, avatar / PIN.
 *
 * Shared across all profiles (device-wide): ngrok authtoken, TV proxy /
 * HOSTED_ORIGIN, LG TV pairing / home TV list / cast session, themes / styles.
 */

export const MAX_PROFILES = 5;
export const PROFILES_STORAGE_KEY = "oxidesync_profiles_v1";
export const ACTIVE_PROFILE_KEY = "oxidesync_active_profile";
const UNLOCK_SESSION_PREFIX = "oxidesync_profile_unlock_";
export const PROFILES_CHANGED_EVENT = "oxidesync-profiles-changed";
export const PROFILE_SESSION_EVENT = "oxidesync-profile-session";

export interface UserProfile {
  id: string;
  name: string;
  /** Compressed data-URL avatar (or null for initials). */
  avatarDataUrl: string | null;
  /**
   * Animated Live avatar (GIF from HEIC sequence / short video).
   * Plays when the profile card is hovered.
   */
  avatarLiveDataUrl: string | null;
  /** Wide background shown behind the picker when this profile is hovered. */
  hoverBgDataUrl: string | null;
  /** SHA-256 hex of `salt:pin`, or null when unlocked. */
  pinHash: string | null;
  pinSalt: string | null;
  createdAt: number;
  updatedAt: number;
}

export type AvatarAssets = {
  avatarDataUrl: string;
  avatarLiveDataUrl: string | null;
};

export interface ProfilesState {
  profiles: UserProfile[];
  /** Last selected profile (may still need PIN unlock this session). */
  activeProfileId: string | null;
  migratedAt?: number;
}

type Listener = () => void;
const listeners = new Set<Listener>();

function emit() {
  listeners.forEach((fn) => fn());
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(PROFILES_CHANGED_EVENT));
  }
}

export function subscribeProfiles(listener: Listener): () => void {
  listeners.add(listener);
  if (typeof window === "undefined") return () => listeners.delete(listener);
  const onEvent = () => listener();
  window.addEventListener(PROFILES_CHANGED_EVENT, onEvent);
  window.addEventListener(PROFILE_SESSION_EVENT, onEvent);
  return () => {
    listeners.delete(listener);
    window.removeEventListener(PROFILES_CHANGED_EVENT, onEvent);
    window.removeEventListener(PROFILE_SESSION_EVENT, onEvent);
  };
}

function emptyState(): ProfilesState {
  return { profiles: [], activeProfileId: null };
}

function readState(): ProfilesState {
  if (typeof window === "undefined") return emptyState();
  try {
    const raw = localStorage.getItem(PROFILES_STORAGE_KEY);
    if (!raw) return emptyState();
    const parsed = JSON.parse(raw) as ProfilesState;
    if (!parsed || !Array.isArray(parsed.profiles)) return emptyState();
    return {
      profiles: parsed.profiles
        .filter((p) => p && typeof p.id === "string" && typeof p.name === "string")
        .map((p) => ({
          ...p,
          avatarDataUrl: p.avatarDataUrl ?? null,
          avatarLiveDataUrl: p.avatarLiveDataUrl ?? null,
          hoverBgDataUrl: p.hoverBgDataUrl ?? null,
          pinHash: p.pinHash ?? null,
          pinSalt: p.pinSalt ?? null,
        })),
      activeProfileId:
        typeof parsed.activeProfileId === "string"
          ? parsed.activeProfileId
          : null,
      migratedAt: Number(parsed.migratedAt) || undefined,
    };
  } catch {
    return emptyState();
  }
}

function isTvSurface(): boolean {
  if (typeof window === "undefined") return false;
  try {
    if (window.__OXIDE_TV__) return true;
    if (document.documentElement.classList.contains("webos-tv")) return true;
    if (sessionStorage.getItem("oxide_tv") === "1") return true;
  } catch {
    /* ignore */
  }
  return /(?:^|[?&])tv=1(?:&|$)/.test(window.location.search || "");
}

/** Stale TV seed from before proxy sync — not a real desktop profile. */
function isPlaceholderUser1(profiles: UserProfile[]): boolean {
  if (profiles.length !== 1) return false;
  const p = profiles[0];
  return (
    p.id === "default" &&
    p.name === "User 1" &&
    !p.avatarDataUrl &&
    !p.avatarLiveDataUrl
  );
}

/** On TV, drop the local User 1 seed so Who’s watching waits for Mac profiles. */
function clearTvPlaceholderProfiles() {
  if (!isTvSurface()) return;
  const state = readState();
  if (!isPlaceholderUser1(state.profiles)) return;
  writeState(
    {
      profiles: [],
      activeProfileId: null,
      migratedAt: state.migratedAt || Date.now(),
    },
    { push: false }
  );
}

function writeState(
  state: ProfilesState,
  opts?: { push?: boolean }
) {
  if (typeof window === "undefined") return;
  localStorage.setItem(PROFILES_STORAGE_KEY, JSON.stringify(state));
  if (state.activeProfileId) {
    localStorage.setItem(ACTIVE_PROFILE_KEY, state.activeProfileId);
  } else {
    localStorage.removeItem(ACTIVE_PROFILE_KEY);
  }
  emit();
  // Skip during migrate / pull so TV never stomps the desktop list first.
  if (opts?.push === false) return;
  void pushProfilesToProxy();
}

function newId(): string {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return crypto.randomUUID().replace(/-/g, "").slice(0, 12);
  }
  return `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

function randomSalt(): string {
  const bytes = new Uint8Array(8);
  if (typeof crypto !== "undefined" && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = (Math.random() * 256) | 0;
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest), (b) =>
    b.toString(16).padStart(2, "0")
  ).join("");
}

export async function hashPin(pin: string, salt: string): Promise<string> {
  const normalized = String(pin || "").replace(/\D/g, "");
  return sha256Hex(`${salt}:${normalized}`);
}

export function isValidPin(pin: string): boolean {
  return /^\d{4,6}$/.test(String(pin || "").replace(/\D/g, ""));
}

/** localStorage key scoped to the active (or given) profile. */
export function profileStorageKey(
  suffix: string,
  profileId?: string | null
): string {
  const id =
    (profileId && String(profileId)) ||
    getActiveProfileId() ||
    "default";
  return `oxidesync_p_${id}_${suffix}`;
}

export function listProfiles(): UserProfile[] {
  return readState().profiles.slice().sort((a, b) => a.createdAt - b.createdAt);
}

export function getActiveProfileId(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const fromState = readState().activeProfileId;
    if (fromState) return fromState;
    return localStorage.getItem(ACTIVE_PROFILE_KEY);
  } catch {
    return null;
  }
}

export function getActiveProfile(): UserProfile | null {
  const id = getActiveProfileId();
  if (!id) return null;
  return listProfiles().find((p) => p.id === id) ?? null;
}

export function getProfile(id: string): UserProfile | null {
  return listProfiles().find((p) => p.id === id) ?? null;
}

function unlockSessionKey(profileId: string) {
  return `${UNLOCK_SESSION_PREFIX}${profileId}`;
}

export function isProfileUnlocked(profileId: string): boolean {
  if (typeof window === "undefined") return false;
  const profile = getProfile(profileId);
  if (!profile) return false;
  // Always require an explicit pick this session (Netflix-style),
  // including profiles without a PIN.
  try {
    return sessionStorage.getItem(unlockSessionKey(profileId)) === "1";
  } catch {
    return false;
  }
}

export function markProfileUnlocked(profileId: string) {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.setItem(unlockSessionKey(profileId), "1");
    window.dispatchEvent(new Event(PROFILE_SESSION_EVENT));
  } catch {
    /* ignore */
  }
}

export function lockProfileSession(profileId?: string | null) {
  if (typeof window === "undefined") return;
  try {
    if (profileId) sessionStorage.removeItem(unlockSessionKey(profileId));
    else {
      for (let i = sessionStorage.length - 1; i >= 0; i--) {
        const key = sessionStorage.key(i);
        if (key?.startsWith(UNLOCK_SESSION_PREFIX)) {
          sessionStorage.removeItem(key);
        }
      }
    }
    window.dispatchEvent(new Event(PROFILE_SESSION_EVENT));
  } catch {
    /* ignore */
  }
}

/** True when a profile is selected and PIN (if any) is unlocked this session. */
export function hasUnlockedProfileSession(): boolean {
  const id = getActiveProfileId();
  if (!id) return false;
  return isProfileUnlocked(id);
}

/** Move leftover device-wide Letterboxd keys into the active profile if needed. */
function migrateLetterboxdIfNeeded(profileId: string) {
  if (typeof window === "undefined") return;
  const pairs: Array<[string, string]> = [
    ["oxidesync_letterboxd_username", "letterboxd_username"],
    ["oxidesync_letterboxd_meta", "letterboxd_meta"],
  ];
  for (const [legacy, suffix] of pairs) {
    try {
      const raw = localStorage.getItem(legacy);
      if (raw == null) continue;
      const scoped = profileStorageKey(suffix, profileId);
      if (localStorage.getItem(scoped) == null) {
        localStorage.setItem(scoped, raw);
      }
      localStorage.removeItem(legacy);
    } catch {
      /* ignore */
    }
  }
}

/**
 * Move legacy device-wide keys into the first profile once.
 * Creates a default profile when none exist but legacy data is present,
 * or when the picker needs at least an empty slate ready for "Add user".
 */
export function ensureProfilesMigrated(): ProfilesState {
  const state = readState();
  if (state.migratedAt && state.profiles.length > 0) {
    const id = state.activeProfileId || state.profiles[0]?.id;
    if (id) migrateLetterboxdIfNeeded(id);
    return state;
  }

  const legacyPairs: Array<[string, string]> = [
    ["oxidesync_plugins_v1", "plugins_v1"],
    ["oxidesync_active_stream_plugin", "active_stream_plugin"],
    ["oxidesync_plugin_pending_activate", "plugin_pending_activate"],
    ["oxidesync_solo_continue", "solo_continue"],
    ["oxidesync_solo_bookmarks", "solo_bookmarks"],
    ["oxidesync_solo_watched", "solo_watched"],
    ["oxidesync_solo_reviews", "solo_reviews"],
    ["oxidesync_letterboxd_username", "letterboxd_username"],
    ["oxidesync_letterboxd_meta", "letterboxd_meta"],
  ];

  let profiles = state.profiles.slice();
  let activeProfileId = state.activeProfileId;

  if (profiles.length === 0) {
    // On TV, wait for desktop sync — don't invent a local "User 1" that
    // can overwrite the shared Mac proxy profile list.
    if (isTvSurface()) {
      return {
        profiles: [],
        activeProfileId: null,
        migratedAt: state.migratedAt || Date.now(),
      };
    }
    const now = Date.now();
    // Stable id so migrated webos/data legacy files (profiles/default) match.
    const id = "default";
    profiles = [
      {
        id,
        name: "User 1",
        avatarDataUrl: null,
        avatarLiveDataUrl: null,
        hoverBgDataUrl: null,
        pinHash: null,
        pinSalt: null,
        createdAt: now,
        updatedAt: now,
      },
    ];
    activeProfileId = id;
  }

  const targetId = activeProfileId || profiles[0].id;
  if (typeof window !== "undefined") {
    for (const [legacy, suffix] of legacyPairs) {
      try {
        const raw = localStorage.getItem(legacy);
        if (raw == null) continue;
        const scoped = profileStorageKey(suffix, targetId);
        if (localStorage.getItem(scoped) == null) {
          localStorage.setItem(scoped, raw);
        }
        localStorage.removeItem(legacy);
      } catch {
        /* ignore */
      }
    }
    // Migrate per-plugin server prefs (best-effort known plugins).
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (!key?.startsWith("oxidesync_stream_server_")) continue;
        if (key.includes("_p_")) continue;
        const pluginId = key.slice("oxidesync_stream_server_".length);
        const scoped = profileStorageKey(`stream_server_${pluginId}`, targetId);
        const raw = localStorage.getItem(key);
        if (raw != null && localStorage.getItem(scoped) == null) {
          localStorage.setItem(scoped, raw);
        }
        localStorage.removeItem(key);
      }
    } catch {
      /* ignore */
    }
  }

  const next: ProfilesState = {
    profiles,
    activeProfileId: targetId,
    migratedAt: Date.now(),
  };
  writeState(next, { push: false });
  return next;
}

export interface CreateProfileInput {
  name: string;
  avatarDataUrl?: string | null;
  avatarLiveDataUrl?: string | null;
  hoverBgDataUrl?: string | null;
  pin?: string | null;
}

export async function createProfile(
  input: CreateProfileInput
): Promise<UserProfile> {
  ensureProfilesMigrated();
  const state = readState();
  if (state.profiles.length >= MAX_PROFILES) {
    throw new Error(`Maximum ${MAX_PROFILES} profiles`);
  }
  const name = String(input.name || "").trim().slice(0, 24);
  if (!name) throw new Error("Name is required");

  let pinHash: string | null = null;
  let pinSalt: string | null = null;
  const pin = input.pin ? String(input.pin).replace(/\D/g, "") : "";
  if (pin) {
    if (!isValidPin(pin)) throw new Error("PIN must be 4–6 digits");
    pinSalt = randomSalt();
    pinHash = await hashPin(pin, pinSalt);
  }

  const now = Date.now();
  const profile: UserProfile = {
    id: newId(),
    name,
    avatarDataUrl: input.avatarDataUrl || null,
    avatarLiveDataUrl: input.avatarLiveDataUrl || null,
    hoverBgDataUrl: input.hoverBgDataUrl || null,
    pinHash,
    pinSalt,
    createdAt: now,
    updatedAt: now,
  };
  writeState({
    ...state,
    profiles: [...state.profiles, profile],
    activeProfileId: state.activeProfileId,
    migratedAt: state.migratedAt || now,
  });
  return profile;
}

export interface UpdateProfileInput {
  name?: string;
  avatarDataUrl?: string | null;
  avatarLiveDataUrl?: string | null;
  hoverBgDataUrl?: string | null;
  pin?: string | null;
  clearPin?: boolean;
}

export async function updateProfile(
  id: string,
  input: UpdateProfileInput
): Promise<UserProfile> {
  const state = readState();
  const idx = state.profiles.findIndex((p) => p.id === id);
  if (idx < 0) throw new Error("Profile not found");
  const prev = state.profiles[idx];
  let pinHash = prev.pinHash;
  let pinSalt = prev.pinSalt;

  if (input.clearPin) {
    pinHash = null;
    pinSalt = null;
  } else if (input.pin != null && String(input.pin).length > 0) {
    const pin = String(input.pin).replace(/\D/g, "");
    if (!isValidPin(pin)) throw new Error("PIN must be 4–6 digits");
    pinSalt = randomSalt();
    pinHash = await hashPin(pin, pinSalt);
  }

  const next: UserProfile = {
    ...prev,
    name:
      input.name != null
        ? String(input.name).trim().slice(0, 24) || prev.name
        : prev.name,
    avatarDataUrl:
      input.avatarDataUrl !== undefined
        ? input.avatarDataUrl
        : prev.avatarDataUrl,
    avatarLiveDataUrl:
      input.avatarLiveDataUrl !== undefined
        ? input.avatarLiveDataUrl
        : prev.avatarLiveDataUrl ?? null,
    hoverBgDataUrl:
      input.hoverBgDataUrl !== undefined
        ? input.hoverBgDataUrl
        : prev.hoverBgDataUrl ?? null,
    pinHash,
    pinSalt,
    updatedAt: Date.now(),
  };
  const profiles = state.profiles.slice();
  profiles[idx] = next;
  writeState({ ...state, profiles });
  return next;
}

export function deleteProfile(id: string): void {
  const state = readState();
  if (state.profiles.length <= 1) {
    throw new Error("Keep at least one profile");
  }
  const profiles = state.profiles.filter((p) => p.id !== id);
  let activeProfileId = state.activeProfileId;
  if (activeProfileId === id) activeProfileId = profiles[0]?.id ?? null;
  if (typeof window !== "undefined") {
    const prefix = `oxidesync_p_${id}_`;
    try {
      const doomed: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key?.startsWith(prefix)) doomed.push(key);
      }
      doomed.forEach((k) => localStorage.removeItem(k));
    } catch {
      /* ignore */
    }
    lockProfileSession(id);
  }
  writeState({ ...state, profiles, activeProfileId });
}

/**
 * Select a profile. If it has a PIN, verify first (or already unlocked).
 * Reloads the app so plugin modules boot for the new user.
 */
export async function selectProfile(
  id: string,
  pin?: string,
  opts?: { reload?: boolean }
): Promise<void> {
  ensureProfilesMigrated();
  const profile = getProfile(id);
  if (!profile) throw new Error("Profile not found");

  if (profile.pinHash && profile.pinSalt) {
    if (!isProfileUnlocked(id)) {
      const digits = String(pin || "").replace(/\D/g, "");
      if (!digits) throw new Error("PIN required");
      const hash = await hashPin(digits, profile.pinSalt);
      if (hash !== profile.pinHash) throw new Error("Wrong PIN");
    }
  }

  const state = readState();
  writeState({ ...state, activeProfileId: id });
  markProfileUnlocked(id);

  if (opts?.reload !== false && typeof window !== "undefined") {
    window.location.reload();
  }
}

export function signOutProfile(): void {
  const id = getActiveProfileId();
  lockProfileSession(id);
  const state = readState();
  writeState({ ...state, activeProfileId: null });
  if (typeof window !== "undefined") {
    window.location.reload();
  }
}

const AVATAR_GIF_MAX_BYTES = 1.5 * 1024 * 1024;
const AVATAR_LIVE_MAX_BYTES = 2.5 * 1024 * 1024;
const HEIC_MAX_BYTES = 8 * 1024 * 1024;
/** Still avatar export — large enough for TV Who’s watching tiles without soft upscale. */
const AVATAR_STILL_SIZE = 384;
const AVATAR_JPEG_QUALITY = 0.9;

function isGifFile(file: File): boolean {
  const type = (file.type || "").toLowerCase();
  if (type === "image/gif") return true;
  return /\.gif$/i.test(file.name || "");
}

function isHeicFile(file: File): boolean {
  const type = (file.type || "").toLowerCase();
  if (
    type === "image/heic" ||
    type === "image/heif" ||
    type === "image/heic-sequence" ||
    type === "image/heif-sequence"
  ) {
    return true;
  }
  return /\.hei[cf]$/i.test(file.name || "");
}

function readFileAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result;
      if (typeof result === "string") resolve(result);
      else reject(new Error("Could not read file"));
    };
    reader.onerror = () => reject(new Error("Could not read file"));
    reader.readAsDataURL(file);
  });
}

async function loadHeic2Any() {
  return (await import("heic2any")).default;
}

async function heicToJpegBlob(file: File): Promise<Blob> {
  if (file.size > HEIC_MAX_BYTES) {
    throw new Error("HEIC is too large (max 8 MB)");
  }
  const heic2any = await loadHeic2Any();
  const converted = await heic2any({
    blob: file,
    toType: "image/jpeg",
    quality: 0.88,
  });
  const blob = Array.isArray(converted) ? converted[0] : converted;
  if (!(blob instanceof Blob)) {
    throw new Error("Could not convert HEIC");
  }
  return blob;
}

/** Extract Live/sequence frames as an animated GIF when the HEIC has motion. */
async function heicToLiveGifDataUrl(file: File): Promise<string | null> {
  try {
    const heic2any = await loadHeic2Any();
    // Probe whether this HEIC contains multiple frames (Live / burst).
    const frames = await heic2any({
      blob: file,
      toType: "image/jpeg",
      quality: 0.55,
      multiple: true,
    });
    const list = Array.isArray(frames) ? frames : [frames];
    if (list.length < 2) return null;

    const gif = await heic2any({
      blob: file,
      toType: "image/gif",
      gifInterval: 0.1,
    });
    const gifBlob = Array.isArray(gif) ? gif[0] : gif;
    if (!(gifBlob instanceof Blob)) return null;
    if (gifBlob.size > AVATAR_LIVE_MAX_BYTES) return null;
    return readFileAsDataUrl(gifBlob);
  } catch {
    // Single-frame HEIC or converter limitation — no live layer.
    return null;
  }
}

async function resizeImageBlobToJpeg(
  source: Blob | File,
  size: number,
  quality = AVATAR_JPEG_QUALITY
): Promise<string> {
  const bitmap = await createImageBitmap(source);
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable");
  ctx.imageSmoothingEnabled = true;
  try {
    ctx.imageSmoothingQuality = "high";
  } catch {
    /* older webOS */
  }
  const scale = Math.max(size / bitmap.width, size / bitmap.height);
  const w = bitmap.width * scale;
  const h = bitmap.height * scale;
  ctx.drawImage(bitmap, (size - w) / 2, (size - h) / 2, w, h);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", quality);
}

async function resizeImageBlobToJpegCover(
  source: Blob | File,
  maxW: number,
  maxH: number
): Promise<string> {
  const bitmap = await createImageBitmap(source);
  const scale = Math.min(1, maxW / bitmap.width, maxH / bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable");
  ctx.imageSmoothingEnabled = true;
  try {
    ctx.imageSmoothingQuality = "high";
  } catch {
    /* older webOS */
  }
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.84);
}

/**
 * Avatar image → still (+ optional Live layer for hover).
 * GIFs animate as the Live layer. HEIC sequences become JPEG still + GIF Live.
 */
export async function compressAvatarFile(file: File): Promise<AvatarAssets> {
  if (isGifFile(file)) {
    if (file.size > AVATAR_GIF_MAX_BYTES) {
      throw new Error("GIF is too large (max 1.5 MB)");
    }
    const dataUrl = await readFileAsDataUrl(file);
    return { avatarDataUrl: dataUrl, avatarLiveDataUrl: dataUrl };
  }

  const treatAsHeic =
    isHeicFile(file) ||
    /\.hei[cf]$/i.test(file.name || "") ||
    file.type === "application/octet-stream";

  if (treatAsHeic) {
    try {
      const [jpeg, live] = await Promise.all([
        heicToJpegBlob(file),
        heicToLiveGifDataUrl(file),
      ]);
      return {
        avatarDataUrl: await resizeImageBlobToJpeg(jpeg, AVATAR_STILL_SIZE),
        avatarLiveDataUrl: live,
      };
    } catch (err) {
      if (!isHeicFile(file) && !/\.hei[cf]$/i.test(file.name || "")) {
        // octet-stream that wasn't HEIC — fall through to normal decode
      } else {
        const msg = err instanceof Error ? err.message : "HEIC convert failed";
        throw new Error(
          msg.includes("HEIC") ? msg : `Could not read HEIC: ${msg}`
        );
      }
    }
  }

  try {
    return {
      avatarDataUrl: await resizeImageBlobToJpeg(file, AVATAR_STILL_SIZE),
      avatarLiveDataUrl: null,
    };
  } catch {
    if (treatAsHeic) {
      const jpeg = await heicToJpegBlob(file);
      const live = await heicToLiveGifDataUrl(file);
      return {
        avatarDataUrl: await resizeImageBlobToJpeg(jpeg, AVATAR_STILL_SIZE),
        avatarLiveDataUrl: live,
      };
    }
    throw new Error("Could not read image");
  }
}

/** Wide background for profile hover (keeps localStorage size reasonable). */
export async function compressHoverBgFile(file: File): Promise<string> {
  let source: Blob | File = file;
  if (isHeicFile(file) || /\.hei[cf]$/i.test(file.name || "")) {
    // Prefer animated GIF bg when the HEIC has Live/sequence frames.
    const live = await heicToLiveGifDataUrl(file);
    if (live) return live;
    source = await heicToJpegBlob(file);
  }
  if (isGifFile(file)) {
    if (file.size > AVATAR_LIVE_MAX_BYTES) {
      throw new Error("GIF is too large for background");
    }
    return readFileAsDataUrl(file);
  }
  return resizeImageBlobToJpegCover(source, 1280, 720);
}

export function profileInitials(name: string): string {
  const parts = String(name || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] || ""}${parts[1][0] || ""}`.toUpperCase();
}

async function proxyOrigin(): Promise<string | null> {
  try {
    const { resolveTvProxyOrigin, tvProxyOriginSync } = await import(
      "@/lib/tvProxyOrigin"
    );
    return (
      tvProxyOriginSync() || (await resolveTvProxyOrigin().catch(() => null))
    );
  } catch {
    return null;
  }
}

/** Cap oversized Live/hover payloads so LAN sync stays reliable on webOS. */
function profilesForProxySync(profiles: UserProfile[]): UserProfile[] {
  const LIVE_MAX = 350_000;
  const HOVER_MAX = 900_000;
  return profiles.map((p) => ({
    ...p,
    avatarLiveDataUrl:
      p.avatarLiveDataUrl && p.avatarLiveDataUrl.length <= LIVE_MAX
        ? p.avatarLiveDataUrl
        : null,
    hoverBgDataUrl:
      p.hoverBgDataUrl && p.hoverBgDataUrl.length <= HOVER_MAX
        ? p.hoverBgDataUrl
        : null,
  }));
}

/** Push local profile list to Mac TV proxy (desktop ↔ TV). */
export async function pushProfilesToProxy(): Promise<boolean> {
  const origin = await proxyOrigin();
  if (!origin) return false;
  const state = readState();
  if (!state.profiles.length) return false;
  if (isPlaceholderUser1(state.profiles)) return false;
  try {
    const res = await fetch(`${origin}/tv/profiles`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        profiles: profilesForProxySync(state.profiles),
        activeProfileId: state.activeProfileId,
      }),
      cache: "no-store",
      keepalive: true,
    });
    if (!res.ok) {
      try {
        const { clearTvProxyOriginCache } = await import("@/lib/tvProxyOrigin");
        clearTvProxyOriginCache();
      } catch {
        /* ignore */
      }
      return false;
    }
    return true;
  } catch {
    try {
      const { clearTvProxyOriginCache } = await import("@/lib/tvProxyOrigin");
      clearTvProxyOriginCache();
    } catch {
      /* ignore */
    }
    return false;
  }
}

/**
 * Desktop publishes; TV mirrors. Retries until proxy is up.
 * Call from ProfileGate / AppShell so Who’s watching is not empty after proxy restart.
 */
export async function bootProfilesProxySync(opts?: {
  signal?: { cancelled: boolean };
}): Promise<boolean> {
  const cancelled = () => Boolean(opts?.signal?.cancelled);
  const tv = isTvSurface();
  if (tv) clearTvPlaceholderProfiles();
  for (let attempt = 0; attempt < 16 && !cancelled(); attempt += 1) {
    const ok = tv
      ? await pullProfilesFromProxy()
      : await pushProfilesToProxy();
    if (ok) return true;
    await new Promise((r) =>
      window.setTimeout(r, 350 + Math.min(attempt, 8) * 280)
    );
  }
  return false;
}

/** Pull profile list from Mac TV proxy (desktop ↔ TV). */
export async function pullProfilesFromProxy(): Promise<boolean> {
  if (isTvSurface()) clearTvPlaceholderProfiles();
  const origin = await proxyOrigin();
  if (!origin) return false;
  try {
    const res = await fetch(`${origin}/tv/profiles`, { cache: "no-store" });
    if (!res.ok) {
      try {
        const { clearTvProxyOriginCache } = await import("@/lib/tvProxyOrigin");
        clearTvProxyOriginCache();
      } catch {
        /* ignore */
      }
      return false;
    }
    const data = (await res.json()) as ProfilesState & { updatedAt?: number };
    const remote = (Array.isArray(data.profiles) ? data.profiles : []).filter(
      (p): p is UserProfile =>
        Boolean(p && typeof p.id === "string" && typeof p.name === "string")
    );
    // Ignore a lone User 1 seed if it somehow got onto the proxy.
    const usable = remote.filter(
      (p) => !(p.id === "default" && p.name === "User 1" && !p.avatarDataUrl)
    );
    if (!usable.length) return false;
    const local = readState();
    const tv = isTvSurface();

    // TV mirrors desktop: adopt the proxy list wholesale.
    // Keep active only if this session already unlocked that profile — otherwise
    // Who’s watching stays the gate until the user picks with the remote.
    if (tv) {
      const keepActive =
        local.activeProfileId &&
        usable.some((p) => p.id === local.activeProfileId) &&
        isProfileUnlocked(local.activeProfileId)
          ? local.activeProfileId
          : null;
      writeState(
        {
          profiles: usable.slice(0, MAX_PROFILES),
          activeProfileId: keepActive,
          migratedAt: local.migratedAt || Date.now(),
        },
        { push: false }
      );
      return true;
    }

    // Desktop: merge without clobbering newer local edits.
    const byId = new Map<string, UserProfile>();
    for (const p of [...usable, ...local.profiles]) {
      if (!p?.id || !p?.name) continue;
      const prev = byId.get(p.id);
      if (!prev || (p.updatedAt || 0) >= (prev.updatedAt || 0)) {
        byId.set(p.id, p as UserProfile);
      }
    }
    const profiles = [...byId.values()]
      .sort((a, b) => a.createdAt - b.createdAt)
      .slice(0, MAX_PROFILES);
    writeState(
      {
        ...local,
        profiles,
        migratedAt: local.migratedAt || Date.now(),
      },
      { push: false }
    );
    return true;
  } catch {
    return false;
  }
}

"use client";

import { useEffect, useRef, useState } from "react";

import { AppLogo } from "@/components/AppLogo";
import { ProfileAvatar } from "@/components/profiles/ProfileAvatar";
import {
  MAX_PROFILES,
  bootProfilesProxySync,
  compressAvatarFile,
  compressHoverBgFile,
  createProfile,
  deleteProfile,
  ensureProfilesMigrated,
  getActiveProfileId,
  isProfileUnlocked,
  isValidPin,
  listProfiles,
  pullProfilesFromProxy,
  pushProfilesToProxy,
  selectProfile,
  signOutProfile,
  subscribeProfiles,
  updateProfile,
  type UserProfile,
} from "@/lib/profiles";
import { isWebOsBuild } from "@/lib/webos";

type Mode = "pick" | "create" | "edit" | "pin";

export interface ProfilePickerProps {
  /** Compact overlay when switching from within the app. */
  switching?: boolean;
  onCancelSwitch?: () => void;
}

export function ProfilePicker({
  switching = false,
  onCancelSwitch,
}: ProfilePickerProps) {
  const [profiles, setProfiles] = useState<UserProfile[]>([]);
  const [mode, setMode] = useState<Mode>("pick");
  const [pending, setPending] = useState<UserProfile | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [pin, setPin] = useState("");
  const [pinConfirm, setPinConfirm] = useState("");
  const [avatarDataUrl, setAvatarDataUrl] = useState<string | null>(null);
  const [avatarLiveDataUrl, setAvatarLiveDataUrl] = useState<string | null>(
    null
  );
  const [hoverBgDataUrl, setHoverBgDataUrl] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [tv, setTv] = useState(false);
  /** Resolved HTTP/blob URL for ambient bg (webOS cannot paint huge data: URLs). */
  const [ambientSrc, setAmbientSrc] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const bgFileRef = useRef<HTMLInputElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setTv(isWebOsBuild());
  }, []);

  useEffect(() => {
    const sync = () => {
      const list = listProfiles();
      setProfiles(list);
      // Only seed selection when nothing is focused yet — never steal remote focus.
      if (isWebOsBuild() && list.length > 0) {
        setHoveredId((prev) => {
          if (prev && list.some((p) => p.id === prev)) return prev;
          return list[0].id;
        });
      }
    };
    const signal = { cancelled: false };
    const boot = async () => {
      // Pull from Mac proxy first so TV never invents a local User 1 that
      // overwrites the shared desktop profile list.
      await bootProfilesProxySync({ signal });
      if (signal.cancelled) return;
      ensureProfilesMigrated();
      // Desktop publishes after migrate so a cold proxy gets the latest list.
      if (!isWebOsBuild()) {
        void pushProfilesToProxy();
      }
      sync();
    };
    sync();
    void boot();
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        void pullProfilesFromProxy().then(() => sync());
        if (!isWebOsBuild()) void pushProfilesToProxy();
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    const poll = window.setInterval(() => {
      if (signal.cancelled) return;
      if (isWebOsBuild()) {
        void pullProfilesFromProxy().then((ok) => {
          if (ok) sync();
        });
      }
    }, 2500);
    const unsub = subscribeProfiles(sync);
    return () => {
      signal.cancelled = true;
      window.clearInterval(poll);
      document.removeEventListener("visibilitychange", onVisible);
      unsub();
    };
  }, []);

  // Who’s watching is shown before SoloShell, so tvFocus rail is not mounted.
  // Own remote navigation: Left/Right + OK/Enter.
  useEffect(() => {
    if (!tv || mode !== "pick") return;
    const root = rootRef.current;
    if (!root) return;

    const cards = () =>
      Array.from(
        root.querySelectorAll<HTMLElement>(
          ".oxide-profiles-card[data-tv-card]:not(:disabled)"
        )
      );

    const focusAt = (index: number) => {
      const list = cards();
      if (!list.length) return;
      const i = Math.max(0, Math.min(index, list.length - 1));
      const el = list[i];
      list.forEach((c) => c.classList.remove("is-tv-focused"));
      el.classList.add("is-tv-focused");
      const id = el.getAttribute("data-profile-id");
      if (id) setHoveredId(id);
      try {
        el.focus({ preventScroll: true });
      } catch {
        /* ignore */
      }
    };

    const bootFocus = window.setTimeout(() => {
      const list = cards();
      const current = list.findIndex(
        (c) =>
          c === document.activeElement || c.classList.contains("is-tv-focused")
      );
      focusAt(current >= 0 ? current : 0);
    }, 80);

    const onKeyDown = (e: KeyboardEvent) => {
      const isOk =
        e.key === "Enter" ||
        e.key === " " ||
        e.keyCode === 13 ||
        e.keyCode === 32;
      const list = cards();
      if (!list.length) return;

      const active = document.activeElement as HTMLElement | null;
      let idx = list.findIndex(
        (c) =>
          c === active ||
          c.classList.contains("is-tv-focused") ||
          (active && c.contains(active))
      );
      if (idx < 0) idx = 0;

      if (isOk) {
        e.preventDefault();
        e.stopPropagation();
        list[idx]?.click();
        return;
      }

      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        e.stopPropagation();
        const next =
          e.key === "ArrowRight"
            ? Math.min(idx + 1, list.length - 1)
            : Math.max(idx - 1, 0);
        focusAt(next);
        return;
      }

      if (e.key === "ArrowUp" || e.key === "ArrowDown") {
        e.preventDefault();
        e.stopPropagation();
        focusAt(idx);
      }
    };

    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.clearTimeout(bootFocus);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [tv, mode, profiles, busy]);

  const selectedProfile =
    profiles.find((p) => p.id === hoveredId) ??
    (tv && mode === "pick" ? profiles[0] ?? null : null);
  const ambientBg =
    mode === "pick"
      ? selectedProfile?.hoverBgDataUrl || null
      : hoverBgDataUrl;

  // webOS: turn data: URLs into blob: / keep http(s) as-is so the bg actually paints.
  useEffect(() => {
    let cancelled = false;
    let objectUrl: string | null = null;

    const run = async () => {
      if (!ambientBg) {
        setAmbientSrc(null);
        return;
      }
      if (
        /^https?:\/\//i.test(ambientBg) ||
        ambientBg.startsWith("/") ||
        ambientBg.startsWith("blob:")
      ) {
        setAmbientSrc(ambientBg);
        return;
      }
      if (!ambientBg.startsWith("data:")) {
        setAmbientSrc(ambientBg);
        return;
      }
      try {
        const comma = ambientBg.indexOf(",");
        const header = ambientBg.slice(0, comma);
        const payload = ambientBg.slice(comma + 1);
        const mime = (/data:([^;,]+)/i.exec(header) || [])[1] || "image/jpeg";
        const binary = atob(payload);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
        objectUrl = URL.createObjectURL(new Blob([bytes], { type: mime }));
        if (!cancelled) setAmbientSrc(objectUrl);
      } catch {
        if (!cancelled) setAmbientSrc(ambientBg);
      }
    };

    void run();
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [ambientBg]);

  const resetForm = () => {
    setName("");
    setPin("");
    setPinConfirm("");
    setAvatarDataUrl(null);
    setAvatarLiveDataUrl(null);
    setHoverBgDataUrl(null);
    setError("");
    setPending(null);
  };

  const openCreate = () => {
    resetForm();
    setMode("create");
  };

  const openEdit = (profile: UserProfile) => {
    setPending(profile);
    setName(profile.name);
    setAvatarDataUrl(profile.avatarDataUrl);
    setAvatarLiveDataUrl(profile.avatarLiveDataUrl ?? null);
    setHoverBgDataUrl(profile.hoverBgDataUrl ?? null);
    setPin("");
    setPinConfirm("");
    setError("");
    setMode("edit");
  };

  const onPickAvatar = async (file: File | null) => {
    if (!file) return;
    try {
      setBusy(true);
      setError("");
      const assets = await compressAvatarFile(file);
      setAvatarDataUrl(assets.avatarDataUrl);
      setAvatarLiveDataUrl(assets.avatarLiveDataUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not read image");
    } finally {
      setBusy(false);
    }
  };

  const onPickHoverBg = async (file: File | null) => {
    if (!file) return;
    try {
      setBusy(true);
      setError("");
      setHoverBgDataUrl(await compressHoverBgFile(file));
    } catch {
      setError("Could not read background image");
    } finally {
      setBusy(false);
    }
  };

  const onSelect = async (profile: UserProfile) => {
    setError("");
    if (profile.pinHash && !isProfileUnlocked(profile.id)) {
      setPending(profile);
      setPin("");
      setMode("pin");
      return;
    }
    setBusy(true);
    try {
      await selectProfile(profile.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open profile");
      setBusy(false);
    }
  };

  const onUnlock = async () => {
    if (!pending) return;
    setBusy(true);
    setError("");
    try {
      await selectProfile(pending.id, pin);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Wrong PIN");
      setBusy(false);
    }
  };

  const onCreate = async () => {
    setBusy(true);
    setError("");
    try {
      if (pin && pin !== pinConfirm) throw new Error("PINs do not match");
      if (pin && !isValidPin(pin)) throw new Error("PIN must be 4–6 digits");
      const profile = await createProfile({
        name,
        avatarDataUrl,
        avatarLiveDataUrl,
        hoverBgDataUrl,
        pin: pin || null,
      });
      await selectProfile(profile.id, pin || undefined);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create profile");
      setBusy(false);
    }
  };

  const onSaveEdit = async () => {
    if (!pending) return;
    setBusy(true);
    setError("");
    try {
      if (pin && pin !== pinConfirm) throw new Error("PINs do not match");
      if (pin && !isValidPin(pin)) throw new Error("PIN must be 4–6 digits");
      await updateProfile(pending.id, {
        name,
        avatarDataUrl,
        avatarLiveDataUrl,
        hoverBgDataUrl,
        pin: pin || undefined,
      });
      setMode("pick");
      resetForm();
      setProfiles(listProfiles());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save");
    } finally {
      setBusy(false);
    }
  };

  const onClearPin = async () => {
    if (!pending) return;
    setBusy(true);
    setError("");
    try {
      await updateProfile(pending.id, { clearPin: true });
      setMode("pick");
      resetForm();
      setProfiles(listProfiles());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not clear PIN");
    } finally {
      setBusy(false);
    }
  };

  const onDelete = async () => {
    if (!pending) return;
    if (!window.confirm(`Delete profile “${pending.name}”?`)) return;
    setBusy(true);
    setError("");
    try {
      const wasActive = getActiveProfileId() === pending.id;
      deleteProfile(pending.id);
      if (wasActive) {
        signOutProfile();
        return;
      }
      setMode("pick");
      resetForm();
      setProfiles(listProfiles());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete");
      setBusy(false);
    }
  };

  const isGate = mode === "pick";

  return (
    <div
      ref={rootRef}
      className={`oxide-profiles${switching ? " is-switching" : ""}${
        ambientSrc ? " has-hover-bg" : ""
      }${isGate ? " is-gate" : ""}${tv ? " is-tv" : ""}`}
      data-oxide="profiles"
      data-tv-zone={tv && isGate ? "profiles" : undefined}
      role="dialog"
      aria-modal="true"
      aria-label="Choose profile"
    >
      <div className="oxide-profiles-ambient" aria-hidden>
        <div className="oxide-profiles-ambient-base" />
        {ambientSrc ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={selectedProfile?.id || ambientSrc}
            className="oxide-profiles-ambient-photo-img is-on"
            src={ambientSrc}
            alt=""
            decoding="async"
          />
        ) : null}
        <div className="oxide-profiles-ambient-grid" />
        <div className="oxide-profiles-ambient-vignette" />
      </div>

      <div
        className={`oxide-profiles-window${isGate ? " is-gate" : " cyber-window"}`}
      >
        {!isGate ? (
          <div className="cyber-window-chrome oxide-profiles-chrome">
            <span className="oxide-profiles-chrome-dots" aria-hidden>
              <span className="cyber-window-dot cyber-window-dot-red" />
              <span className="cyber-window-dot cyber-window-dot-yellow" />
              <span className="cyber-window-dot cyber-window-dot-green" />
            </span>
            <span className="cyber-window-title">OXIDE · PROFILES</span>
          </div>
        ) : null}

        <div
          className={`oxide-profiles-panel${isGate ? "" : " cyber-window-body"}`}
        >
          <div className="oxide-profiles-brand">
            <AppLogo
              variant="full"
              size={isGate ? 56 : 44}
              className="oxide-profiles-logo"
            />
          </div>

          {mode === "pick" && (
            <>
              <h1 className="oxide-profiles-title">Who’s watching?</h1>
              {tv && profiles.length === 0 ? (
                <p className="oxide-profiles-sub">
                  Waiting for profiles from Mac…
                </p>
              ) : null}
              <ul className="oxide-profiles-grid">
                {profiles.map((profile) => {
                  const active =
                    (hoveredId ?? selectedProfile?.id) === profile.id;
                  return (
                    <li
                      key={profile.id}
                      className={active ? "is-active" : undefined}
                      onMouseEnter={() => setHoveredId(profile.id)}
                      onMouseLeave={() => {
                        if (!tv) setHoveredId(null);
                      }}
                    >
                      <button
                        type="button"
                        className={`oxide-profiles-card${
                          active ? " is-hovered" : ""
                        }`}
                        data-tv-card={tv ? "1" : undefined}
                        data-profile-id={profile.id}
                        disabled={busy}
                        onClick={() => void onSelect(profile)}
                        onFocus={() => setHoveredId(profile.id)}
                        onBlur={() => {
                          if (!tv) setHoveredId(null);
                        }}
                        onPointerEnter={() => setHoveredId(profile.id)}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          if (!tv) openEdit(profile);
                        }}
                      >
                        <span className="oxide-profiles-avatar" aria-hidden>
                          <ProfileAvatar
                            src={profile.avatarDataUrl}
                            liveSrc={profile.avatarLiveDataUrl}
                            playing={active}
                            name={profile.name}
                          />
                          {profile.pinHash ? (
                            <span
                              className="oxide-profiles-lock"
                              title="PIN locked"
                            >
                              PIN
                            </span>
                          ) : null}
                        </span>
                        <span className="oxide-profiles-name">
                          {profile.name}
                        </span>
                      </button>
                      {!tv ? (
                        <button
                          type="button"
                          className={`oxide-profiles-edit${
                            active ? " is-visible" : ""
                          }`}
                          tabIndex={active ? 0 : -1}
                          aria-hidden={!active}
                          onClick={() => openEdit(profile)}
                        >
                          <svg
                            className="oxide-profiles-edit-icon"
                            viewBox="0 0 24 24"
                            width="14"
                            height="14"
                            aria-hidden
                          >
                            <path
                              fill="currentColor"
                              d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zm17.71-10.04a1 1 0 0 0 0-1.41l-2.51-2.51a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.99-1.66z"
                            />
                          </svg>
                          Edit
                        </button>
                      ) : null}
                    </li>
                  );
                })}
                {!tv && profiles.length < MAX_PROFILES ? (
                  <li>
                    <button
                      type="button"
                      className="oxide-profiles-card oxide-profiles-card-add"
                      disabled={busy}
                      onClick={openCreate}
                      onMouseEnter={() => setHoveredId(null)}
                    >
                      <span className="oxide-profiles-avatar is-add" aria-hidden>
                        +
                      </span>
                      <span className="oxide-profiles-name">Add profile</span>
                    </button>
                  </li>
                ) : null}
              </ul>
              {switching && onCancelSwitch ? (
                <button
                  type="button"
                  className="oxide-profiles-cancel"
                  onClick={onCancelSwitch}
                >
                  Cancel
                </button>
              ) : null}
            </>
          )}

          {mode === "pin" && pending && (
            <>
              <p className="oxide-profiles-kicker cyber-tagline">Locked</p>
              <h1 className="oxide-profiles-title">{pending.name}</h1>
              <p className="oxide-profiles-sub">Enter the 4–6 digit PIN</p>
              <label className="oxide-profiles-field">
                <span>PIN</span>
                <input
                  className="oxide-profiles-input cyber-input"
                  type="password"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={pin}
                  autoFocus
                  onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void onUnlock();
                  }}
                />
              </label>
              <div className="oxide-profiles-actions">
                <button
                  type="button"
                  className="cyber-btn"
                  disabled={busy || pin.length < 4}
                  onClick={() => void onUnlock()}
                >
                  Unlock
                </button>
                <button
                  type="button"
                  className="cyber-btn-secondary"
                  disabled={busy}
                  onClick={() => {
                    resetForm();
                    setMode("pick");
                  }}
                >
                  Back
                </button>
              </div>
            </>
          )}

          {(mode === "create" || mode === "edit") && (
            <>
              <p className="oxide-profiles-kicker cyber-tagline">
                {mode === "create" ? "New profile" : "Edit profile"}
              </p>
              <h1 className="oxide-profiles-title">
                {mode === "create" ? "Add user" : pending?.name}
              </h1>
              <div className="oxide-profiles-form">
                <div className="oxide-profiles-media-row">
                  <button
                    type="button"
                    className="oxide-profiles-avatar-pick"
                    onClick={() => fileRef.current?.click()}
                    disabled={busy}
                  >
                    <span className="oxide-profiles-avatar" aria-hidden>
                      <ProfileAvatar
                        src={avatarDataUrl}
                        liveSrc={avatarLiveDataUrl}
                        playing={Boolean(avatarLiveDataUrl)}
                        name={name || "U"}
                      />
                    </span>
                    <span>Avatar (JPG / PNG / GIF / HEIC Live)</span>
                  </button>
                  <button
                    type="button"
                    className="oxide-profiles-bg-pick"
                    onClick={() => bgFileRef.current?.click()}
                    disabled={busy}
                  >
                    <span
                      className={`oxide-profiles-bg-preview${
                        hoverBgDataUrl ? " has-image" : ""
                      }`}
                      style={
                        hoverBgDataUrl
                          ? { backgroundImage: `url(${hoverBgDataUrl})` }
                          : undefined
                      }
                      aria-hidden
                    />
                    <span>Hover background</span>
                  </button>
                </div>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*,image/gif,image/heic,image/heif,.gif,.heic,.heif"
                  hidden
                  onChange={(e) =>
                    void onPickAvatar(e.target.files?.[0] || null)
                  }
                />
                <input
                  ref={bgFileRef}
                  type="file"
                  accept="image/*,image/heic,image/heif,.heic,.heif"
                  hidden
                  onChange={(e) =>
                    void onPickHoverBg(e.target.files?.[0] || null)
                  }
                />
                {hoverBgDataUrl ? (
                  <button
                    type="button"
                    className="oxide-profiles-text-link"
                    disabled={busy}
                    onClick={() => setHoverBgDataUrl(null)}
                  >
                    Remove hover background
                  </button>
                ) : (
                  <p className="oxide-profiles-hint">
                    Optional: shown full-screen when this profile is hovered.
                  </p>
                )}
                <label className="oxide-profiles-field">
                  <span>Name</span>
                  <input
                    className="oxide-profiles-input cyber-input"
                    value={name}
                    maxLength={24}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Display name"
                  />
                </label>
                <label className="oxide-profiles-field">
                  <span>PIN (optional)</span>
                  <input
                    className="oxide-profiles-input cyber-input"
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    value={pin}
                    onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
                    placeholder="4–6 digits"
                  />
                </label>
                <label className="oxide-profiles-field">
                  <span>Confirm PIN</span>
                  <input
                    className="oxide-profiles-input cyber-input"
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    value={pinConfirm}
                    onChange={(e) =>
                      setPinConfirm(e.target.value.replace(/\D/g, ""))
                    }
                    placeholder="Repeat PIN"
                  />
                </label>
              </div>
              <div className="oxide-profiles-actions">
                <button
                  type="button"
                  className="cyber-btn"
                  disabled={busy || !name.trim()}
                  onClick={() =>
                    void (mode === "create" ? onCreate() : onSaveEdit())
                  }
                >
                  {mode === "create" ? "Create & open" : "Save"}
                </button>
                {mode === "edit" && pending?.pinHash ? (
                  <button
                    type="button"
                    className="cyber-btn-secondary"
                    disabled={busy}
                    onClick={() => void onClearPin()}
                  >
                    Remove PIN
                  </button>
                ) : null}
                {mode === "edit" && profiles.length > 1 ? (
                  <button
                    type="button"
                    className="oxide-profiles-btn is-danger"
                    disabled={busy}
                    onClick={() => void onDelete()}
                  >
                    Delete
                  </button>
                ) : null}
                <button
                  type="button"
                  className="cyber-btn-ghost"
                  disabled={busy}
                  onClick={() => {
                    resetForm();
                    setMode("pick");
                  }}
                >
                  Back
                </button>
              </div>
            </>
          )}

          {error ? (
            <p className="oxide-profiles-error" role="alert">
              {error}
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}

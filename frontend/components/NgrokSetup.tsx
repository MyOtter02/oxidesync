"use client";

import { useEffect, useState } from "react";

import { openExternal } from "@/lib/openExternal";

const STORAGE_KEY = "ngrok_authtoken";
const NGROK_TOKEN_URL =
  "https://dashboard.ngrok.com/get-started/your-authtoken";
const NGROK_HOME_URL = "https://ngrok.com";
const NGROK_DASHBOARD_URL = "https://dashboard.ngrok.com";

function canUseLocalStorage(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.localStorage?.getItem === "function"
  );
}

export function getStoredNgrokToken(): string {
  if (!canUseLocalStorage()) return "";
  try {
    return window.localStorage.getItem(STORAGE_KEY) ?? "";
  } catch {
    return "";
  }
}

export function storeNgrokToken(token: string) {
  if (!canUseLocalStorage()) return;
  try {
    window.localStorage.setItem(STORAGE_KEY, token.trim());
  } catch {
    // Private browsing or blocked storage
  }
}

export function clearNgrokToken() {
  if (!canUseLocalStorage()) return;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Private browsing or blocked storage
  }
}

interface NgrokSetupProps {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  /** Match Solo settings panel chrome instead of cyber party chrome. */
  variant?: "default" | "settings";
}

export function NgrokSetup({
  value,
  onChange,
  disabled,
  variant = "default",
}: NgrokSetupProps) {
  const [showKey, setShowKey] = useState(false);
  const [savedToken, setSavedToken] = useState(getStoredNgrokToken);
  const [message, setMessage] = useState<string | null>(null);
  const settings = variant === "settings";

  useEffect(() => {
    if (!settings) return;
    setSavedToken(getStoredNgrokToken());
  }, [settings, value]);

  const handleChange = (next: string) => {
    onChange(next);
    setMessage(null);
    if (!settings && next.trim()) storeNgrokToken(next);
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData("text").trim();
    if (!pasted) return;
    e.preventDefault();
    handleChange(pasted);
  };

  const handleOpenLink = (
    e: React.MouseEvent<HTMLButtonElement>,
    url: string
  ) => {
    e.preventDefault();
    void openExternal(url);
  };

  const saveKey = () => {
    const next = value.trim();
    if (!next) {
      setMessage("Paste an authtoken before saving.");
      return;
    }
    storeNgrokToken(next);
    setSavedToken(next);
    onChange(next);
    setMessage("Authtoken saved on this device.");
  };

  const deleteKey = () => {
    clearNgrokToken();
    setSavedToken("");
    onChange("");
    setShowKey(false);
    setMessage("Authtoken removed from this device.");
  };

  if (settings) {
    const ready = savedToken.trim().length > 0;
    const dirty = value.trim() !== savedToken.trim();

    return (
      <div className="solo-sharing-setup">
        <div
          className={`solo-sharing-status ${ready ? "is-ready" : "is-missing"}`}
        >
          <span className="solo-sharing-status-dot" aria-hidden />
          <div>
            <p className="solo-sharing-status-title">
              {ready ? "Tunnel key ready" : "Tunnel key missing"}
            </p>
            <p className="solo-sharing-status-copy">
              {ready
                ? "Share party can open a temporary public tunnel with the bundled ngrok binary."
                : "Add an ngrok authtoken once so Share party can create a public link."}
            </p>
          </div>
        </div>

        <div className="solo-settings-block">
          <div className="solo-settings-block-head">
            <label htmlFor="ngrok-token" className="solo-settings-join-label">
              ngrok authtoken
            </label>
            <button
              type="button"
              onClick={(e) => handleOpenLink(e, NGROK_TOKEN_URL)}
              className="solo-settings-text-link"
            >
              Find your key →
            </button>
          </div>

          <div className="solo-settings-input-wrap">
            <input
              id="ngrok-token"
              type={showKey ? "text" : "password"}
              value={value}
              onChange={(e) => handleChange(e.target.value)}
              onPaste={handlePaste}
              placeholder="2abc...xyz"
              disabled={disabled}
              autoComplete="off"
              spellCheck={false}
              className="solo-settings-input pr-16"
            />
            <button
              type="button"
              onClick={() => setShowKey((v) => !v)}
              className="solo-settings-input-affix"
            >
              {showKey ? "Hide" : "Show"}
            </button>
          </div>

          <div className="solo-settings-lb-actions solo-sharing-actions">
            <button
              type="button"
              className="solo-btn-primary"
              disabled={disabled || !value.trim() || !dirty}
              onClick={saveKey}
            >
              Save key
            </button>
            <button
              type="button"
              className="solo-btn-secondary"
              disabled={disabled || (!savedToken && !value.trim())}
              onClick={deleteKey}
            >
              Delete key
            </button>
          </div>

          {message && <p className="solo-sharing-message">{message}</p>}
        </div>

        <div className="solo-sharing-help">
          <h3 className="solo-sharing-help-title">Where to get a key</h3>
          <ol className="solo-sharing-help-list">
            <li>
              Create a free account at{" "}
              <button
                type="button"
                onClick={(e) => handleOpenLink(e, NGROK_HOME_URL)}
                className="solo-settings-text-link"
              >
                ngrok.com
              </button>
              .
            </li>
            <li>
              Open{" "}
              <button
                type="button"
                onClick={(e) => handleOpenLink(e, NGROK_TOKEN_URL)}
                className="solo-settings-text-link"
              >
                Your Authtoken
              </button>{" "}
              in the ngrok dashboard and copy the token.
            </li>
            <li>Paste it above, then Save key. It stays on this device only.</li>
          </ol>
          <p className="solo-settings-lb-note">
            Oxidesync ships ngrok with the desktop app. The key authorizes
            temporary share tunnels; it is not uploaded to Oxide servers. Manage
            agents anytime in the{" "}
            <button
              type="button"
              onClick={(e) => handleOpenLink(e, NGROK_DASHBOARD_URL)}
              className="solo-settings-text-link"
            >
              ngrok dashboard
            </button>
            .
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-2 border border-accent/20 bg-surface-overlay/60 p-3">
      <div className="flex items-center justify-between">
        <label
          htmlFor="ngrok-token"
          className="font-display text-[10px] font-bold uppercase tracking-wider text-gray-200"
        >
          ngrok authtoken
        </label>
        <button
          type="button"
          onClick={(e) => handleOpenLink(e, NGROK_TOKEN_URL)}
          className="cyber-btn-ghost"
        >
          Get key →
        </button>
      </div>
      <div className="relative">
        <input
          id="ngrok-token"
          type={showKey ? "text" : "password"}
          value={value}
          onChange={(e) => handleChange(e.target.value)}
          onPaste={handlePaste}
          placeholder="2abc...xyz"
          disabled={disabled}
          autoComplete="off"
          spellCheck={false}
          className="cyber-input pr-20"
        />
        <button
          type="button"
          onClick={() => setShowKey((v) => !v)}
          className="absolute right-2 top-1/2 -translate-y-1/2 px-2 py-1 font-mono text-[10px] uppercase text-accent-glow hover:text-white"
        >
          {showKey ? "Hide" : "Show"}
        </button>
      </div>
      <p className="font-body text-xs text-gray-500">
        Free account at{" "}
        <button
          type="button"
          onClick={(e) => handleOpenLink(e, NGROK_HOME_URL)}
          className="text-accent-glow underline-offset-2 hover:underline"
        >
          ngrok.com
        </button>
        . Stored locally for a temporary share link. ngrok is bundled with the
        app.
      </p>
    </div>
  );
}

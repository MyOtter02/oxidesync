"use client";

import { useEffect, useState } from "react";

import { CyberWindow } from "@/components/CyberWindow";
import { JoinCodeInput, CODE_LENGTH } from "@/components/JoinCodeInput";
import { NgrokSetup, getStoredNgrokToken } from "@/components/NgrokSetup";
import { createRoom, resolveJoinCode } from "@/lib/api";
import { openDesktopSettings } from "@/lib/desktopSettings";
import { navigateToWatch } from "@/lib/navigate";
import { normalizeServerMessage } from "@/lib/normalizeServerMessage";
import { withNgrokSkip } from "@/lib/ngrok";

type PartyMode = "start" | "join";

interface SoloPartyLauncherProps {
  open: boolean;
  onClose: () => void;
  initialMode?: PartyMode;
}

export function SoloPartyLauncher({
  open,
  onClose,
  initialMode = "start",
}: SoloPartyLauncherProps) {
  const [mode, setMode] = useState<PartyMode>(initialMode);
  const [ngrokToken, setNgrokToken] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setMode(initialMode);
    setNgrokToken(getStoredNgrokToken());
    setJoinCode("");
    setError(null);
    setLoading(false);
    setJoining(false);
  }, [open, initialMode]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleStart = async () => {
    const token = ngrokToken.trim();
    if (!token) {
      setError("Add your ngrok authtoken to start a party");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const room = await createRoom(token);
      sessionStorage.setItem(`host_key_${room.room_id}`, room.host_key);
      if (room.share_url) {
        sessionStorage.setItem(`share_url_${room.room_id}`, room.share_url);
      }
      if (room.tunnel_error) {
        sessionStorage.setItem(
          `tunnel_error_${room.room_id}`,
          room.tunnel_error
        );
      }
      navigateToWatch(room.room_id, room.join_code);
    } catch (e) {
      setError(
        e instanceof Error
          ? normalizeServerMessage(e.message)
          : "Could not create room"
      );
      setLoading(false);
    }
  };

  const handleJoin = async (code?: string) => {
    const resolved = (code ?? joinCode).toUpperCase();
    if (resolved.length !== CODE_LENGTH) return;
    setJoining(true);
    setError(null);
    try {
      const result = await resolveJoinCode(resolved);
      const onLocal =
        window.location.hostname === "localhost" ||
        window.location.hostname === "127.0.0.1";
      if (result.public_url && onLocal) {
        window.location.href = withNgrokSkip(
          `${result.public_url}/watch/${result.room_id}?code=${result.join_code}`
        );
        return;
      }
      navigateToWatch(result.room_id, result.join_code);
    } catch (e) {
      setError(
        e instanceof Error ? normalizeServerMessage(e.message) : "Invalid code"
      );
      setJoining(false);
    }
  };

  return (
    <div
      className="solo-party-launcher-overlay"
      role="dialog"
      aria-modal
      aria-label="Watch party"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="solo-party-launcher">
        <CyberWindow title="WATCH_PARTY.EXE" variant="dark">
          <div className="solo-party-launcher-head">
            <div>
              <p className="cyber-tagline">Watch party</p>
              <p className="solo-party-launcher-sub">
                Start a room or join with a code
              </p>
            </div>
            <button
              type="button"
              className="cyber-btn-ghost"
              onClick={onClose}
            >
              Close
            </button>
          </div>

          <div
            className="solo-party-mode-tabs"
            role="tablist"
            aria-label="Party mode"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === "start"}
              className={`solo-party-mode-tab ${
                mode === "start" ? "is-active" : ""
              }`}
              onClick={() => {
                setMode("start");
                setError(null);
              }}
            >
              Start
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "join"}
              className={`solo-party-mode-tab ${
                mode === "join" ? "is-active" : ""
              }`}
              onClick={() => {
                setMode("join");
                setError(null);
              }}
            >
              Join
            </button>
          </div>

          {mode === "start" ? (
            <div className="solo-party-launcher-body">
              <NgrokSetup
                value={ngrokToken}
                onChange={setNgrokToken}
                disabled={loading}
              />
              <button
                type="button"
                className="cyber-btn mt-4 w-full"
                disabled={loading || !ngrokToken.trim()}
                onClick={() => void handleStart()}
              >
                {loading ? "Creating room…" : "Start watch party"}
              </button>
              <button
                type="button"
                className="cyber-btn-ghost mt-3"
                onClick={() => {
                  onClose();
                  openDesktopSettings("general");
                }}
              >
                Open settings
              </button>
            </div>
          ) : (
            <div className="solo-party-launcher-body">
              <p className="solo-party-launcher-hint">
                Enter the room code from the host
              </p>
              <JoinCodeInput
                value={joinCode}
                onChange={setJoinCode}
                onComplete={handleJoin}
                disabled={joining}
              />
              <button
                type="button"
                className="cyber-btn-secondary mt-4 w-full"
                disabled={joining || joinCode.length !== CODE_LENGTH}
                onClick={() => void handleJoin()}
              >
                {joining ? "Connecting…" : "Join room"}
              </button>
            </div>
          )}

          {error && (
            <p className="mt-4 text-center font-mono text-xs text-red-400">
              {error}
            </p>
          )}
        </CyberWindow>
      </div>
    </div>
  );
}

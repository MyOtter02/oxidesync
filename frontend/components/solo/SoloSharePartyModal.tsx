"use client";

import { useEffect, useState } from "react";

import { AppLogo } from "@/components/AppLogo";
import { CyberDecor } from "@/components/CyberDecor";
import { CyberWindow } from "@/components/CyberWindow";
import { JoinCodeDisplay } from "@/components/JoinCodeDisplay";
import {
  NgrokSetup,
  getStoredNgrokToken,
} from "@/components/NgrokSetup";
import type { CatalogMediaType } from "@/lib/catalog";
import { navigateToWatch } from "@/lib/navigate";
import { normalizeServerMessage } from "@/lib/normalizeServerMessage";
import {
  startTitleParty,
  type TitlePartyRoom,
} from "@/lib/startTitleParty";

const NAME_KEY = "oxidesync_display_name";

export interface SharePartyTitle {
  media: CatalogMediaType;
  id: number;
  title: string;
  poster_url?: string | null;
  season?: number;
  episode?: number;
  contentKind?: "anime" | "general" | null;
  genres?: { id?: number; name: string }[] | null;
  originalLanguage?: string | null;
}

interface SoloSharePartyModalProps {
  open: boolean;
  title: SharePartyTitle | null;
  onClose: () => void;
}

function readStoredName(): string {
  if (typeof window === "undefined") return "";
  try {
    return localStorage.getItem(NAME_KEY) ?? "";
  } catch {
    return "";
  }
}

function storeName(name: string) {
  try {
    const trimmed = name.trim();
    if (trimmed) localStorage.setItem(NAME_KEY, trimmed);
  } catch {
    /* ignore */
  }
}

export function SoloSharePartyModal({
  open,
  title,
  onClose,
}: SoloSharePartyModalProps) {
  const [ngrokToken, setNgrokToken] = useState("");
  const [username, setUsername] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [room, setRoom] = useState<TitlePartyRoom | null>(null);
  const [linkCopied, setLinkCopied] = useState(false);
  const [codeCopied, setCodeCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    setNgrokToken(getStoredNgrokToken());
    setUsername(readStoredName());
    setError(null);
    setBusy(false);
    setRoom(null);
    setLinkCopied(false);
    setCodeCopied(false);
  }, [open, title?.id, title?.media]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        if (!busy) onClose();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open, onClose, busy]);

  if (!open || !title) return null;

  const hasNgrok = ngrokToken.trim().length > 0;
  const epLabel =
    title.media === "tv"
      ? `S${title.season ?? 1}E${title.episode ?? 1}`
      : null;

  const createParty = async () => {
    const name = username.trim();
    if (!name) {
      setError("Enter your name to host the party");
      return;
    }
    if (!hasNgrok) {
      setError("Paste your ngrok authtoken to continue");
      return;
    }
    setBusy(true);
    setError(null);
    storeName(name);
    try {
      const next = await startTitleParty({
        media: title.media,
        id: title.id,
        title: title.title,
        season: title.season,
        episode: title.episode,
        ngrokToken: ngrokToken.trim(),
        username: name,
      });
      setRoom(next);
    } catch (e) {
      setError(
        e instanceof Error
          ? normalizeServerMessage(e.message)
          : "Could not create party"
      );
    } finally {
      setBusy(false);
    }
  };

  const copyCode = () => {
    if (!room) return;
    void navigator.clipboard.writeText(room.joinCode).then(() => {
      setCodeCopied(true);
      window.setTimeout(() => setCodeCopied(false), 2000);
    });
  };

  const copyLink = () => {
    if (!room?.shareUrl) return;
    void navigator.clipboard.writeText(room.shareUrl).then(() => {
      setLinkCopied(true);
      window.setTimeout(() => setLinkCopied(false), 2000);
    });
  };

  const openRoom = () => {
    if (!room) return;
    const name = username.trim();
    if (name) {
      sessionStorage.setItem(`pending_username_${room.roomId}`, name);
      storeName(name);
    }
    navigateToWatch(room.roomId, room.joinCode);
  };

  return (
    <div
      className="solo-share-overlay cyber-page-bg"
      role="dialog"
      aria-modal
      aria-label="Share party"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <CyberDecor />
      <div className="relative z-10 w-full max-w-md py-4">
        <CyberWindow title="SHARE_PARTY.EXE" variant="dark">
          <div className="mb-4 flex items-start justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <AppLogo variant="icon" size={28} className="shrink-0" />
              <div className="min-w-0">
                <p className="font-display text-[10px] font-bold uppercase tracking-[0.2em] text-accent-glow">
                  Watch together
                </p>
                <h2 className="truncate font-display text-sm font-bold uppercase tracking-wider text-gray-100">
                  {room ? "Room ready" : "Share party"}
                </h2>
              </div>
            </div>
            <button
              type="button"
              className="cyber-btn-ghost shrink-0"
              disabled={busy}
              onClick={onClose}
            >
              Close
            </button>
          </div>

          <div className="mb-4 flex items-center gap-3 border border-accent/20 bg-surface-overlay/60 p-3">
            {title.poster_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={title.poster_url}
                alt=""
                className="h-16 w-11 shrink-0 rounded object-cover"
              />
            ) : (
              <div className="h-16 w-11 shrink-0 rounded bg-white/5" />
            )}
            <div className="min-w-0">
              <p className="truncate font-medium text-gray-100">{title.title}</p>
              <p className="mt-0.5 font-mono text-[11px] uppercase tracking-wider text-gray-500">
                {title.media === "tv" ? "TV" : "Movie"}
                {epLabel ? ` · ${epLabel}` : ""}
              </p>
            </div>
          </div>

          {!room && !hasNgrok && (
            <div className="space-y-3">
              <p className="font-body text-sm text-gray-400">
                Add your ngrok authtoken to create a temporary share link.
              </p>
              <NgrokSetup
                value={ngrokToken}
                onChange={(value) => {
                  setNgrokToken(value);
                  setError(null);
                }}
                disabled={busy}
              />
            </div>
          )}

          {!room && hasNgrok && (
            <div className="space-y-4">
              <p className="font-body text-sm text-gray-400">
                Set your host name, then create the room. Friends join with the
                link or code.
              </p>

              <div className="space-y-2">
                <label
                  htmlFor="share-party-name"
                  className="font-display text-[10px] font-bold uppercase tracking-wider text-gray-200"
                >
                  Your name
                </label>
                <input
                  id="share-party-name"
                  type="text"
                  value={username}
                  maxLength={32}
                  disabled={busy}
                  placeholder="Host name"
                  autoComplete="nickname"
                  className="cyber-input-dark"
                  onChange={(e) => {
                    setUsername(e.target.value);
                    setError(null);
                  }}
                />
              </div>

              <div className="flex items-center justify-between gap-2 border border-accent/20 bg-surface-overlay/40 px-3 py-2">
                <div>
                  <p className="font-display text-[10px] font-bold uppercase tracking-wider text-gray-500">
                    ngrok
                  </p>
                  <p className="font-mono text-xs text-accent-glow">Ready</p>
                </div>
                <button
                  type="button"
                  className="cyber-btn-ghost"
                  disabled={busy}
                  onClick={() => {
                    setNgrokToken("");
                    setError(null);
                  }}
                >
                  Change key
                </button>
              </div>

              <button
                type="button"
                className="cyber-btn w-full"
                disabled={busy || !username.trim()}
                onClick={() => void createParty()}
              >
                {busy ? "Creating room..." : "Create party"}
              </button>
            </div>
          )}

          {room && (
            <div className="space-y-4">
              <p className="rounded-lg bg-surface-overlay px-3 py-2.5 font-body text-sm text-gray-400">
                Room is live with{" "}
                <span className="text-gray-200">{room.titleLabel}</span>. Share
                the code or link with friends.
              </p>

              {room.tunnelError && (
                <p className="border border-amber-500/30 bg-amber-500/10 px-3 py-2.5 font-mono text-xs text-amber-300">
                  {normalizeServerMessage(room.tunnelError)}
                </p>
              )}

              <button
                type="button"
                onClick={copyCode}
                title="Click to copy the code"
                className="w-full rounded-lg transition-colors hover:bg-surface-overlay/60"
              >
                <JoinCodeDisplay code={room.joinCode} />
                <p className="mt-1.5 text-center font-mono text-xs text-gray-500">
                  {codeCopied ? "Code copied!" : "Click to copy the code"}
                </p>
              </button>

              {room.shareUrl ? (
                <>
                  <div className="relative">
                    <div className="absolute inset-0 flex items-center">
                      <div className="w-full border-t border-surface-overlay" />
                    </div>
                    <div className="relative flex justify-center text-sm">
                      <span className="bg-surface-raised px-3 text-gray-500">
                        or
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={copyLink}
                    className="cyber-btn w-full py-2.5"
                  >
                    {linkCopied ? "Link copied!" : "Copy link for friends"}
                  </button>
                  <p className="break-all font-mono text-[10px] text-gray-600">
                    {room.shareUrl}
                  </p>
                </>
              ) : (
                <p className="font-body text-xs text-gray-500">
                  Share link unavailable. Friends can still join with the room
                  code above.
                </p>
              )}

              <button
                type="button"
                className="cyber-btn-secondary w-full"
                onClick={openRoom}
              >
                Open room as host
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

"use client";

import { useEffect, useState, type ReactNode } from "react";

import { JoinCodeDisplay } from "@/components/JoinCodeDisplay";
import { AppLogo } from "@/components/AppLogo";
import { GiphySetup, getStoredGiphyKey } from "@/components/GiphySetup";
import { SettingsToggle } from "@/components/SettingsToggle";
import { PartySourceChoices } from "@/components/PartySourceChoices";
import {
  queueSourceKind,
  queueSourceLabel,
  queueThumbnailUrl,
} from "@/lib/queuePreview";
import { derivePartyUpcomingEpisode } from "@/lib/partySeriesNext";
import { GUEST_SYNC_TOLERANCE_SEC, formatDriftSec, formatDriftMs, driftMsColorClass } from "@/lib/playback";
import type { QueueItem, RoomMember } from "@/types";

type PanelTab = "info" | "activity" | "settings";

type SyncStatus = "synced" | "drifting" | "correcting";

const SYNC_DOT: Record<SyncStatus, string> = {
  synced: "bg-green-500",
  drifting: "bg-yellow-500",
  correcting: "bg-orange-500",
};

function formatSyncLabel(
  status: SyncStatus,
  driftSec: number | null | undefined,
  pendingStart?: boolean
): string {
  if (pendingStart) return "Not started";
  if (status === "correcting") return "Syncing…";
  return formatDriftSec(driftSec);
}

interface RoomInfoProps {
  roomId: string;
  joinCode: string;
  shareUrl: string | null;
  memberCount: number;
  members: RoomMember[];
  selfClientId: string | null;
  isHost: boolean;
  onKick?: (clientId: string) => void;
  hasVideo: boolean;
  videoFilename: string | null;
  videoEmbedUrl?: string | null;
  videoIsEmbed?: boolean;
  videoIsHls?: boolean;
  queue: QueueItem[];
  canControlQueue?: boolean;
  onPlayNext?: () => void;
  onRemoveFromQueue?: (itemId: string) => void;
  syncStatus: SyncStatus;
  syncDriftSec?: number | null;
  syncPendingStart?: boolean;
  onGuestSync?: () => void;
  className?: string;
  fullscreenChatToasts: boolean;
  onFullscreenChatToastsChange: (enabled: boolean) => void;
  guestControlsEnabled: boolean;
  onGuestControlsChange?: (enabled: boolean) => void;
  guestVideoControlEnabled: boolean;
  onGuestVideoControlChange?: (enabled: boolean) => void;
  fileUploadEnabled: boolean;
  onFileUploadChange: (enabled: boolean) => void;
  gifLibraryEnabled: boolean;
  onGifLibraryChange?: (enabled: boolean) => void;
  onExitToHome?: () => void;
  onBrowseCatalog?: () => void;
  onPasteLink?: () => void;
  onCloseRoom?: () => void;
  closingRoom?: boolean;
}

export function RoomInfo({
  joinCode,
  shareUrl,
  memberCount,
  members,
  selfClientId,
  isHost,
  onKick,
  hasVideo,
  videoFilename,
  videoEmbedUrl = null,
  videoIsEmbed = false,
  videoIsHls = false,
  queue,
  canControlQueue = false,
  onPlayNext,
  onRemoveFromQueue,
  syncStatus,
  syncDriftSec = null,
  syncPendingStart = false,
  onGuestSync,
  className,
  fullscreenChatToasts,
  onFullscreenChatToastsChange,
  guestControlsEnabled,
  onGuestControlsChange,
  guestVideoControlEnabled,
  onGuestVideoControlChange,
  fileUploadEnabled,
  onFileUploadChange,
  gifLibraryEnabled,
  onGifLibraryChange,
  onExitToHome,
  onBrowseCatalog,
  onPasteLink,
  onCloseRoom,
  closingRoom = false,
}: RoomInfoProps) {
  const [tab, setTab] = useState<PanelTab>("info");
  const [membersOpen, setMembersOpen] = useState(isHost);
  const [linkCopied, setLinkCopied] = useState(false);
  const [codeCopied, setCodeCopied] = useState(false);
  const [sawFirstVideo, setSawFirstVideo] = useState(hasVideo);
  const [playingNext, setPlayingNext] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const [giphyKey, setGiphyKey] = useState("");
  const [gifKeyHint, setGifKeyHint] = useState(false);

  useEffect(() => {
    setGiphyKey(getStoredGiphyKey());
  }, []);

  useEffect(() => {
    if (gifLibraryEnabled) setGifKeyHint(false);
  }, [gifLibraryEnabled]);

  useEffect(() => {
    if (hasVideo && !sawFirstVideo) {
      setSawFirstVideo(true);
      setTab("activity");
    }
  }, [hasVideo, sawFirstVideo]);

  useEffect(() => {
    if (!confirmClose || closingRoom) return;
    const timer = window.setTimeout(() => setConfirmClose(false), 8000);
    return () => window.clearTimeout(timer);
  }, [confirmClose, closingRoom]);

  const copyCode = () => {
    void navigator.clipboard.writeText(joinCode).then(() => {
      setCodeCopied(true);
      window.setTimeout(() => setCodeCopied(false), 2000);
    });
  };

  const copyLink = () => {
    if (!shareUrl) return;
    void navigator.clipboard.writeText(shareUrl).then(() => {
      setLinkCopied(true);
      window.setTimeout(() => setLinkCopied(false), 2000);
    });
  };

  const showActivityTab = hasVideo;

  const upcoming =
    queue.length === 0
      ? derivePartyUpcomingEpisode(videoEmbedUrl, videoFilename, videoIsEmbed)
      : null;
  const canPlayNext = queue.length > 0 || !!upcoming;

  const handlePlayNext = () => {
    if (!onPlayNext || playingNext || !canPlayNext) return;
    setPlayingNext(true);
    void Promise.resolve(onPlayNext()).finally(() => {
      window.setTimeout(() => setPlayingNext(false), 600);
    });
  };

  const nowPlayingUrl = videoEmbedUrl;
  const nowPlayingThumb = queueThumbnailUrl(nowPlayingUrl, videoIsEmbed);
  const nowPlayingKind = queueSourceKind(
    nowPlayingUrl,
    videoIsEmbed,
    videoIsHls
  );

  return (
    <div
      className={`flex h-full max-h-full min-h-0 flex-col overflow-hidden cyber-panel-dark ${className ?? ""}`}
    >
      <div className="relative z-10 flex shrink-0 items-center justify-between gap-2 cyber-panel-header">
        <div className="flex min-w-0 items-center gap-2.5">
          <AppLogo variant="icon" size={28} className="shrink-0" />
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span className={`h-2 w-2 rounded-full ${SYNC_DOT[syncStatus]}`} />
          <span className="text-sm font-medium text-gray-200">
            {formatSyncLabel(syncStatus, syncDriftSec, syncPendingStart)}
          </span>
          {!isHost &&
            onGuestSync &&
            syncDriftSec != null &&
            syncDriftSec >= GUEST_SYNC_TOLERANCE_SEC &&
            syncStatus !== "correcting" && (
              <button
                type="button"
                onClick={onGuestSync}
                className="rounded-md bg-accent/15 px-2 py-0.5 text-xs font-medium text-accent transition-colors hover:bg-accent/25"
              >
                Sync
              </button>
            )}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain p-4">
        {tab === "info" ? (
          <div className="space-y-4">
            {hasVideo && (onBrowseCatalog || onPasteLink) && (
              <PartySourceChoices
                onCatalog={onBrowseCatalog}
                onPasteLink={onPasteLink}
              />
            )}

            <div className="space-y-3">
              <button
                type="button"
                onClick={copyCode}
                title="Click to copy the code"
                className="w-full rounded-lg transition-colors hover:bg-surface-overlay/60"
              >
                <JoinCodeDisplay code={joinCode} />
                <p className="mt-1.5 text-center text-xs text-gray-500">
                  {codeCopied ? "Code copied!" : "Click to copy the code"}
                </p>
              </button>

              {isHost && shareUrl && (
                <>
                  <div className="relative">
                    <div className="absolute inset-0 flex items-center">
                      <div className="w-full border-t border-surface-overlay" />
                    </div>
                    <div className="relative flex justify-center text-sm">
                      <span className="bg-surface-raised px-3 text-gray-500">or</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={copyLink}
                    className="cyber-btn w-full py-2.5"
                  >
                    {linkCopied ? "Link copied!" : "Copy link"}
                  </button>
                </>
              )}
            </div>

            <dl className="space-y-2 text-sm">
              <div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setMembersOpen((open) => !open)}
                    className="flex min-w-0 flex-1 items-center justify-between rounded-lg py-1 text-left hover:bg-surface-overlay/60"
                  >
                    <dt className="text-gray-500">Connected</dt>
                    <dd className="flex items-center gap-1.5 text-gray-300">
                      <span>{memberCount}</span>
                      <span
                        className={`text-xs text-gray-500 transition-transform ${membersOpen ? "rotate-180" : ""}`}
                        aria-hidden
                      >
                        ▼
                      </span>
                    </dd>
                  </button>
                  {!isHost && onGuestSync && (
                    <button
                      type="button"
                      onClick={onGuestSync}
                      disabled={syncStatus === "correcting" || syncPendingStart}
                      title="Match your playback to the host"
                      className="shrink-0 rounded-md border border-accent/35 bg-accent/15 px-2.5 py-1 text-xs font-semibold text-accent transition-colors hover:bg-accent/25 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      {syncStatus === "correcting" ? "Syncing…" : "Sync"}
                    </button>
                  )}
                </div>
                {membersOpen && (
                  <ul className="mt-1 space-y-1 rounded-lg bg-surface-overlay p-2">
                    {members.length === 0 ? (
                      <li className="px-1 py-0.5 text-xs text-gray-500">No one in the room</li>
                    ) : (
                      members.map((member) => (
                        <li
                          key={member.client_id}
                          className="flex items-center justify-between gap-2 rounded-md px-1 py-0.5"
                        >
                          <span className="flex min-w-0 flex-1 items-center gap-2">
                            <span className="min-w-0 truncate text-gray-200">
                              {member.username}
                              {member.is_host && (
                                <span className="ml-1 text-xs text-accent">(host)</span>
                              )}
                              {member.client_id === selfClientId && (
                                <span className="ml-1 text-xs text-gray-500">(you)</span>
                              )}
                            </span>
                            {isHost &&
                              !member.is_host &&
                              member.sync_drift_ms != null && (
                                <span
                                  className={`shrink-0 font-mono text-xs ${driftMsColorClass(member.sync_drift_ms)}`}
                                  title="Sync offset from host"
                                >
                                  {formatDriftMs(member.sync_drift_ms)}
                                </span>
                              )}
                          </span>
                          {isHost &&
                            onKick &&
                            member.client_id !== selfClientId &&
                            !member.is_host && (
                              <button
                                type="button"
                                onClick={() => onKick(member.client_id)}
                                className="shrink-0 rounded-md bg-red-500/15 px-2 py-0.5 text-xs font-medium text-red-400 hover:bg-red-500/25"
                              >
                                Kick
                              </button>
                            )}
                        </li>
                      ))
                    )}
                  </ul>
                )}
              </div>
            </dl>

            <RoomExitActions
              isHost={isHost}
              onExitToHome={onExitToHome}
              onCloseRoom={onCloseRoom}
              closingRoom={closingRoom}
              confirmClose={confirmClose}
              setConfirmClose={setConfirmClose}
            />
          </div>
        ) : tab === "activity" ? (
          <div className="space-y-4">
            <div>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">
                Now playing
              </h3>
              {videoFilename ? (
                <QueuePreviewCard
                  title={videoFilename}
                  subtitle={`Live · ${queueSourceLabel(nowPlayingKind)}`}
                  thumbnailUrl={nowPlayingThumb}
                  sourceKind={nowPlayingKind}
                  highlight
                />
              ) : (
                <p className="text-sm text-gray-500">No video playing</p>
              )}
            </div>

            {canControlQueue && (
              <button
                type="button"
                onClick={handlePlayNext}
                disabled={!canPlayNext || playingNext}
                className="cyber-btn flex w-full items-center justify-center gap-2 py-2.5 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <SkipNextIcon />
                {playingNext ? "Switching..." : "Play next"}
              </button>
            )}

            <div>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">
                Queue ({queue.length})
              </h3>
              {queue.length === 0 ? (
                upcoming ? (
                  <div className="space-y-2">
                    <QueuePreviewCard
                      title={upcoming.title}
                      subtitle={`Upcoming · S${upcoming.season}E${upcoming.episode}`}
                      thumbnailUrl={queueThumbnailUrl(
                        upcoming.embedUrl,
                        true
                      )}
                      sourceKind="embed"
                      compact
                      faded
                    />
                    <p className="px-0.5 text-[11px] text-gray-600">
                      Next episode auto-suggested because the queue is empty.
                    </p>
                  </div>
                ) : (
                  <p className="rounded-lg bg-surface-overlay px-3 py-2.5 text-sm text-gray-500">
                    The queue is empty. New links are added here when a video is already playing.
                  </p>
                )
              ) : (
                <ol className="space-y-2">
                  {queue.map((item, index) => (
                    <li key={item.id} className="relative">
                      <QueuePreviewCard
                        title={item.title}
                        subtitle={
                          item.added_by
                            ? `#${index + 1}${index === 0 ? " · Next" : ""} · ${item.added_by}`
                            : `#${index + 1}${index === 0 ? " · Next" : ""}`
                        }
                        thumbnailUrl={queueThumbnailUrl(
                          item.video_remote_url,
                          item.is_embed
                        )}
                        sourceKind={queueSourceKind(
                          item.video_remote_url,
                          item.is_embed,
                          item.is_hls
                        )}
                        compact
                        action={
                          canControlQueue && onRemoveFromQueue ? (
                            <button
                              type="button"
                              onClick={() => onRemoveFromQueue(item.id)}
                              title="Remove from queue"
                              aria-label={`Remove ${item.title} from queue`}
                              className="shrink-0 rounded-md bg-red-500/15 px-2 py-1 text-xs font-medium text-red-400 hover:bg-red-500/25"
                            >
                              Remove
                            </button>
                          ) : undefined
                        }
                      />
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            <SettingsToggle
              label="Show chat in fullscreen"
              description="Applies to everyone in the room."
              checked={fullscreenChatToasts}
              onChange={onFullscreenChatToastsChange}
              disabled={!isHost}
            />
            <SettingsToggle
              label="Guests can control playback"
              description="Pause, play, and seek for everyone."
              checked={guestControlsEnabled}
              onChange={(enabled) => onGuestControlsChange?.(enabled)}
              disabled={!isHost}
            />
            <SettingsToggle
              label="Guests can choose video"
              description="Guests can change what is playing."
              checked={guestVideoControlEnabled}
              onChange={(enabled) => onGuestVideoControlChange?.(enabled)}
              disabled={!isHost}
            />
            <SettingsToggle
              label="Allow file upload"
              description="Show upload tab when choosing video."
              checked={fileUploadEnabled}
              onChange={onFileUploadChange}
              disabled={!isHost}
            />
            <SettingsToggle
              label="Share GIF library"
              description="Only you need a Giphy API key. Guests can send GIFs until you turn this off or leave."
              checked={gifLibraryEnabled}
              onChange={(enabled) => {
                if (!isHost) return;
                if (enabled) {
                  const key = (giphyKey || getStoredGiphyKey()).trim();
                  if (!key) {
                    setGifKeyHint(true);
                    return;
                  }
                  setGifKeyHint(false);
                  onGifLibraryChange?.(true);
                  return;
                }
                setGifKeyHint(false);
                onGifLibraryChange?.(false);
              }}
              disabled={!isHost}
            />
            {isHost && (gifLibraryEnabled || gifKeyHint) && (
              <GiphySetup
                value={giphyKey}
                onChange={(key) => {
                  setGiphyKey(key);
                  // Refresh shared key on server only after it is already on.
                  if (key.trim() && gifLibraryEnabled) {
                    onGifLibraryChange?.(true);
                  }
                }}
                compact
              />
            )}
            {gifKeyHint && isHost && (
              <div className="space-y-2">
                <p className="text-xs text-amber-400">
                  Add your Giphy API key, then share it with the room.
                </p>
                <button
                  type="button"
                  disabled={!giphyKey.trim()}
                  onClick={() => {
                    if (!giphyKey.trim()) return;
                    setGifKeyHint(false);
                    onGifLibraryChange?.(true);
                  }}
                  className="w-full rounded-lg bg-accent py-2 text-sm font-semibold text-white hover:bg-accent-hover disabled:opacity-40"
                >
                  Share GIF library
                </button>
              </div>
            )}
            {!isHost && gifLibraryEnabled && (
              <p className="text-xs text-gray-500">
                Host shared the GIF library. You do not need your own API key.
              </p>
            )}
            {!isHost && (
              <p className="pt-1 text-xs text-gray-500">
                Only the host can change room settings.
              </p>
            )}

            <RoomExitActions
              isHost={isHost}
              onExitToHome={onExitToHome}
              onCloseRoom={onCloseRoom}
              closingRoom={closingRoom}
              confirmClose={confirmClose}
              setConfirmClose={setConfirmClose}
            />
          </div>
        )}
      </div>

      <div className="relative z-10 flex shrink-0 border-t border-accent/20 bg-surface-raised p-2">
        <div className="flex w-full border border-accent/20 bg-surface-overlay p-0.5">
          <PanelTabButton
            active={tab === "info"}
            label="Info"
            onClick={() => setTab("info")}
          />
          {showActivityTab && (
            <PanelTabButton
              active={tab === "activity"}
              label="Activity"
              onClick={() => setTab("activity")}
            />
          )}
          <PanelTabButton
            active={tab === "settings"}
            label="Settings"
            onClick={() => setTab("settings")}
          />
        </div>
      </div>
    </div>
  );
}

function RoomExitActions({
  isHost,
  onExitToHome,
  onCloseRoom,
  closingRoom,
  confirmClose,
  setConfirmClose,
}: {
  isHost: boolean;
  onExitToHome?: () => void;
  onCloseRoom?: () => void;
  closingRoom: boolean;
  confirmClose: boolean;
  setConfirmClose: (value: boolean) => void;
}) {
  const showLeave = Boolean(onExitToHome) && !isHost;
  const showClose = isHost && Boolean(onCloseRoom);
  if (!showLeave && !showClose) return null;

  return (
    <div className="space-y-3 border-t border-accent/20 pt-4">
      {showLeave && (
        <button
          type="button"
          onClick={onExitToHome}
          className="w-full rounded-lg border border-accent/25 bg-surface-overlay py-2.5 text-sm font-semibold text-gray-200 transition-colors hover:border-accent/45 hover:bg-accent/10 hover:text-white"
        >
          Leave party
        </button>
      )}

      {showClose && (
        <div>
          {confirmClose ? (
            <div className="space-y-2">
              <p className="text-center text-xs text-gray-400">
                Close the room for all participants and stop the ngrok tunnel?
              </p>
              <button
                type="button"
                onClick={onCloseRoom}
                disabled={closingRoom}
                className="w-full rounded-lg bg-red-600 py-2.5 text-sm font-semibold text-white hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {closingRoom ? "Closing room..." : "Yes, close room"}
              </button>
              <button
                type="button"
                onClick={() => setConfirmClose(false)}
                disabled={closingRoom}
                className="w-full rounded-lg border border-accent/25 bg-surface-overlay py-2 text-sm text-gray-300 transition-colors hover:border-accent/45 hover:bg-accent/10 disabled:opacity-50"
              >
                Cancel
              </button>
            </div>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setConfirmClose(true)}
                className="w-full rounded-lg bg-red-600 py-2.5 text-sm font-semibold text-white hover:bg-red-500"
              >
                Close room
              </button>
              <p className="mt-2 text-center text-xs text-gray-500">
                Ends the room and ngrok tunnel for all participants.
              </p>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function PanelTabButton({
  active,
  label,
  onClick,
}: {
  active: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex-1 px-2.5 py-1.5 font-display text-[10px] font-bold uppercase tracking-wider transition-colors sm:px-3 sm:text-[11px] ${
        active
          ? "bg-accent text-white shadow-cyber-glow"
          : "text-gray-400 hover:text-accent-glow"
      }`}
    >
      {label}
    </button>
  );
}

function QueuePreviewCard({
  title,
  subtitle,
  thumbnailUrl,
  sourceKind,
  highlight = false,
  compact = false,
  faded = false,
  action,
}: {
  title: string;
  subtitle: string;
  thumbnailUrl: string | null;
  sourceKind: ReturnType<typeof queueSourceKind>;
  highlight?: boolean;
  compact?: boolean;
  faded?: boolean;
  action?: ReactNode;
}) {
  const shellClass = highlight
    ? "border border-accent/30 bg-accent/10"
    : faded
      ? "border border-dashed border-white/10 bg-surface-overlay/40"
      : "bg-surface-overlay";

  return (
    <div
      className={`flex gap-2.5 rounded-lg p-2 ${shellClass} ${compact ? "p-1.5" : ""} ${
        faded ? "opacity-45" : ""
      }`}
    >
      <div
        className={`relative shrink-0 overflow-hidden rounded-md bg-black/40 ${
          compact ? "h-10 w-[4.5rem]" : "h-14 w-24"
        }`}
      >
        {thumbnailUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={thumbnailUrl}
            alt=""
            className="h-full w-full object-cover"
          />
        ) : (
          <QueuePlaceholderIcon kind={sourceKind} compact={compact} />
        )}
      </div>
      <div className="min-w-0 flex-1 self-center">
        <p
          className={`truncate font-medium ${faded ? "text-gray-300" : "text-white"} ${
            compact ? "text-xs" : "text-sm"
          }`}
        >
          {title}
        </p>
        <p className={`truncate text-gray-500 ${compact ? "text-[10px]" : "text-xs"}`}>
          {subtitle}
        </p>
      </div>
      {action && <div className="flex shrink-0 items-center self-center">{action}</div>}
    </div>
  );
}

function QueuePlaceholderIcon({
  kind,
  compact,
}: {
  kind: ReturnType<typeof queueSourceKind>;
  compact?: boolean;
}) {
  const iconClass = compact ? "h-4 w-4" : "h-5 w-5";
  return (
    <div className="flex h-full w-full items-center justify-center text-gray-500">
      {kind === "youtube" || kind === "embed" ? (
        <svg viewBox="0 0 24 24" fill="currentColor" className={iconClass}>
          <path d="M21.6 7.2a2.5 2.5 0 0 0-1.8-1.8C17.9 5 12 5 12 5s-5.9 0-7.8.4A2.5 2.5 0 0 0 2.4 7.2 26 26 0 0 0 2 12a26 26 0 0 0 .4 4.8 2.5 2.5 0 0 0 1.8 1.8C6.1 19 12 19 12 19s5.9 0 7.8-.4a2.5 2.5 0 0 0 1.8-1.8A26 26 0 0 0 22 12a26 26 0 0 0-.4-4.8zM10 15.5v-7l6 3.5-6 3.5z" />
        </svg>
      ) : kind === "hls" ? (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" className={iconClass}>
          <circle cx="12" cy="12" r="8" />
          <path strokeLinecap="round" d="M4 12h16" />
        </svg>
      ) : (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" className={iconClass}>
          <rect x="4" y="6" width="16" height="12" rx="2" />
          <path strokeLinecap="round" d="M10 9.5v5l4-2.5-4-2.5z" />
        </svg>
      )}
    </div>
  );
}

function SkipNextIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className="h-4 w-4" aria-hidden>
      <path d="M6 18l8.5-6L6 6v12zm2.5-6L6 6v12l2.5-6zm3.5 6h2V6h-2v12z" />
    </svg>
  );
}

"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

import { PartySourceChoices } from "@/components/PartySourceChoices";
import { resolveVideoLink, setVideoUrl, uploadVideo } from "@/lib/api";
import {
  canUsePartyShareSurface,
  tryParseActiveStreamInput,
} from "@/lib/plugins";
import { parseYouTubeInput, youTubeTitle } from "@/lib/youtube";
import { VIDEO_ACCEPT } from "@/lib/video-formats";
import { storeVideoPageUrl } from "@/lib/videoQualities";
import type { VideoQualityOption } from "@/types";

type SourceMode = "file" | "link";

function SourceIcon({ children }: { children: ReactNode }) {
  return <span className="text-gray-300">{children}</span>;
}

function YoutubeIcon() {
  return (
    <SourceIcon>
      <svg viewBox="0 0 24 24" fill="currentColor" className="h-3.5 w-3.5">
        <path d="M21.6 7.2a2.5 2.5 0 0 0-1.8-1.8C17.9 5 12 5 12 5s-5.9 0-7.8.4A2.5 2.5 0 0 0 2.4 7.2 26 26 0 0 0 2 12a26 26 0 0 0 .4 4.8 2.5 2.5 0 0 0 1.8 1.8C6.1 19 12 19 12 19s5.9 0 7.8-.4a2.5 2.5 0 0 0 1.8-1.8A26 26 0 0 0 22 12a26 26 0 0 0-.4-4.8zM10 15.5v-7l6 3.5-6 3.5z" />
      </svg>
    </SourceIcon>
  );
}

function HlsIcon() {
  return (
    <SourceIcon>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" className="h-3.5 w-3.5">
        <path strokeLinecap="round" d="M4 12h1M8 12h2M13 12h3M19 12h1" />
        <circle cx="12" cy="12" r="8" />
      </svg>
    </SourceIcon>
  );
}

function LinkIcon() {
  return (
    <SourceIcon>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" className="h-3.5 w-3.5">
        <path strokeLinecap="round" strokeLinejoin="round" d="M10 14a4 4 0 0 1 0-5.7l1.3-1.3a4 4 0 0 1 5.7 5.7l-1 1M14 10a4 4 0 0 1 0 5.7l-1.3 1.3a4 4 0 0 1-5.7-5.7l1-1" />
      </svg>
    </SourceIcon>
  );
}

function UploadIcon() {
  return (
    <SourceIcon>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" className="h-3.5 w-3.5">
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 16V4m0 0l-4 4m4-4 4 4M4 20h16" />
      </svg>
    </SourceIcon>
  );
}

const SUPPORTED_SOURCES = [
  { id: "youtube", label: "YouTube", hint: "YouTube link", icon: YoutubeIcon },
  { id: "hls", label: "HLS", hint: "Live stream", icon: HlsIcon },
  { id: "link", label: "Link", hint: "Direct video URL", icon: LinkIcon },
  { id: "file", label: "Upload", hint: "Local file", icon: UploadIcon, requiresUpload: true },
] as const;

function VideoSourceHelp({
  isOverlay,
  fileUploadEnabled,
  centered = false,
}: {
  isOverlay: boolean;
  fileUploadEnabled: boolean;
  centered?: boolean;
}) {
  const chipClass = isOverlay
    ? "bg-white/10 text-gray-200"
    : "bg-surface-overlay text-gray-300";
  const textClass = isOverlay ? "text-gray-400" : "text-gray-500";

  const sources = SUPPORTED_SOURCES.filter((source) => {
    if ("requiresUpload" in source && source.requiresUpload && !fileUploadEnabled) {
      return false;
    }
    return true;
  });

  return (
    <div className={`space-y-2 ${centered ? "text-center" : ""}`}>
      <div
        className={`flex flex-wrap gap-1.5 ${centered ? "justify-center" : ""}`}
        aria-label="Supported sources"
      >
        {sources.map((source) => {
          const Icon = source.icon;
          return (
            <span
              key={source.id}
              title={source.hint}
              className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs ${chipClass}`}
            >
              <Icon />
              {source.label}
            </span>
          );
        })}
      </div>
      <p className={`text-xs ${textClass}`}>
        Paste a YouTube, HLS, or direct video URL
      </p>
    </div>
  );
}

interface VideoSourceProps {
  roomId: string;
  code: string;
  hostKey?: string;
  username?: string;
  hasVideo?: boolean;
  fileUploadEnabled?: boolean;
  variant?: "panel" | "overlay";
  className?: string;
  onVideoSet: (
    filename: string,
    isHls?: boolean,
    hlsUrl?: string,
    isEmbed?: boolean,
    embedUrl?: string,
    qualities?: VideoQualityOption[]
  ) => void;
  onQueued?: (title: string, position: number) => void;
  onBrowseCatalog?: () => void;
  /** When true, an active stream extension may parse catalog-style paste input. */
  allowStreamEmbeds?: boolean;
  /** Increment to jump straight into the paste-link / upload form. */
  openManualEntryKey?: number;
}

function resolvingHint(url: string): string {
  const lower = url.toLowerCase();
  if (lower.includes("tiktok")) {
    return "Fetching from TikTok...";
  }
  if (lower.includes("vimeo")) {
    return "Fetching from Vimeo...";
  }
  return "Scanning the page for video...";
}

export function VideoSource({
  roomId,
  code,
  hostKey,
  username,
  hasVideo = false,
  fileUploadEnabled = false,
  variant = "panel",
  className,
  onVideoSet,
  onQueued,
  onBrowseCatalog,
  allowStreamEmbeds: allowStreamEmbedsProp,
  openManualEntryKey = 0,
}: VideoSourceProps) {
  const allowStreamEmbeds =
    allowStreamEmbedsProp ?? canUsePartyShareSurface();
  const [queuedNotice, setQueuedNotice] = useState<string | null>(null);
  const [mode, setMode] = useState<SourceMode>("link");
  /** When catalog is available: show two equal choices first. */
  const [entry, setEntry] = useState<"choose" | "manual">(
    onBrowseCatalog ? "choose" : "manual"
  );

  useEffect(() => {
    if (!onBrowseCatalog) setEntry("manual");
  }, [onBrowseCatalog]);

  useEffect(() => {
    if (!openManualEntryKey) return;
    setMode("link");
    setEntry("manual");
  }, [openManualEntryKey]);

  useEffect(() => {
    if (!fileUploadEnabled && mode === "file") {
      setMode("link");
    }
  }, [fileUploadEnabled, mode]);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [pageUrl, setPageUrl] = useState("");
  const [resolving, setResolving] = useState(false);
  const resolveAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      resolveAbortRef.current?.abort();
    };
  }, []);
  const [preview, setPreview] = useState<{
    videoUrl: string;
    title: string;
    isHls: boolean;
    isEmbed: boolean;
    source: string;
    qualities: VideoQualityOption[];
  } | null>(null);

  const sourceLabel = (source: string) => {
    switch (source) {
      case "stream":
        return "Stream embed";
      case "youtube":
        return "YouTube embed";
      case "tiktok":
        return "TikTok embed";
      case "iframe":
        return "Iframe-embed";
      case "video_tag":
        return "Video-tag";
      case "source_tag":
        return "Source-tag";
      case "meta":
        return "Meta-tag";
      case "link":
        return "Video link";
      default:
        return "Web page";
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setProgress(0);
    setError(null);
    try {
      const result = await uploadVideo(roomId, code, file, setProgress, hostKey);
      if (result.queued) {
        onQueued?.(result.filename, result.queue_position ?? 0);
        setQueuedNotice(`"${result.filename}" added to the queue`);
        window.setTimeout(() => setQueuedNotice(null), 4000);
      } else {
        onVideoSet(result.filename, false);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
      setProgress(0);
      e.target.value = "";
    }
  };

  const previewEmbed = (
    rawInput: string,
    videoUrl: string,
    title: string,
    source: string
  ) => {
    setError(null);
    setPreview({
      videoUrl,
      title,
      isHls: false,
      isEmbed: true,
      source,
      qualities: [],
    });
    setPageUrl(rawInput.trim());
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData("text");
    const youtubeUrl = parseYouTubeInput(pasted);
    if (youtubeUrl) {
      e.preventDefault();
      previewEmbed(pasted, youtubeUrl, youTubeTitle(pasted), "youtube");
      return;
    }
    if (!allowStreamEmbeds) return;
    e.preventDefault();
    void tryParseActiveStreamInput(pasted).then((source) => {
      if (!source?.url) {
        // Not handled — leave the pasted text in the field for normal resolve.
        setPageUrl(pasted.trim());
        return;
      }
      previewEmbed(
        pasted,
        source.url,
        source.title || "Stream",
        source.providerId || "stream"
      );
    });
  };

  const handleCancelResolve = () => {
    resolveAbortRef.current?.abort();
    resolveAbortRef.current = null;
    setResolving(false);
    setError(null);
  };

  const handleResolve = async () => {
    const url = pageUrl.trim();
    if (!url) return;

    const youtubeUrl = parseYouTubeInput(url);
    if (youtubeUrl) {
      previewEmbed(url, youtubeUrl, youTubeTitle(url), "youtube");
      return;
    }

    if (allowStreamEmbeds) {
      const stream = await tryParseActiveStreamInput(url);
      if (stream?.url) {
        previewEmbed(
          url,
          stream.url,
          stream.title || "Stream",
          stream.providerId || "stream"
        );
        return;
      }
    }

    resolveAbortRef.current?.abort();
    const controller = new AbortController();
    resolveAbortRef.current = controller;

    setResolving(true);
    setError(null);
    setPreview(null);
    try {
      storeVideoPageUrl(roomId, url);
      const result = await resolveVideoLink(roomId, code, url, controller.signal);
      if (controller.signal.aborted) return;
      setPreview({
        videoUrl: result.video_url,
        title: result.title,
        isHls: result.is_hls,
        isEmbed: result.is_embed,
        source: result.source,
        qualities: result.qualities ?? [],
      });
    } catch (err) {
      if (controller.signal.aborted) return;
      setError(err instanceof Error ? err.message : "Could not find video");
    } finally {
      if (resolveAbortRef.current === controller) {
        resolveAbortRef.current = null;
      }
      if (!controller.signal.aborted) {
        setResolving(false);
      }
    }
  };

  const handleConfirmLink = async () => {
    if (!preview) return;
    setUploading(true);
    setError(null);
    try {
      const result = await setVideoUrl(
        roomId,
        code,
        preview.videoUrl,
        preview.title,
        preview.isHls,
        preview.isEmbed,
        hostKey,
        preview.qualities,
        username
      );
      storeVideoPageUrl(roomId, pageUrl);
      if (result.queued) {
        onQueued?.(preview.title, result.queue_position ?? 0);
        setQueuedNotice(`"${preview.title}" added to the queue`);
        window.setTimeout(() => setQueuedNotice(null), 4000);
      } else {
        onVideoSet(
          result.filename,
          preview.isHls,
          preview.isHls ? preview.videoUrl : undefined,
          preview.isEmbed,
          preview.isEmbed ? preview.videoUrl : undefined,
          preview.qualities
        );
      }
      setPreview(null);
      setPageUrl("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not use video");
    } finally {
      setUploading(false);
    }
  };

  const isOverlay = variant === "overlay";

  const shellClass = isOverlay
    ? "party-video-empty-panel flex max-h-full w-full flex-col gap-3 overflow-y-auto border border-accent/30 bg-surface-raised/95 p-4 shadow-cyber-glow backdrop-blur-md"
    : `flex h-full min-h-0 flex-col gap-3 overflow-y-auto cyber-panel-dark p-4 ${className ?? ""}`;

  const tabClass = isOverlay
    ? "flex rounded-lg bg-white/10 p-1"
    : "flex rounded-lg bg-surface-overlay p-1";

  const inputClass = isOverlay
    ? "mt-2 w-full rounded-lg bg-white/10 px-3 py-2 text-sm text-white outline-none placeholder:text-gray-500 focus:ring-2 focus:ring-accent"
    : "mt-2 w-full rounded-lg bg-surface-overlay px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-accent";

  return (
    <div
      id="party-video-source"
      className={shellClass}
      onClick={(e) => e.stopPropagation()}
    >
      {isOverlay && (
        <div className="space-y-2">
          <p className="text-center font-display text-sm font-bold uppercase tracking-wider text-accent-glow">
            Choose video
          </p>
          {entry === "choose" ? (
            <p className="text-center text-xs text-gray-400">
              Pick a path to start or add to the queue
            </p>
          ) : (
            <VideoSourceHelp
              isOverlay
              fileUploadEnabled={fileUploadEnabled}
              centered
            />
          )}
        </div>
      )}

      {onBrowseCatalog && entry === "choose" ? (
        <PartySourceChoices
          onCatalog={onBrowseCatalog}
          onPasteLink={() => {
            setMode("link");
            setEntry("manual");
          }}
          showUpload={fileUploadEnabled}
          onUpload={
            fileUploadEnabled
              ? () => {
                  setMode("file");
                  setEntry("manual");
                }
              : undefined
          }
        />
      ) : null}

      {entry === "manual" && (
        <>
          {onBrowseCatalog && (
            <button
              type="button"
              onClick={() => {
                setPreview(null);
                setError(null);
                setEntry("choose");
              }}
              className="cyber-btn-ghost self-start"
            >
              ← Both options
            </button>
          )}

      {fileUploadEnabled ? (
        <div className={tabClass}>
          <button
            type="button"
            onClick={() => setMode("link")}
            className={`flex-1 rounded-md py-2 text-sm font-medium transition-colors ${
              mode === "link"
                ? "bg-accent text-white"
                : "text-gray-400 hover:text-gray-200"
            }`}
          >
            Paste link
          </button>
          <button
            type="button"
            onClick={() => setMode("file")}
            className={`flex-1 rounded-md py-2 text-sm font-medium transition-colors ${
              mode === "file"
                ? "bg-accent text-white"
                : "text-gray-400 hover:text-gray-200"
            }`}
          >
            Upload file
          </button>
        </div>
      ) : null}

      {!fileUploadEnabled || mode === "link" ? (
        <div className="space-y-3">
          <label className="block text-sm font-medium text-gray-300">
            Video link
            <input
              type="text"
              value={pageUrl}
              onChange={(e) => setPageUrl(e.target.value)}
              onPaste={handlePaste}
              placeholder="YouTube, HLS, or direct video URL..."
              disabled={resolving || uploading}
              className={inputClass}
            />
          </label>
          {!isOverlay && (
            <VideoSourceHelp
              isOverlay={false}
              fileUploadEnabled={fileUploadEnabled}
            />
          )}
          {resolving ? (
            isOverlay ? (
              <div className="flex flex-col items-center gap-3 py-6">
                <div
                  className="h-9 w-9 animate-spin rounded-full border-2 border-white/20 border-t-accent"
                  role="status"
                  aria-label="Searching for video"
                />
                <p className="text-sm font-medium text-white">Searching for video...</p>
                <p className="max-w-xs text-center text-xs text-gray-400">
                  {resolvingHint(pageUrl)}
                </p>
                <button
                  type="button"
                  onClick={handleCancelResolve}
                  className="mt-1 rounded-lg px-4 py-2 text-sm text-gray-400 transition-colors hover:bg-white/10 hover:text-gray-200"
                >
                  Cancel search
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                <div
                  className="flex items-center gap-2.5 rounded-lg bg-surface-overlay px-3 py-2.5 text-sm text-gray-400"
                  role="status"
                  aria-label="Searching for video"
                >
                  <div className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-gray-600 border-t-accent" />
                  <span className="min-w-0 flex-1 truncate">
                    Searching for video...
                    {pageUrl ? ` (${resolvingHint(pageUrl)})` : ""}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleCancelResolve}
                  className="w-full rounded-lg py-2 text-sm text-gray-400 hover:text-gray-200"
                >
                  Cancel search
                </button>
              </div>
            )
          ) : !preview ? (
            <button
              type="button"
              onClick={handleResolve}
              disabled={!pageUrl.trim()}
              className="w-full rounded-lg bg-accent py-2.5 text-sm font-semibold text-white hover:bg-accent-hover disabled:opacity-40"
            >
              Find video
            </button>
          ) : (
            <div
              className={`space-y-2 rounded-lg p-3 ${isOverlay ? "bg-white/10" : "bg-surface-overlay"}`}
            >
              <p className="text-sm font-medium text-white">{preview.title}</p>
              <p className="text-xs text-gray-500">
                Found via {sourceLabel(preview.source)}
                {preview.isEmbed
                  ? " · Synchronized embed"
                  : preview.isHls
                    ? " · HLS stream"
                    : " · Direct video"}
                {preview.qualities.length > 1 &&
                  ` · ${preview.qualities[0].label}–${preview.qualities[preview.qualities.length - 1].label}`}
              </p>
              <button
                type="button"
                onClick={handleConfirmLink}
                disabled={uploading}
                className="w-full rounded-lg bg-accent py-2.5 text-sm font-semibold text-white hover:bg-accent-hover disabled:opacity-40"
              >
                {uploading ? "Activating..." : hasVideo ? "Add to queue" : "Use this video"}
              </button>
              <button
                type="button"
                onClick={() => setPreview(null)}
                className="w-full rounded-lg py-2 text-sm text-gray-400 hover:text-gray-200"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <label className="block text-sm font-medium text-gray-300">
            Choose video
            <input
              type="file"
              accept={VIDEO_ACCEPT}
              onChange={handleFileUpload}
              disabled={uploading}
              className="mt-2 block w-full text-sm text-gray-400 file:mr-4 file:rounded-lg file:border-0 file:bg-accent file:px-4 file:py-2 file:text-sm file:font-medium file:text-white hover:file:bg-accent-hover"
            />
          </label>
          <p className="text-xs text-gray-500">
            MOV, QT, MP4, MKV, WebM, AVI, and more
          </p>
          {uploading && (
            <div className="space-y-1">
              <div className="h-1.5 overflow-hidden rounded-full bg-surface-overlay">
                <div
                  className="h-full bg-accent transition-all duration-300"
                  style={{ width: `${progress}%` }}
                />
              </div>
              <p className="text-sm text-gray-500">Uploader... {progress}%</p>
            </div>
          )}
        </div>
      )}
        </>
      )}

      {queuedNotice && (
        <p className="rounded-lg bg-accent/15 px-3 py-2 text-sm text-accent">
          {queuedNotice}
        </p>
      )}

      {error && <p className="text-sm text-red-400">{error}</p>}
    </div>
  );
}

"use client";

import { CastIcon } from "@/components/PlayerIcons";
import { useRemotePlayback } from "@/hooks/useRemotePlayback";

/**
 * AirPlay / Chromecast control for a real <video> element.
 * Shown whenever the runtime can attempt cast (Tauri/Safari/Chrome).
 */
export function CastButton({
  videoRef,
  mediaUrl = null,
  onActivity,
  /** Keep the control visible even while device discovery is pending. */
  alwaysShow = false,
}: {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  /** Prefer a LAN-reachable absolute URL for Chromecast receivers. */
  mediaUrl?: string | null;
  onActivity?: () => void;
  alwaysShow?: boolean;
}) {
  const cast = useRemotePlayback(videoRef, mediaUrl);

  if (!alwaysShow && !cast.supported) return null;

  const label =
    cast.state === "connected"
      ? "Stop casting / change device"
      : cast.state === "connecting"
        ? "Connecting to cast device…"
        : "Cast to TV (AirPlay / Chromecast)";

  return (
    <button
      type="button"
      aria-label={label}
      title={cast.error || label}
      aria-pressed={cast.casting}
      data-tv-card="1"
      data-oxide="cast"
      tabIndex={0}
      onClick={(e) => {
        e.stopPropagation();
        onActivity?.();
        void cast.prompt();
      }}
      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-all active:scale-95 ${
        cast.casting
          ? "bg-accent/80 text-white"
          : "text-white/90 hover:bg-white/15"
      }`}
    >
      <CastIcon />
    </button>
  );
}

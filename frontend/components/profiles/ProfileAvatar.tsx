"use client";

import { profileInitials } from "@/lib/profiles";

interface ProfileAvatarProps {
  src: string | null | undefined;
  /** Animated Live layer (GIF / video) — shown while `playing` is true. */
  liveSrc?: string | null;
  /** When true, show Live animation (e.g. profile card hover). */
  playing?: boolean;
  name?: string;
  className?: string;
}

function isVideoDataUrl(src: string): boolean {
  return (
    src.startsWith("data:video/") ||
    /\.(mp4|mov|m4v|webm)(\?|$)/i.test(src)
  );
}

function isGifDataUrl(src: string): boolean {
  return src.startsWith("data:image/gif") || /\.gif(\?|$)/i.test(src);
}

/** Renders still, and swaps to Live GIF/video while hovered. */
export function ProfileAvatar({
  src,
  liveSrc,
  playing = false,
  name = "?",
  className,
}: ProfileAvatarProps) {
  if (!src && !liveSrc) {
    const glyph = (
      <span className="oxide-profile-avatar-initials-glyph">
        {profileInitials(name)}
      </span>
    );
    return (
      <span
        className={
          className
            ? `oxide-profile-avatar-initials ${className}`
            : "oxide-profile-avatar-initials"
        }
      >
        {glyph}
      </span>
    );
  }

  const live = liveSrc || (src && isGifDataUrl(src) ? src : null);
  const still = src && !isGifDataUrl(src) ? src : src || live;
  const showLive = Boolean(playing && live);

  return (
    <span className={`oxide-profile-avatar-media${className ? ` ${className}` : ""}`}>
      {still ? (
        showLive ? null : isVideoDataUrl(still) ? (
          <video
            src={still}
            autoPlay
            muted
            loop
            playsInline
            preload="metadata"
            aria-hidden
          />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={still} alt="" decoding="async" />
        )
      ) : null}
      {showLive ? (
        isVideoDataUrl(live!) ? (
          <video
            key={live}
            src={live!}
            autoPlay
            muted
            loop
            playsInline
            preload="auto"
            aria-hidden
          />
        ) : (
          // Remount on play so the GIF restarts like an iPhone Live Photo.
          // eslint-disable-next-line @next/next/no-img-element
          <img key={`${live}-${playing}`} src={live!} alt="" decoding="async" />
        )
      ) : null}
    </span>
  );
}

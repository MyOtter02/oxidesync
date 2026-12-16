"use client";

import { useEffect, useState } from "react";

/** Default chrome mark (classic Oxide). */
const LOGO_ICON_FILE = "oxidelogo.png";
const LOGO_WORDMARK_FILE = "oxidesync-wordmark.png";
/** Native wordmark ratio (1024×604). */
const LOGO_WORDMARK_ASPECT = 1024 / 604;
const WEBOS_STATIC = process.env.NEXT_PUBLIC_WEBOS === "1";

interface AppLogoProps {
  /** Square mark for default chrome; full wordmark for Pastel/sidebar. */
  variant?: "icon" | "full";
  /** Logo height in CSS pixels; width follows the variant aspect. */
  size?: number;
  className?: string;
}

/** Resolve public assets for http(s) and packaged webOS file:// (+ &lt;base href&gt;). */
function resolvePublicAsset(file: string): string {
  if (typeof window === "undefined") {
    // Packaged/static webOS export: avoid leading slash (breaks file://).
    return WEBOS_STATIC ? file : `/${file}`;
  }
  try {
    const root = window.__OXIDE_APP_ROOT__;
    if (root) return `${String(root).replace(/\/?$/, "/")}${file}`;
  } catch {
    /* ignore */
  }
  if (window.location.protocol === "file:" || WEBOS_STATIC) return file;
  return `/${file}`;
}

export function AppLogo({
  variant = "icon",
  size = 64,
  className,
}: AppLogoProps) {
  const height = size;
  const width =
    variant === "full" ? Math.round(size * LOGO_WORDMARK_ASPECT) : size;
  const file = variant === "full" ? LOGO_WORDMARK_FILE : LOGO_ICON_FILE;
  const [src, setSrc] = useState(() => resolvePublicAsset(file));

  useEffect(() => {
    setSrc(resolvePublicAsset(file));
  }, [file]);

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt="Oxide Sync"
      width={width}
      height={height}
      className={`oxide-app-logo object-contain ${className ?? ""}`}
      decoding="async"
      onError={(e) => {
        const el = e.currentTarget;
        if (el.dataset.fallback === "1") return;
        el.dataset.fallback = "1";
        // Last resort: relative to document / <base href>.
        el.src = file;
      }}
    />
  );
}

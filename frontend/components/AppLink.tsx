"use client";

import Link from "next/link";
import type { CSSProperties, MouseEvent, ReactNode } from "react";

import { isDesktopApp } from "@/lib/desktop";
import {
  isWebOsPackaged,
  isWebOsStaticExport,
  webOsNavigate,
  withTvParam,
} from "@/lib/webos";

interface AppLinkProps {
  href: string;
  className?: string;
  title?: string;
  children?: ReactNode;
  style?: CSSProperties;
  tabIndex?: number;
  onClick?: (e: MouseEvent<HTMLAnchorElement>) => void;
  "data-tv-card"?: string;
  "data-tv-nav"?: string;
}

/** Static export (desktop Tauri + webOS) needs full page loads; Next soft-nav breaks. */
function needsHardNav(): boolean {
  return (
    isDesktopApp() ||
    isWebOsPackaged() ||
    isWebOsStaticExport() ||
    process.env.NEXT_PUBLIC_DESKTOP === "1"
  );
}

/** Ensure directory routes keep a trailing slash for static `index.html` hosts. */
function withTrailingSlash(href: string): string {
  try {
    const url = new URL(href, "http://local.invalid");
    const path = url.pathname;
    if (
      path &&
      !path.endsWith("/") &&
      !/\.[a-zA-Z0-9]+$/.test(path.split("/").pop() || "")
    ) {
      url.pathname = `${path}/`;
    }
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return href;
  }
}

/**
 * Next Link in browser/dev; full-page navigation for static export (desktop / webOS).
 * Always preserves ?tv=1 in TV mode.
 */
export function AppLink({
  href,
  className,
  title,
  children,
  style,
  tabIndex,
  onClick,
  "data-tv-card": dataTvCard,
  "data-tv-nav": dataTvNav,
}: AppLinkProps) {
  const resolved = withTrailingSlash(withTvParam(href));
  const tvAttrs = {
    ...(dataTvCard != null ? { "data-tv-card": dataTvCard } : {}),
    ...(dataTvNav != null ? { "data-tv-nav": dataTvNav } : {}),
  };

  if (!needsHardNav()) {
    return (
      <Link
        href={resolved}
        className={className}
        title={title}
        style={style}
        tabIndex={tabIndex}
        onClick={onClick}
        {...tvAttrs}
      >
        {children}
      </Link>
    );
  }

  const handleClick = (e: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(e);
    if (e.defaultPrevented) return;
    e.preventDefault();
    if (isWebOsPackaged()) {
      webOsNavigate(href);
      return;
    }
    window.location.assign(resolved);
  };

  return (
    <a
      href={resolved}
      className={className}
      title={title}
      style={style}
      tabIndex={tabIndex}
      onClick={handleClick}
      {...tvAttrs}
    >
      {children}
    </a>
  );
}

"use client";

import { useEffect } from "react";

import { soloWatchPath, type CatalogMediaType } from "@/lib/catalog";
import { canUseTvMacWatch, tvMacWatchPath } from "@/lib/tvWatch";
import { isWebOsBuild, isWebOsPackaged, resolveWebOsUrl } from "@/lib/webos";

const CONSUMED_KEY = "oxidesync_tv_launch_consumed";

/**
 * When Mac launches OxideSolo via ares-launch -p {media,id,s,e},
 * PalmSystem.launchParams carries those fields. Navigate straight to watch.
 */
function readLaunchParams(raw: unknown): {
  media: CatalogMediaType;
  id: number;
  season: number;
  episode: number;
  t: number;
  contentKind: "anime" | "general" | null;
  server: string | null;
} | null {
  let obj: Record<string, unknown> | null = null;
  if (typeof raw === "string" && raw.trim()) {
    try {
      obj = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      return null;
    }
  } else if (raw && typeof raw === "object") {
    obj = raw as Record<string, unknown>;
  }
  if (!obj) return null;

  const mediaRaw = String(obj.media || "").toLowerCase();
  const media: CatalogMediaType | null =
    mediaRaw === "movie" || mediaRaw === "tv" ? mediaRaw : null;
  const id = Number(obj.id);
  if (!media || !Number.isFinite(id) || id <= 0) return null;

  const contentRaw = String(obj.content || "").toLowerCase();
  const contentKind =
    contentRaw === "anime" || contentRaw === "general" ? contentRaw : null;
  const serverRaw = String(obj.server || "").trim().toLowerCase();
  const server =
    serverRaw && serverRaw !== "auto" && serverRaw !== "null" ? serverRaw : null;

  return {
    media,
    id,
    season: Number(obj.s ?? obj.season ?? 1) || 1,
    episode: Number(obj.e ?? obj.episode ?? 1) || 1,
    t: Number(obj.t ?? 0) || 0,
    contentKind,
    server,
  };
}

function fingerprint(p: {
  media: string;
  id: number;
  season: number;
  episode: number;
  t: number;
  contentKind?: string | null;
  server?: string | null;
}) {
  return `${p.media}|${p.id}|${p.season}|${p.episode}|${Math.floor(p.t || 0)}|${p.contentKind || ""}|${p.server || ""}`;
}

function wasConsumed(fp: string): boolean {
  try {
    return sessionStorage.getItem(CONSUMED_KEY) === fp;
  } catch {
    return false;
  }
}

function markConsumed(fp: string) {
  try {
    sessionStorage.setItem(CONSUMED_KEY, fp);
  } catch {
    /* ignore */
  }
}

function goWatch(
  media: CatalogMediaType,
  id: number,
  season: number,
  episode: number,
  t = 0,
  opts?: {
    contentKind?: "anime" | "general" | null;
    server?: string | null;
  }
) {
  // Prefer Mac /tv/watch (HLS resolve + proxy). Avoids 404 when static
  // /solo/watch is missing from a wiped frontend/out, and matches SoloTvPlayer.
  if (canUseTvMacWatch()) {
    const macPath = tvMacWatchPath(media, id, season, episode, {
      resumeSeconds: t >= 5 ? t : undefined,
      contentKind:
        opts?.contentKind ||
        (opts?.server === "sub" || opts?.server === "dub" ? "anime" : null),
      server: opts?.server,
    });
    const target = isWebOsPackaged() ? resolveWebOsUrl(macPath) : macPath;
    const current = `${window.location.pathname}${window.location.search}`;
    const nextPath = target.replace(/^https?:\/\/[^/]+/i, "");
    // Already on this title — do NOT reload (each reload re-runs Mac resolve
    // and opens another Playwright tab).
    if (
      current === nextPath ||
      (current.startsWith("/tv/watch") &&
        current.includes(`id=${id}`) &&
        current.includes(`media=${media}`))
    ) {
      return;
    }
    window.location.assign(target);
    return;
  }

  // Fallback: packaged UI watch page (play=1 skips the series picker).
  const base = soloWatchPath(media, id, season, episode);
  const join = base.includes("?") ? "&" : "?";
  let path = `${base}${join}play=1`;
  if (t >= 5) path += `&t=${Math.floor(t)}`;
  const target = isWebOsPackaged() ? resolveWebOsUrl(path) : path;
  const current = `${window.location.pathname}${window.location.search}`;
  const nextPath = target.replace(/^https?:\/\/[^/]+/i, "");
  if (
    current === nextPath ||
    current.endsWith(nextPath) ||
    (current.includes(`id=${id}`) && current.includes("play=1"))
  ) {
    return;
  }
  window.location.assign(target);
}

function applyFromPalmSystem(opts?: { force?: boolean }) {
  const palm = (
    window as Window & {
      PalmSystem?: { launchParams?: string };
      webOSSystem?: { launchParams?: string };
    }
  ).PalmSystem;
  const webOS = (
    window as Window & { webOSSystem?: { launchParams?: string } }
  ).webOSSystem;
  const raw = palm?.launchParams || webOS?.launchParams || "";
  const parsed = readLaunchParams(raw);
  if (!parsed) return false;
  const fp = fingerprint(parsed);
  if (!opts?.force && wasConsumed(fp)) return false;
  markConsumed(fp);
  goWatch(parsed.media, parsed.id, parsed.season, parsed.episode, parsed.t, {
    contentKind: parsed.contentKind,
    server: parsed.server,
  });
  return true;
}

/** TV-only: honor Mac “Play on TV” launches. */
function applyFromQuery() {
  try {
    const params = new URLSearchParams(window.location.search);
    const parsed = readLaunchParams({
      media: params.get("media"),
      id: params.get("id"),
      s: params.get("s") ?? params.get("season"),
      e: params.get("e") ?? params.get("episode"),
      t: params.get("t"),
      content: params.get("content"),
      server: params.get("server"),
    });
    if (!parsed) return false;
    // Only auto-play when Mac/boot explicitly asked for it.
    if (params.get("play") !== "1") return false;
    const fp = fingerprint(parsed);
    if (wasConsumed(fp)) return false;
    markConsumed(fp);
    goWatch(parsed.media, parsed.id, parsed.season, parsed.episode, parsed.t, {
      contentKind: parsed.contentKind,
      server: parsed.server,
    });
    return true;
  } catch {
    return false;
  }
}

export function TvLaunchParams() {
  useEffect(() => {
    if (!isWebOsBuild()) return;

    if (applyFromQuery()) return;
    applyFromPalmSystem();

    const onRelaunch = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      const parsed =
        readLaunchParams(detail) ||
        readLaunchParams(
          (window as Window & { PalmSystem?: { launchParams?: string } })
            .PalmSystem?.launchParams
        );
      if (!parsed) return;
      const fp = fingerprint(parsed);
      // Fresh relaunch from Mac — allow even if fingerprint matches prior play.
      markConsumed(fp);
      goWatch(parsed.media, parsed.id, parsed.season, parsed.episode, parsed.t, {
        contentKind: parsed.contentKind,
        server: parsed.server,
      });
    };

    document.addEventListener("webOSRelaunch", onRelaunch as EventListener);
    // Some firmwares expose relaunch on window.
    window.addEventListener("webOSRelaunch", onRelaunch as EventListener);

    // Late PalmSystem injection — still one-shot via consumed fingerprint.
    const t1 = window.setTimeout(() => applyFromPalmSystem(), 250);
    const t2 = window.setTimeout(() => applyFromPalmSystem(), 1200);

    return () => {
      document.removeEventListener(
        "webOSRelaunch",
        onRelaunch as EventListener
      );
      window.removeEventListener("webOSRelaunch", onRelaunch as EventListener);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, []);

  return null;
}

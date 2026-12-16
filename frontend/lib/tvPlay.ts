import type { CatalogMediaType } from "@/lib/catalog";
import { apiUrl } from "@/lib/backend";
import { apiFetch } from "@/lib/ngrok";
import {
  getActivePluginPreferredServer,
  getPreferredPlayPluginForTitle,
  inferTitleContentKind,
  isAnimeFocusedManifest,
} from "@/lib/plugins";
import type { PlayContentKind } from "@/lib/plugins/contentKind";
import type { TitleRef } from "@/lib/plugins/types";
import { getContinueWatching } from "@/lib/soloContinueWatching";
import { clearTvCastSession, setTvCastSession } from "@/lib/tvCastSession";
import {
  fetchTvProxyStatus,
  type TvReadyIssue,
  type TvReadyResult,
} from "@/lib/tvProxy";
import { setTvControlEnabled } from "@/lib/tvRemote";

export interface PlayOnTvResult {
  ok: boolean;
  message: string;
  detail?: string | null;
}

export interface PlayOnTvMeta {
  title?: string;
  poster_url?: string | null;
  contentKind?: PlayContentKind | null;
  pluginId?: string | null;
  /** Explicit Sub/Dub (or CDN server) so cast matches the desktop choice. */
  server?: string | null;
  genres?: TitleRef["genres"];
  originalLanguage?: string | null;
  /** Home TV ares id (`lg-tv`, `lg-tv-2`, …). */
  device?: string | null;
}

export class PlayOnTvError extends Error {
  readonly issue: TvReadyIssue | "play_failed";
  readonly ready?: TvReadyResult;

  constructor(
    message: string,
    issue: TvReadyIssue | "play_failed",
    ready?: TvReadyResult
  ) {
    super(message);
    this.name = "PlayOnTvError";
    this.issue = issue;
    this.ready = ready;
  }
}

export function isPlayOnTvError(e: unknown): e is PlayOnTvError {
  return e instanceof PlayOnTvError;
}

/** Launch OxideSolo on the paired LG TV and open this title immediately. */
export async function playOnTv(
  media: CatalogMediaType,
  id: number,
  season = 1,
  episode = 1,
  resumeSeconds?: number,
  meta?: PlayOnTvMeta
): Promise<PlayOnTvResult> {
  // Fast preflight only: pairing/online already checked by resolvePlayTvTarget,
  // and /tv-setup/play re-checks reachability. Avoid /tv-setup/app-version here —
  // that runs `ares-install --listfull` and made Send to TV feel stuck for ages.
  try {
    const proxy = await fetchTvProxyStatus();
    if (!proxy.running) {
      throw new PlayOnTvError(
        "TV proxy is offline. Start it here, or open Oxidesync on this computer and start the proxy from Settings → TV setup.",
        "proxy_down",
        { ok: false, issue: "proxy_down", message: "TV proxy is offline", proxy }
      );
    }
  } catch (err) {
    if (err instanceof PlayOnTvError) throw err;
    throw new PlayOnTvError(
      "TV proxy is offline. Open Oxidesync on this computer and start the TV proxy from Settings → TV setup.",
      "proxy_down"
    );
  }

  const saved = getContinueWatching(media, id);
  const sameEpisode =
    media !== "tv" ||
    ((saved?.season ?? 1) === season && (saved?.episode ?? 1) === episode);
  const t =
    typeof resumeSeconds === "number" && resumeSeconds > 0
      ? resumeSeconds
      : sameEpisode && saved && saved.currentTime > 5
        ? saved.currentTime
        : 0;

  const titleHint = meta?.title || saved?.title;
  const inferred = inferTitleContentKind({
    contentKind:
      meta?.contentKind === "anime" || meta?.contentKind === "general"
        ? meta.contentKind
        : saved?.contentKind === "anime" || saved?.contentKind === "general"
          ? saved.contentKind
          : undefined,
    title: titleHint,
    genres: meta?.genres,
    originalLanguage: meta?.originalLanguage ?? undefined,
  });
  const pluginObj = getPreferredPlayPluginForTitle({
    contentKind: inferred,
    title: titleHint,
    genres: meta?.genres,
    originalLanguage: meta?.originalLanguage ?? undefined,
  });
  const pluginId = meta?.pluginId || pluginObj?.manifest.id || null;
  const effectiveContent: PlayContentKind =
    pluginObj && isAnimeFocusedManifest(pluginObj.manifest)
      ? "anime"
      : inferred;
  const fromMeta =
    typeof meta?.server === "string" && meta.server.trim()
      ? meta.server.trim().toLowerCase()
      : null;
  // Sub/Dub only for anime — never attach server=sub to general titles.
  const server =
    effectiveContent === "anime"
      ? fromMeta && fromMeta !== "auto" && fromMeta !== "null"
        ? fromMeta
        : getActivePluginPreferredServer(pluginId)
      : null;

  const res = await apiFetch(apiUrl("/tv-setup/play"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      media,
      id,
      season,
      episode,
      ...(t >= 5 ? { t: Math.floor(t) } : {}),
      // Always route TV resolve so content kind is known before plugin ranking.
      content: effectiveContent,
      ...(titleHint ? { title: titleHint } : {}),
      ...(server ? { server } : {}),
      ...(meta?.device ? { device: meta.device } : {}),
    }),
  });
  const data = (await res.json()) as PlayOnTvResult;
  if (!res.ok || !data.ok) {
    const msg = data.message || "Could not play on TV";
    const lower = msg.toLowerCase();
    if (lower.includes("not paired") || lower.includes("connect first")) {
      throw new PlayOnTvError(msg, "not_paired");
    }
    if (
      lower.includes("looks offline") ||
      lower.includes("unreachable") ||
      lower.includes("timed out") ||
      lower.includes("turn the tv on") ||
      lower.includes("cannot reach")
    ) {
      throw new PlayOnTvError(msg, "tv_off");
    }
    if (
      lower.includes("key server") ||
      lower.includes("update") ||
      lower.includes("install oxide") ||
      lower.includes("package is")
    ) {
      throw new PlayOnTvError(msg, "update_needed");
    }
    if (lower.includes("proxy")) {
      throw new PlayOnTvError(msg, "proxy_down");
    }
    throw new PlayOnTvError(msg, "play_failed");
  }
  setTvControlEnabled(true);
  setTvCastSession({
    media_type: media,
    id,
    title: titleHint || `Title ${id}`,
    poster_url: meta?.poster_url ?? saved?.poster_url ?? null,
    season: media === "tv" ? season : undefined,
    episode: media === "tv" ? episode : undefined,
    pluginId,
    contentKind: effectiveContent,
  });
  return data;
}

/** End the desktop cast session and close OxideSolo on the paired TV. */
export async function stopCastOnTv(): Promise<PlayOnTvResult> {
  clearTvCastSession();
  setTvControlEnabled(false);
  try {
    const res = await apiFetch(apiUrl("/tv-setup/stop"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    const data = (await res.json().catch(() => ({}))) as PlayOnTvResult;
    if (!res.ok || data.ok === false) {
      return {
        ok: false,
        message: data.message || "Cast cleared locally, but TV may still be open",
        detail: data.detail,
      };
    }
    return {
      ok: true,
      message: data.message || "Stopped on TV",
      detail: data.detail,
    };
  } catch {
    return {
      ok: false,
      message: "Cast cleared locally, but could not reach the stop API",
    };
  }
}

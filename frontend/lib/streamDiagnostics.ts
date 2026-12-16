import { apiUrl, getApiBase } from "@/lib/backend";
import { apiFetch } from "@/lib/ngrok";
import { resolveTvProxyOrigin } from "@/lib/tvProxyOrigin";

/** `/health` is mounted on the server root, not under `/api`. */
function backendHealthUrl(): string {
  const base = getApiBase();
  if (base) return `${base}/health`;
  if (typeof window !== "undefined" && window.location?.origin) {
    return `${window.location.origin}/health`;
  }
  return "/health";
}

export type DiagStatus = "pass" | "warn" | "fail" | "skip" | "running";

export interface DiagResult {
  id: string;
  label: string;
  status: DiagStatus;
  detail: string;
  ms?: number;
  mbps?: number;
}

export interface DiagReport {
  ranAt: number;
  results: DiagResult[];
  summary: string;
  grade: "good" | "ok" | "poor";
}

function gradeMbps(mbps: number): DiagStatus {
  if (mbps >= 8) return "pass";
  if (mbps >= 3) return "warn";
  return "fail";
}

function gradeLatency(ms: number, warnAt: number, failAt: number): DiagStatus {
  if (ms <= warnAt) return "pass";
  if (ms <= failAt) return "warn";
  return "fail";
}

async function timedFetch(
  url: string,
  init?: RequestInit
): Promise<{ ok: boolean; status: number; ms: number; bytes: number; text?: string }> {
  const t0 = performance.now();
  try {
    const res = await fetch(url, { cache: "no-store", ...init });
    const buf = await res.arrayBuffer();
    const ms = Math.round(performance.now() - t0);
    let text: string | undefined;
    try {
      text = new TextDecoder().decode(buf.slice(0, 4000));
    } catch {
      text = undefined;
    }
    return {
      ok: res.ok,
      status: res.status,
      ms,
      bytes: buf.byteLength,
      text,
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      ms: Math.round(performance.now() - t0),
      bytes: 0,
      text: err instanceof Error ? err.message : String(err),
    };
  }
}

function pickSegmentUrls(playlist: string, baseUrl: string, limit = 3): string[] {
  const lines = playlist.split(/\r?\n/);
  const out: string[] = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    try {
      out.push(new URL(trimmed, baseUrl).toString());
    } catch {
      /* skip */
    }
    if (out.length >= limit) break;
  }
  return out;
}

function rewriteHint(proxyOrigin: string, playlistPath: string): string {
  // playlistPath is already a /tv/proxy?... path from resolve
  if (playlistPath.startsWith("http")) return playlistPath;
  return `${proxyOrigin}${playlistPath.startsWith("/") ? "" : "/"}${playlistPath}`;
}

export async function runStreamDiagnostics(
  onUpdate?: (partial: DiagResult[]) => void
): Promise<DiagReport> {
  const results: DiagResult[] = [];
  const push = (r: DiagResult) => {
    const idx = results.findIndex((x) => x.id === r.id);
    if (idx >= 0) results[idx] = r;
    else results.push(r);
    onUpdate?.([...results]);
  };

  // 1) Desktop backend health (root /health — not /api/health)
  push({
    id: "backend",
    label: "Desktop backend",
    status: "running",
    detail: "Pinging /health…",
  });
  {
    const hit = await timedFetch(backendHealthUrl());
    const body = (hit.text || "").trim();
    const ok = hit.ok && (body === "ok" || body.length > 0);
    push({
      id: "backend",
      label: "Desktop backend",
      status: ok ? gradeLatency(hit.ms, 120, 400) : "fail",
      detail: ok
        ? `OK (${body.slice(0, 40) || "ok"}) · ${hit.ms} ms`
        : `HTTP ${hit.status} · ${hit.ms} ms`,
      ms: hit.ms,
    });
  }

  // 2) TV proxy status via backend
  push({
    id: "proxy-status",
    label: "TV proxy daemon",
    status: "running",
    detail: "Checking tv-proxy status…",
  });
  let proxyOrigin: string | null = null;
  try {
    const res = await apiFetch(apiUrl("/tv-proxy/status"));
    const data = (await res.json()) as {
      running?: boolean;
      origin?: string;
      error?: string;
    };
    proxyOrigin = (data.origin || "").replace(/\/$/, "") || null;
    if (!res.ok || !data.running) {
      push({
        id: "proxy-status",
        label: "TV proxy daemon",
        status: "fail",
        detail: data.error || "Proxy is not running — start it in LG TV setup",
      });
    } else {
      push({
        id: "proxy-status",
        label: "TV proxy daemon",
        status: "pass",
        detail: `Running at ${proxyOrigin}`,
      });
    }
  } catch (err) {
    push({
      id: "proxy-status",
      label: "TV proxy daemon",
      status: "fail",
      detail: err instanceof Error ? err.message : String(err),
    });
  }

  if (!proxyOrigin) {
    proxyOrigin = await resolveTvProxyOrigin().catch(() => null);
  }

  // 3) Direct proxy health
  push({
    id: "proxy-ping",
    label: "Proxy reachability",
    status: proxyOrigin ? "running" : "skip",
    detail: proxyOrigin ? `GET ${proxyOrigin}/tv/health…` : "No proxy origin",
  });
  if (proxyOrigin) {
    const hit = await timedFetch(`${proxyOrigin}/tv/health`);
    let parsedOk = false;
    try {
      parsedOk = Boolean(hit.text && JSON.parse(hit.text).ok);
    } catch {
      parsedOk = false;
    }
    push({
      id: "proxy-ping",
      label: "Proxy reachability",
      status: hit.ok && parsedOk ? gradeLatency(hit.ms, 80, 250) : "fail",
      detail:
        hit.ok && parsedOk
          ? `Reachable · ${hit.ms} ms`
          : `Failed · HTTP ${hit.status} · ${hit.text || hit.ms + " ms"}`,
      ms: hit.ms,
    });
  }

  // 4) Sync APIs
  if (proxyOrigin) {
    push({
      id: "sync",
      label: "LAN sync APIs",
      status: "running",
      detail: "Testing /tv/continue + /tv/bookmarks + /tv/plugins…",
    });
    const a = await timedFetch(`${proxyOrigin}/tv/continue`);
    const b = await timedFetch(`${proxyOrigin}/tv/bookmarks`);
    const c = await timedFetch(`${proxyOrigin}/tv/plugins`);
    const ok = a.ok && b.ok && c.ok;
    const ms = Math.max(a.ms, b.ms, c.ms);
    push({
      id: "sync",
      label: "LAN sync APIs",
      status: ok ? gradeLatency(ms, 100, 300) : "fail",
      detail: ok
        ? `Continue ${a.ms} ms · Bookmarks ${b.ms} ms · Plugins ${c.ms} ms`
        : `Continue HTTP ${a.status} · Bookmarks HTTP ${b.status} · Plugins HTTP ${c.status}`,
      ms,
    });
  }

  // 5) Stream resolve + segment throughput (Fight Club as canary)
  push({
    id: "stream",
    label: "Stream resolve + segment speed",
    status: proxyOrigin ? "running" : "skip",
    detail: proxyOrigin
      ? "Resolving sample title (TMDB 550)…"
      : "Skipped — proxy offline",
  });
  if (proxyOrigin) {
    const resolveUrl = `${proxyOrigin}/tv/resolve?media=movie&id=550`;
    const resolved = await timedFetch(resolveUrl);
    if (!resolved.ok) {
      push({
        id: "stream",
        label: "Stream resolve + segment speed",
        status: "fail",
        detail: `Resolve failed · HTTP ${resolved.status} · ${resolved.text?.slice(0, 120) || resolved.ms + " ms"}`,
        ms: resolved.ms,
      });
    } else {
      let playlistPath = "";
      try {
        playlistPath = String(JSON.parse(resolved.text || "{}").playlistPath || "");
      } catch {
        playlistPath = "";
      }
      if (!playlistPath) {
        push({
          id: "stream",
          label: "Stream resolve + segment speed",
          status: "fail",
          detail: `Resolve OK (${resolved.ms} ms) but no playlistPath`,
          ms: resolved.ms,
        });
      } else {
        const playlistUrl = rewriteHint(proxyOrigin, playlistPath);
        const playlist = await timedFetch(playlistUrl);
        if (!playlist.ok || !playlist.text?.includes("#EXTM3U")) {
          push({
            id: "stream",
            label: "Stream resolve + segment speed",
            status: "fail",
            detail: `Playlist fetch failed · HTTP ${playlist.status} · resolve ${resolved.ms} ms`,
            ms: playlist.ms,
          });
        } else {
          // If master playlist, follow first variant.
          let mediaPlaylistText = playlist.text;
          let mediaPlaylistUrl = playlistUrl;
          const variants = pickSegmentUrls(playlist.text, playlistUrl, 1);
          if (
            playlist.text.includes("#EXT-X-STREAM-INF") &&
            variants[0]
          ) {
            const variant = await timedFetch(variants[0]);
            if (variant.ok && variant.text?.includes("#EXTM3U")) {
              mediaPlaylistText = variant.text;
              mediaPlaylistUrl = variants[0];
            }
          }

          const segs = pickSegmentUrls(mediaPlaylistText, mediaPlaylistUrl, 3);
          if (segs.length === 0) {
            push({
              id: "stream",
              label: "Stream resolve + segment speed",
              status: "warn",
              detail: `Got playlist but no segments · resolve ${resolved.ms} ms`,
              ms: resolved.ms + playlist.ms,
            });
          } else {
            let totalBytes = 0;
            let totalMs = 0;
            let okSegs = 0;
            for (const seg of segs) {
              const hit = await timedFetch(seg);
              if (hit.ok && hit.bytes > 0) {
                okSegs += 1;
                totalBytes += hit.bytes;
                totalMs += hit.ms;
              }
            }
            const mbps =
              totalMs > 0 ? (totalBytes * 8) / (totalMs * 1000) : 0;
            const status =
              okSegs === 0 ? "fail" : gradeMbps(mbps);
            push({
              id: "stream",
              label: "Stream resolve + segment speed",
              status,
              detail:
                okSegs === 0
                  ? `Segments failed · resolve ${resolved.ms} ms`
                  : `${mbps.toFixed(1)} Mbps over ${okSegs} segment(s) · resolve ${resolved.ms} ms · playlist ${playlist.ms} ms`,
              ms: resolved.ms + playlist.ms + totalMs,
              mbps: Number(mbps.toFixed(2)),
            });
          }
        }
      }
    }
  }

  const proxy = results.find((r) => r.id === "proxy-status");
  const proxyPing = results.find((r) => r.id === "proxy-ping");
  const stream = results.find((r) => r.id === "stream");
  const criticalFail =
    proxy?.status === "fail" ||
    proxyPing?.status === "fail" ||
    stream?.status === "fail";
  const warns = results.filter((r) => r.status === "warn").length;
  const softFail = results.some(
    (r) => r.status === "fail" && r.id !== "stream" && r.id !== "proxy-status" && r.id !== "proxy-ping"
  );

  let summary: string;
  let grade: DiagReport["grade"];
  if (criticalFail) {
    grade = "poor";
    summary =
      "Streaming looks unhealthy. Fix proxy/network issues before watching on TV.";
  } else if (
    warns > 0 ||
    softFail ||
    (stream?.mbps != null && stream.mbps < 8)
  ) {
    grade = "ok";
    summary =
      stream?.mbps != null && stream.mbps >= 8
        ? "Stream path is strong. Minor checks need attention, but TV playback should work."
        : "Usable but fragile — TV may stutter on HD. Prefer a stronger Wi‑Fi link or keep Mac on Ethernet.";
  } else {
    grade = "good";
    summary =
      stream?.mbps != null
        ? `Looks solid for TV playback (~${stream.mbps} Mbps segment speed).`
        : "Looks solid for TV playback on the LAN.";
  }

  return { ranAt: Date.now(), results, summary, grade };
}

"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type CSSProperties } from "react";

import { fetchCatalogDetail } from "@/lib/catalog";
import { isDesktopApp } from "@/lib/desktop";
import {
  formatActivePluginServerLabel,
  getActivePluginPreferredServer,
  getPreferredPlayPluginForTitle,
  listActivePluginServers,
  setActivePluginPreferredServer,
  subscribeActivePluginServer,
  subscribePluginHost,
} from "@/lib/plugins";
import { SoloServerPickerModal } from "./SoloServerPickerModal";
import {
  getContinueWatching,
  pullContinueWatchingFromProxy,
} from "@/lib/soloContinueWatching";
import { resolveNextEpisode } from "@/lib/soloNextEpisode";
import { playOnTv, stopCastOnTv } from "@/lib/tvPlay";
import {
  clearTvCastSession,
  getTvCastSession,
  setTvCastSession,
  subscribeTvCastSession,
  type TvCastSession,
} from "@/lib/tvCastSession";
import { sendTvRemote } from "@/lib/tvRemote";
import { isWebOsBuild } from "@/lib/webos";

function fmt(t: number) {
  if (!Number.isFinite(t) || t < 0) t = 0;
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = Math.floor(t % 60);
  const p = (n: number) => (n < 10 ? `0${n}` : String(n));
  if (h > 0) return `${h}:${p(m)}:${p(s)}`;
  return `${m}:${p(s)}`;
}

function resolveCastPluginId(session: TvCastSession | null): string | null {
  if (!session) return null;
  if (session.pluginId) return session.pluginId;
  return (
    getPreferredPlayPluginForTitle({
      contentKind: session.contentKind ?? undefined,
    })?.manifest.id ?? null
  );
}

/**
 * Compact TV cast chip. Dock placement sits at the end of the bottom navbar;
 * floating keeps the legacy bottom-right overlay.
 * Click opens transport + language/server controls.
 */
export function SoloTvCastBar({
  placement = "dock",
}: {
  placement?: "dock" | "floating";
} = {}) {
  const pathname = usePathname() || "";
  const [session, setSession] = useState<TvCastSession | null>(null);
  const [open, setOpen] = useState(false);
  const [playing, setPlaying] = useState(true);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [scrub, setScrub] = useState<number | null>(null);
  const [server, setServer] = useState<string | null>(null);
  const [serverPickerOpen, setServerPickerOpen] = useState(false);
  const [serverChoices, setServerChoices] = useState<Array<string | null>>([]);
  const [pluginId, setPluginId] = useState<string | null>(null);
  const [stopping, setStopping] = useState(false);
  const [nextBusy, setNextBusy] = useState(false);
  const timeRef = useRef(0);
  const durationRef = useRef(0);
  const playingRef = useRef(true);
  /** Ignore stale continue snapshots right after a local cast action. */
  const localControlUntilRef = useRef(0);
  const sessionKeyRef = useRef("");

  const desktop =
    !isWebOsBuild() &&
    (isDesktopApp() || process.env.NEXT_PUBLIC_DESKTOP === "1");
  const onWatchPage = /\/solo\/watch/.test(pathname);

  const setTime = (t: number) => {
    const next = Math.max(0, t);
    timeRef.current = next;
    setCurrentTime(next);
  };

  const setDurationSafe = (d: number) => {
    const next = Math.max(0, d);
    durationRef.current = next;
    setDuration(next);
  };

  const setPlayingSafe = (next: boolean) => {
    playingRef.current = next;
    setPlaying(next);
  };

  const markLocalControl = (ms = 3500) => {
    localControlUntilRef.current = Date.now() + ms;
  };

  useEffect(() => {
    if (!desktop) return;
    const sync = () => {
      const next = getTvCastSession();
      setSession(next);
      if (!next) {
        sessionKeyRef.current = "";
        setOpen(false);
        setTime(0);
        setDurationSafe(0);
        setPlayingSafe(true);
        setPluginId(null);
        return;
      }
      const key = `${next.media_type}:${next.id}:${next.season ?? 1}:${next.episode ?? 1}`;
      const castPlugin = resolveCastPluginId(next);
      setPluginId(castPlugin);
      if (key !== sessionKeyRef.current) {
        sessionKeyRef.current = key;
        const entry = getContinueWatching(next.media_type, next.id);
        const sameEpisode =
          next.media_type !== "tv" ||
          ((entry?.season ?? 1) === (next.season ?? 1) &&
            (entry?.episode ?? 1) === (next.episode ?? 1));
        const start =
          sameEpisode && entry && entry.currentTime > 5 ? entry.currentTime : 0;
        setTime(start);
        if (sameEpisode && entry?.duration && entry.duration > 0) {
          setDurationSafe(entry.duration);
        } else {
          setDurationSafe(0);
        }
        setPlayingSafe(
          sameEpisode && typeof entry?.playing === "boolean"
            ? entry.playing
            : true
        );
        markLocalControl(2000);
      }
    };
    sync();
    return subscribeTvCastSession(sync);
  }, [desktop]);

  /** Keep chip height locked to the live dock surface height. */
  useEffect(() => {
    if (!desktop || typeof document === "undefined") return;
    const surface = document.querySelector(
      ".solo-shell:not(.solo-shell-tv) .solo-dock-surface"
    );
    if (!(surface instanceof HTMLElement)) return;
    const apply = () => {
      const h = surface.getBoundingClientRect().height;
      if (h > 0) {
        document.documentElement.style.setProperty(
          "--solo-dock-height",
          `${Math.round(h * 100) / 100}px`
        );
      }
    };
    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(surface);
    return () => {
      ro.disconnect();
    };
  }, [desktop]);

  /**
   * Drop a stale cast chip when the title was dismissed / never synced —
   * avoids a "playing" control when nothing is active on the TV.
   */
  useEffect(() => {
    if (!desktop || !session) return;
    let misses = 0;
    const check = () => {
      const entry = getContinueWatching(session.media_type, session.id);
      if (entry) {
        misses = 0;
        return;
      }
      misses += 1;
      // A few polls after dismiss / cold start with orphaned session.
      if (misses >= 3 && Date.now() - session.startedAt > 8000) {
        clearTvCastSession();
      }
    };
    check();
    const id = window.setInterval(check, 2000);
    return () => window.clearInterval(id);
  }, [desktop, session]);

  useEffect(() => {
    if (!desktop || !session) return;
    const syncServer = () => {
      const id = resolveCastPluginId(session);
      setPluginId(id);
      setServer(getActivePluginPreferredServer(id));
      setServerChoices(listActivePluginServers(id));
    };
    syncServer();
    const unsubServer = subscribeActivePluginServer(syncServer, pluginId);
    const unsubHost = subscribePluginHost(syncServer);
    return () => {
      unsubServer();
      unsubHost();
    };
  }, [desktop, session, pluginId]);

  useEffect(() => {
    if (!desktop || !session) return;

    const applyProgress = () => {
      const entry = getContinueWatching(session.media_type, session.id);
      if (!entry) return;
      // TV player may auto-advance — mirror the new episode into the cast chip.
      if (session.media_type === "tv") {
        const entrySeason = entry.season ?? 1;
        const entryEpisode = entry.episode ?? 1;
        const sessSeason = session.season ?? 1;
        const sessEpisode = session.episode ?? 1;
        if (
          (entrySeason !== sessSeason || entryEpisode !== sessEpisode) &&
          typeof entry.updatedAt === "number" &&
          entry.updatedAt > session.startedAt
        ) {
          setTvCastSession({
            media_type: session.media_type,
            id: session.id,
            title: entry.title || session.title,
            poster_url: entry.poster_url ?? session.poster_url,
            season: entrySeason,
            episode: entryEpisode,
            pluginId: session.pluginId,
            contentKind: session.contentKind,
          });
          return;
        }
      }
      const sameEpisode =
        session.media_type !== "tv" ||
        ((entry.season ?? 1) === (session.season ?? 1) &&
          (entry.episode ?? 1) === (session.episode ?? 1));
      if (!sameEpisode) return;

      // Authoritative length + position from the TV player.
      if (entry.duration > 1) {
        setDurationSafe(entry.duration);
      }
      const remoteT = Math.max(0, entry.currentTime || 0);
      const now = Date.now();
      const underLocalControl = now < localControlUntilRef.current;

      if (typeof entry.playing === "boolean" && !underLocalControl) {
        if (entry.playing !== playingRef.current) {
          setPlayingSafe(entry.playing);
        }
      }

      if (underLocalControl) {
        if (Math.abs(remoteT - timeRef.current) <= 3.5) {
          setTime(remoteT);
        }
        return;
      }

      if (Math.abs(remoteT - timeRef.current) > 0.4) {
        setTime(remoteT);
      } else {
        setTime(remoteT);
      }
    };

    applyProgress();
    void pullContinueWatchingFromProxy().then(() => applyProgress());

    const interval = window.setInterval(() => {
      void pullContinueWatchingFromProxy().then(() => applyProgress());
    }, 1500);

    return () => window.clearInterval(interval);
  }, [desktop, session]);

  const visible = Boolean(desktop && session && !onWatchPage);

  useEffect(() => {
    if (typeof document === "undefined") return;
    document.body.classList.toggle("solo-cast-open", visible);
    return () => {
      document.body.classList.remove("solo-cast-open");
    };
  }, [visible]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  if (!visible || !session) return null;

  const displayTime = scrub ?? currentTime;
  const max = duration > 0 ? duration : Math.max(displayTime + 30, 90);
  const ep =
    session.media_type === "tv"
      ? ` · S${session.season ?? 1}E${session.episode ?? 1}`
      : "";
  const isAudioSwitch =
    serverChoices.length === 2 &&
    serverChoices.includes("sub") &&
    serverChoices.includes("dub");
  const audioValue = server === "dub" ? "dub" : "sub";

  const send = async (
    action: "play" | "pause" | "toggle" | "skip" | "seek" | "reserver" | "next",
    extra?: {
      delta?: number;
      time?: number;
      server?: string | null;
      season?: number;
      episode?: number;
    }
  ) => {
    await sendTvRemote({ action, ...extra });
  };

  const applyLanguage = (next: "sub" | "dub") => {
    const applied = setActivePluginPreferredServer(next, pluginId);
    setServer(applied);
    markLocalControl(2500);
    void send("reserver", { server: applied });
  };

  const playNextEpisode = async () => {
    if (!session || session.media_type !== "tv" || nextBusy) return;
    setNextBusy(true);
    markLocalControl(8000);
    try {
      const detail = await fetchCatalogDetail("tv", session.id);
      const next = await resolveNextEpisode(
        detail,
        session.season ?? 1,
        session.episode ?? 1
      );
      if (!next) return;
      // Prefer in-player advance (keeps the TV player warm); fall back to relaunch.
      const remoteOk = await sendTvRemote({
        action: "next",
        season: next.season,
        episode: next.episode,
      });
      setTvCastSession({
        media_type: "tv",
        id: session.id,
        title: session.title,
        poster_url: session.poster_url,
        season: next.season,
        episode: next.episode,
        pluginId: session.pluginId ?? pluginId,
        contentKind: session.contentKind,
      });
      setTime(0);
      setDurationSafe(0);
      setPlayingSafe(true);
      if (!remoteOk) {
        await playOnTv("tv", session.id, next.season, next.episode, 0, {
          title: session.title,
          poster_url: session.poster_url,
          pluginId: session.pluginId ?? pluginId,
          contentKind: session.contentKind,
          server: server,
        });
      }
    } catch {
      /* keep current episode if catalog / TV is unreachable */
    } finally {
      setNextBusy(false);
    }
  };

  const stopCast = async () => {
    if (stopping) return;
    setStopping(true);
    try {
      await send("pause");
      await stopCastOnTv();
      setOpen(false);
    } finally {
      setStopping(false);
    }
  };

  return (
    <>
      <button
        type="button"
        className={`solo-cast-chip ${
          placement === "dock" ? "solo-cast-chip-dock" : "solo-cast-chip-float"
        } ${playing ? "is-playing" : "is-paused"}`}
        aria-label={
          playing
            ? `Playing on TV: ${session.title}. Open cast controls.`
            : `Paused on TV: ${session.title}. Open cast controls.`
        }
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        {session.poster_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={session.poster_url}
            alt=""
            className="solo-cast-chip-poster"
            onError={(e) => {
              (e.currentTarget as HTMLImageElement).style.visibility = "hidden";
            }}
          />
        ) : (
          <span className="solo-cast-chip-poster solo-cast-chip-poster-empty" />
        )}
        <span className="solo-cast-chip-copy">
          <span className="solo-cast-chip-eyebrow">
            {playing ? "On TV" : "Paused"}
          </span>
          <span className="solo-cast-chip-title">
            <span className="solo-cast-chip-title-marquee">
              <span className="solo-cast-chip-title-text">
                {session.title}
                {ep}
              </span>
              <span className="solo-cast-chip-title-text" aria-hidden="true">
                {session.title}
                {ep}
              </span>
            </span>
          </span>
        </span>
      </button>

      {open ? (
        <div
          className="solo-cast-modal-backdrop"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) setOpen(false);
          }}
        >
          <div
            className="solo-cast-modal"
            role="dialog"
            aria-modal="true"
            aria-label="TV cast controls"
          >
            <header className="solo-cast-modal-head">
              <div className="solo-cast-meta">
                {session.poster_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={session.poster_url}
                    alt=""
                    className="solo-cast-poster"
                  />
                ) : (
                  <div className="solo-cast-poster solo-cast-poster-empty" />
                )}
                <div className="solo-cast-text">
                  <p className="solo-cast-eyebrow">
                    {playing ? "Playing on TV" : "Paused on TV"}
                  </p>
                  <p className="solo-cast-title">
                    {session.title}
                    {ep}
                  </p>
                </div>
              </div>
              <button
                type="button"
                className="solo-cast-modal-close"
                aria-label="Close cast controls"
                onClick={() => setOpen(false)}
              >
                ✕
              </button>
            </header>

            <div className="solo-cast-seek-wrap">
              <div
                className="player-seek relative h-4 w-full"
                style={
                  {
                    "--seek-pct": `${
                      max > 0
                        ? Math.min(
                            100,
                            Math.max(0, (Math.min(displayTime, max) / max) * 100)
                          )
                        : 0
                    }%`,
                  } as CSSProperties
                }
              >
                <div className="player-seek-track" aria-hidden />
                <input
                  type="range"
                  className="player-seek-input solo-cast-seek absolute inset-0 h-full w-full cursor-pointer appearance-none bg-transparent"
                  min={0}
                  max={max}
                  step={1}
                  value={Math.min(displayTime, max)}
                  aria-label="Seek on TV"
                  onChange={(e) => setScrub(Number(e.target.value))}
                  onMouseUp={(e) => {
                    const t = Number((e.target as HTMLInputElement).value);
                    setScrub(null);
                    setTime(t);
                    markLocalControl(4000);
                    void send("seek", { time: t });
                  }}
                  onTouchEnd={(e) => {
                    const t = Number((e.target as HTMLInputElement).value);
                    setScrub(null);
                    setTime(t);
                    markLocalControl(4000);
                    void send("seek", { time: t });
                  }}
                />
              </div>
              <span className="solo-cast-time">
                {fmt(displayTime)}
                {duration > 0 ? ` / ${fmt(duration)}` : ""}
              </span>
            </div>

            <div className="solo-cast-actions">
              <button
                type="button"
                className="solo-cast-btn"
                aria-label="Back 10 seconds"
                onClick={() => {
                  const next = Math.max(0, timeRef.current - 10);
                  setTime(next);
                  markLocalControl(3500);
                  void send("skip", { delta: -10 });
                }}
              >
                −10
              </button>
              <button
                type="button"
                className="solo-cast-btn solo-cast-btn-main"
                aria-label={playing ? "Pause TV" : "Play TV"}
                onClick={() => {
                  const next = !playingRef.current;
                  setPlayingSafe(next);
                  markLocalControl(2500);
                  void send(next ? "play" : "pause");
                }}
              >
                {playing ? "❚❚" : "▶"}
              </button>
              <button
                type="button"
                className="solo-cast-btn"
                aria-label="Forward 10 seconds"
                onClick={() => {
                  const next =
                    durationRef.current > 0
                      ? Math.min(durationRef.current, timeRef.current + 10)
                      : timeRef.current + 10;
                  setTime(next);
                  markLocalControl(3500);
                  void send("skip", { delta: 10 });
                }}
              >
                +10
              </button>
            </div>

            {session.media_type === "tv" ? (
              <button
                type="button"
                className="solo-cast-btn solo-cast-btn-next"
                disabled={nextBusy}
                aria-label="Play next episode on TV"
                onClick={() => void playNextEpisode()}
              >
                {nextBusy ? "Loading next…" : "Next episode"}
              </button>
            ) : null}

            {isAudioSwitch ? (
              <div
                className="solo-cast-lang"
                role="group"
                aria-label="Audio language"
              >
                <button
                  type="button"
                  className={`solo-cast-lang-btn ${audioValue === "sub" ? "is-active" : ""}`}
                  aria-pressed={audioValue === "sub"}
                  onClick={() => applyLanguage("sub")}
                >
                  Sub
                </button>
                <button
                  type="button"
                  className={`solo-cast-lang-btn ${audioValue === "dub" ? "is-active" : ""}`}
                  aria-pressed={audioValue === "dub"}
                  onClick={() => applyLanguage("dub")}
                >
                  Dub
                </button>
              </div>
            ) : serverChoices.length > 0 ? (
              <button
                type="button"
                className="solo-cast-btn solo-cast-btn-server solo-cast-btn-server-row"
                title="Change server"
                aria-label="Change server"
                aria-haspopup="dialog"
                aria-expanded={serverPickerOpen}
                onClick={() => setServerPickerOpen(true)}
              >
                {formatActivePluginServerLabel(server, pluginId)}
              </button>
            ) : null}

            <button
              type="button"
              className="solo-cast-stop"
              disabled={stopping}
              onClick={() => void stopCast()}
            >
              {stopping ? "Stopping…" : "Stop cast"}
            </button>
          </div>
        </div>
      ) : null}

      {!isAudioSwitch ? (
        <SoloServerPickerModal
          open={serverPickerOpen}
          value={server}
          title="Server"
          pluginId={pluginId}
          choices={serverChoices}
          onClose={() => setServerPickerOpen(false)}
          onSelect={(next) => {
            const applied = setActivePluginPreferredServer(next, pluginId);
            setServer(applied);
            void send("reserver", { server: applied });
          }}
        />
      ) : null}
    </>
  );
}

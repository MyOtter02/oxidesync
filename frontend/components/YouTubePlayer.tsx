"use client";

import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import type { EmbedPlayerHandle } from "@/lib/embedPlayer";
import { extractYouTubeVideoId } from "@/lib/youtube";
import { loadYouTubeIframeApi } from "@/lib/youtubeIframeApi";

interface YouTubePlayerProps {
  videoUrl: string;
  shouldPlay: boolean;
  volume: number;
  muted: boolean;
  manualStartMode?: boolean;
  allowUserInteraction?: boolean;
  /** Never emit play/pause/seek to sync layer (YouTube guests). */
  mutePlaybackEvents?: boolean;
  onUserStarted?: () => void;
  onPlay: () => void;
  onPause: () => void;
  onSeeked: () => void;
  onTimeUpdate?: (currentTime: number, duration: number) => void;
  onEnded?: () => void;
}

export const YouTubePlayer = forwardRef<EmbedPlayerHandle, YouTubePlayerProps>(
  function YouTubePlayer(
    {
      videoUrl,
      shouldPlay,
      volume,
      muted,
      manualStartMode = false,
      allowUserInteraction = false,
      mutePlaybackEvents = false,
      onUserStarted,
      onPlay,
      onPause,
      onSeeked,
      onTimeUpdate,
      onEnded,
    },
    ref
  ) {
    const containerRef = useRef<HTMLDivElement>(null);
    const playerRef = useRef<YT.Player | null>(null);
    const readyRef = useRef(false);
    const activeVideoIdRef = useRef<string | null>(null);
    const pendingAutoPlayRef = useRef(false);
    const pendingStartSecondsRef = useRef<number | null>(null);
    const bootstrapLoadRef = useRef(false);
    const programmaticActionRef = useRef(false);
    const manualStartModeRef = useRef(manualStartMode);
    const mutePlaybackEventsRef = useRef(mutePlaybackEvents);
    const userStartedFiredRef = useRef(false);
    const onUserStartedRef = useRef(onUserStarted);
    const [ready, setReady] = useState(false);
    const [currentTime, setCurrentTime] = useState(0);
    const [duration, setDuration] = useState(0);

    const volumeRef = useRef(volume);
    const mutedRef = useRef(muted);
    const shouldPlayRef = useRef(shouldPlay);
    const suppressEventsRef = useRef(false);
    const onPlayRef = useRef(onPlay);
    const onPauseRef = useRef(onPause);
    const onSeekedRef = useRef(onSeeked);
    const onTimeUpdateRef = useRef(onTimeUpdate);
    const onEndedRef = useRef(onEnded);

    const videoId = extractYouTubeVideoId(videoUrl);
    const videoIdRef = useRef(videoId);
    videoIdRef.current = videoId;

    volumeRef.current = volume;
    mutedRef.current = muted;
    shouldPlayRef.current = shouldPlay;
    onPlayRef.current = onPlay;
    onPauseRef.current = onPause;
    onSeekedRef.current = onSeeked;
    onTimeUpdateRef.current = onTimeUpdate;
    onEndedRef.current = onEnded;
    manualStartModeRef.current = manualStartMode;
    mutePlaybackEventsRef.current = mutePlaybackEvents;
    onUserStartedRef.current = onUserStarted;

    const pollTime = (player: YT.Player) => {
      const time = player.getCurrentTime();
      const dur = player.getDuration();
      setCurrentTime(time);
      if (dur > 0) setDuration(dur);
      onTimeUpdateRef.current?.(time, dur > 0 ? dur : 0);
    };

    const markReady = (nextVideoId: string | null) => {
      activeVideoIdRef.current = nextVideoId;
      readyRef.current = nextVideoId !== null;
      setReady(nextVideoId !== null);
    };

    const isActiveVideo = () =>
      activeVideoIdRef.current === videoIdRef.current;

    const canControlPlayer = (
      player: YT.Player | null | undefined
    ): player is YT.Player =>
      !!player &&
      typeof player.playVideo === "function" &&
      typeof player.pauseVideo === "function";

    const applyVolume = (player: YT.Player) => {
      player.setVolume(Math.round(volumeRef.current * 100));
      if (mutedRef.current) player.mute();
      else player.unMute();
    };

    const syncToShouldPlay = (player: YT.Player) => {
      if (!canControlPlayer(player) || !isActiveVideo()) return;
      if (manualStartModeRef.current) return;

      if (shouldPlayRef.current) {
        pendingAutoPlayRef.current = true;
        programmaticActionRef.current = true;
        suppressEventsRef.current = true;
        player.playVideo();
        window.setTimeout(() => {
          suppressEventsRef.current = false;
        }, 500);
        return;
      }

      pendingAutoPlayRef.current = false;
      programmaticActionRef.current = true;
      suppressEventsRef.current = true;
      player.pauseVideo();
      window.setTimeout(() => {
        suppressEventsRef.current = false;
      }, 300);
    };

    const requestPlay = (player: YT.Player) => {
      if (!canControlPlayer(player)) {
        pendingAutoPlayRef.current = true;
        shouldPlayRef.current = true;
        return;
      }
      pendingAutoPlayRef.current = true;
      shouldPlayRef.current = true;
      programmaticActionRef.current = true;
      suppressEventsRef.current = true;
      player.playVideo();
      window.setTimeout(() => {
        suppressEventsRef.current = false;
      }, 500);
    };

    const requestPause = (player: YT.Player) => {
      if (!canControlPlayer(player)) {
        pendingAutoPlayRef.current = false;
        shouldPlayRef.current = false;
        return;
      }
      pendingAutoPlayRef.current = false;
      shouldPlayRef.current = false;
      programmaticActionRef.current = true;
      suppressEventsRef.current = true;
      player.pauseVideo();
      window.setTimeout(() => {
        suppressEventsRef.current = false;
      }, 300);
    };

    const tryAutoPlay = () => {
      const player = playerRef.current;
      const id = videoIdRef.current;
      if (!canControlPlayer(player) || !pendingAutoPlayRef.current || !id) return;
      if (!isActiveVideo()) return;

      suppressEventsRef.current = true;
      player.playVideo();
      window.setTimeout(() => {
        suppressEventsRef.current = false;
      }, 500);

      window.setTimeout(() => {
        const retryPlayer = playerRef.current;
        if (!canControlPlayer(retryPlayer) || !isActiveVideo()) return;
        const state = retryPlayer.getPlayerState();
        if (
          state === YT.PlayerState.PLAYING ||
          state === YT.PlayerState.BUFFERING
        ) {
          pendingAutoPlayRef.current = false;
          return;
        }
        if (pendingAutoPlayRef.current && shouldPlayRef.current) {
          retryPlayer.playVideo();
        }
      }, 400);
    };

    const applyLoadAt = (
      player: YT.Player,
      time: number,
      playing: boolean,
      bootstrap: boolean
    ) => {
      const id = videoIdRef.current;
      if (!canControlPlayer(player) || !id) return;

      const start = Math.max(0, time);
      pendingStartSecondsRef.current = start;
      shouldPlayRef.current = playing;
      pendingAutoPlayRef.current = playing;
      bootstrapLoadRef.current = bootstrap;

      suppressEventsRef.current = true;
      programmaticActionRef.current = true;
      if (playing) {
        player.loadVideoById({ videoId: id, startSeconds: start });
      } else {
        pendingAutoPlayRef.current = false;
        player.cueVideoById({ videoId: id, startSeconds: start });
      }
      window.setTimeout(() => {
        suppressEventsRef.current = false;
      }, 400);
    };

    const handleStateChange = (event: YT.OnStateChangeEvent) => {
      if (suppressEventsRef.current) return;

      const state = event.data;
      const player = event.target;
      const id = videoIdRef.current;
      if (!id) return;

      if (
        state === YT.PlayerState.CUED ||
        state === YT.PlayerState.BUFFERING ||
        state === YT.PlayerState.PLAYING
      ) {
        if (activeVideoIdRef.current !== id) {
          markReady(id);
          pollTime(player);
          syncToShouldPlay(player);
        }
      }

      if (!isActiveVideo()) return;

      if (mutePlaybackEventsRef.current) {
        if (state === YT.PlayerState.PLAYING && programmaticActionRef.current) {
          programmaticActionRef.current = false;
        }
        if (
          manualStartModeRef.current &&
          !programmaticActionRef.current &&
          !userStartedFiredRef.current &&
          state === YT.PlayerState.PLAYING
        ) {
          userStartedFiredRef.current = true;
          onUserStartedRef.current?.();
        }
        if (
          !manualStartModeRef.current &&
          state === YT.PlayerState.PLAYING &&
          !shouldPlayRef.current &&
          !pendingAutoPlayRef.current
        ) {
          requestPause(player);
        }
        return;
      }

      if (
        manualStartModeRef.current &&
        !programmaticActionRef.current &&
        !userStartedFiredRef.current &&
        state === YT.PlayerState.PLAYING
      ) {
        userStartedFiredRef.current = true;
        onUserStartedRef.current?.();
        return;
      }

      if (state === YT.PlayerState.PLAYING) {
        if (programmaticActionRef.current) {
          programmaticActionRef.current = false;
        }
        if (!shouldPlayRef.current && !pendingAutoPlayRef.current) {
          requestPause(player);
          return;
        }
        pendingAutoPlayRef.current = false;
        onPlayRef.current();
      } else if (state === YT.PlayerState.ENDED) {
        pendingAutoPlayRef.current = false;
        onPauseRef.current();
        onEndedRef.current?.();
      } else if (state === YT.PlayerState.PAUSED) {
        onPauseRef.current();
      } else if (
        pendingAutoPlayRef.current &&
        shouldPlayRef.current &&
        (state === YT.PlayerState.CUED || state === YT.PlayerState.UNSTARTED)
      ) {
        tryAutoPlay();
      }
    };

    useImperativeHandle(
      ref,
      () => ({
        play: () => {
          const player = playerRef.current;
          if (!canControlPlayer(player)) {
            pendingAutoPlayRef.current = true;
            shouldPlayRef.current = true;
            return;
          }
          requestPlay(player);
        },
        pause: () => {
          pendingAutoPlayRef.current = false;
          shouldPlayRef.current = false;
          const player = playerRef.current;
          if (canControlPlayer(player)) {
            requestPause(player);
          }
        },
        seek: (time: number) => {
          const player = playerRef.current;
          if (!player || !isActiveVideo()) return;
          suppressEventsRef.current = true;
          programmaticActionRef.current = true;
          player.seekTo(time, true);
          pollTime(player);
          window.setTimeout(() => {
            suppressEventsRef.current = false;
            onSeekedRef.current();
          }, 200);
        },
        setVolume: (vol: number) => {
          const v = Math.max(0, Math.min(1, vol));
          playerRef.current?.setVolume(Math.round(v * 100));
        },
        setMuted: (m: boolean) => {
          if (m) playerRef.current?.mute();
          else playerRef.current?.unMute();
        },
        getCurrentTime: () =>
          playerRef.current?.getCurrentTime() ?? currentTime,
        getDuration: () => playerRef.current?.getDuration() ?? duration,
        getVolume: () => volumeRef.current,
        getMuted: () => mutedRef.current,
        isReady: () => {
          const id = videoIdRef.current;
          const player = playerRef.current;
          if (
            !id ||
            !readyRef.current ||
            !canControlPlayer(player) ||
            activeVideoIdRef.current !== id
          ) {
            return false;
          }
          const state = player.getPlayerState();
          return (
            state === YT.PlayerState.CUED ||
            state === YT.PlayerState.PLAYING ||
            state === YT.PlayerState.PAUSED ||
            state === YT.PlayerState.BUFFERING
          );
        },
        isPlaying: () => {
          const player = playerRef.current;
          const id = videoIdRef.current;
          if (
            !canControlPlayer(player) ||
            !id ||
            activeVideoIdRef.current !== id
          ) {
            return false;
          }
          const state = player.getPlayerState();
          return (
            state === YT.PlayerState.PLAYING ||
            state === YT.PlayerState.BUFFERING
          );
        },
        setPlaybackEventsSuppressed: (suppressed: boolean) => {
          suppressEventsRef.current = suppressed;
        },
        prepareAtTime: (time: number, playing: boolean, bootstrap = false) => {
          const player = playerRef.current;
          pendingStartSecondsRef.current = Math.max(0, time);
          shouldPlayRef.current = playing;
          pendingAutoPlayRef.current = playing;
          bootstrapLoadRef.current = bootstrap;

          if (!canControlPlayer(player)) return;
          applyLoadAt(player, time, playing, bootstrap);
        },
        syncAfterUserGesture: (time: number, playing: boolean) => {
          const player = playerRef.current;
          const id = videoIdRef.current;
          if (!canControlPlayer(player) || !id) return;

          const start = Math.max(0, time);
          pendingStartSecondsRef.current = start;
          shouldPlayRef.current = playing;
          pendingAutoPlayRef.current = playing;
          programmaticActionRef.current = true;
          suppressEventsRef.current = true;

          const state = player.getPlayerState();
          const hasVideoLoaded =
            state === YT.PlayerState.CUED ||
            state === YT.PlayerState.PAUSED ||
            state === YT.PlayerState.PLAYING ||
            state === YT.PlayerState.BUFFERING ||
            state === YT.PlayerState.ENDED;

          if (hasVideoLoaded && isActiveVideo()) {
            player.seekTo(start, true);
            pollTime(player);
            if (playing) {
              player.playVideo();
            } else {
              pendingAutoPlayRef.current = false;
              player.pauseVideo();
            }
          } else if (playing) {
            player.loadVideoById({ videoId: id, startSeconds: start });
          } else {
            pendingAutoPlayRef.current = false;
            player.cueVideoById({ videoId: id, startSeconds: start });
          }

          window.setTimeout(() => {
            suppressEventsRef.current = false;
          }, 1200);
        },
      }),
      [ready, currentTime, duration]
    );

    useEffect(() => {
      volumeRef.current = volume;
      mutedRef.current = muted;
      const player = playerRef.current;
      if (!player || !isActiveVideo()) return;
      applyVolume(player);
    }, [volume, muted, videoId, ready]);

    useLayoutEffect(() => {
      markReady(null);
      setCurrentTime(0);
      setDuration(0);
      pendingAutoPlayRef.current = false;
      pendingStartSecondsRef.current = null;
      bootstrapLoadRef.current = false;
      userStartedFiredRef.current = false;
    }, [videoId]);

    useEffect(() => {
      if (manualStartMode) return;
      const player = playerRef.current;
      if (!canControlPlayer(player) || !isActiveVideo()) return;
      shouldPlayRef.current = shouldPlay;
      syncToShouldPlay(player);
    }, [shouldPlay, videoId, ready, manualStartMode]);

    useEffect(() => {
      if (!videoId || !containerRef.current) return;

      let cancelled = false;
      let tick: ReturnType<typeof setInterval> | null = null;

      const stopTick = () => {
        if (tick) {
          clearInterval(tick);
          tick = null;
        }
      };

      const startTick = (player: YT.Player) => {
        stopTick();
        pollTime(player);
        tick = setInterval(() => {
          if (cancelled) return;
          pollTime(player);
        }, 250);
      };

      if (playerRef.current) {
        markReady(null);
        const start = pendingStartSecondsRef.current ?? 0;
        const id = videoIdRef.current;
        if (!id) return () => {
          cancelled = true;
          stopTick();
        };
        if (shouldPlayRef.current) {
          playerRef.current.loadVideoById({ videoId: id, startSeconds: start });
        } else {
          playerRef.current.cueVideoById({ videoId: id, startSeconds: start });
        }
        return () => {
          cancelled = true;
          stopTick();
        };
      }

      void loadYouTubeIframeApi().then(() => {
        if (cancelled || !containerRef.current || !window.YT?.Player) return;

        playerRef.current?.destroy();
        playerRef.current = new window.YT.Player(containerRef.current, {
          videoId,
          width: "100%",
          height: "100%",
          playerVars: {
            autoplay: 0,
            controls: allowUserInteraction ? 1 : 0,
            modestbranding: 1,
            rel: 0,
            disablekb: 1,
            fs: 0,
            iv_load_policy: 3,
            playsinline: 1,
            enablejsapi: 1,
            ...(typeof window !== "undefined"
              ? { origin: window.location.origin }
              : {}),
          },
          events: {
            onReady: (event) => {
              if (cancelled) return;
              const player = event.target;
              const id = videoIdRef.current;
              if (!id) return;
              markReady(id);
              applyVolume(player);
              startTick(player);

              const start = pendingStartSecondsRef.current;
              const playing = shouldPlayRef.current;
              const bootstrap = bootstrapLoadRef.current;

              if (manualStartModeRef.current) {
                const start = pendingStartSecondsRef.current;
                if (start != null) {
                  applyLoadAt(player, start, false, true);
                }
                return;
              }

              if (start != null || bootstrap) {
                applyLoadAt(player, start ?? 0, playing, bootstrap);
              } else {
                syncToShouldPlay(player);
              }
            },
            onStateChange: (event) => {
              if (cancelled) return;
              handleStateChange(event);
            },
          },
        });
      });

      return () => {
        cancelled = true;
        stopTick();
      };
    }, [videoId, allowUserInteraction]);

    if (!videoId) {
      return (
        <div className="flex h-full w-full items-center justify-center bg-black text-sm text-gray-400">
          Invalid YouTube link
        </div>
      );
    }

    const interactionClass = allowUserInteraction
      ? "h-full w-full overflow-hidden bg-black"
      : "pointer-events-none h-full w-full overflow-hidden bg-black";

    const iframeClass = allowUserInteraction
      ? "h-full w-full"
      : "h-full w-full [&_iframe]:pointer-events-none";

    return (
      <div className={interactionClass}>
        <div ref={containerRef} className={iframeClass} />
      </div>
    );
  }
);

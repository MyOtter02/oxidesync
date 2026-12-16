"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import type { CatalogEpisode, CatalogItem } from "@/lib/catalog";
import {
  getContinueWatching,
  subscribeContinueWatching,
} from "@/lib/soloContinueWatching";
import {
  listWatchedEpisodeNumbers,
  subscribeEpisodeWatch,
} from "@/lib/soloEpisodeWatch";
import { useDragScrollOnRef } from "@/hooks/useDragScroll";
import { focusTvEl } from "@/lib/tvFocus";

interface SoloSeriesPickerProps {
  detail: CatalogItem | null;
  season: number;
  episode: number;
  episodes: CatalogEpisode[];
  loading?: boolean;
  tv?: boolean;
  /** Compact rails inside the title page (no full-screen chrome). */
  embedded?: boolean;
  onSeasonChange: (season: number) => void;
  onEpisodeChange: (episode: number) => void;
  /** Watch this episode (desktop actions / TV OK). */
  onEpisodePlay?: (episode: number) => void;
  /** Desktop: cast this episode to the paired TV. */
  onEpisodeSendToTv?: (episode: number) => void;
  onPlay?: () => void;
  playLabel?: string;
  backHref?: string;
}

function seasonCount(detail: CatalogItem | null, fallback: number): number {
  return Math.max(detail?.seasons ?? fallback, fallback, 1);
}

export function SoloSeriesPicker({
  detail,
  season,
  episode,
  episodes,
  loading = false,
  tv = false,
  embedded = false,
  onSeasonChange,
  onEpisodeChange,
  onEpisodePlay,
  onEpisodeSendToTv,
  onPlay,
  playLabel,
  backHref = "/solo/",
}: SoloSeriesPickerProps) {
  const showEpisodeActions = !tv && !!(onEpisodePlay || onEpisodeSendToTv);
  const episodeRailRef = useRef<HTMLDivElement | null>(null);
  const seasonRailRef = useRef<HTMLDivElement | null>(null);
  useDragScrollOnRef(episodeRailRef, { enabled: !tv });
  useDragScrollOnRef(seasonRailRef, { enabled: !tv });
  /** Scroll target already applied for this title+season (+ episode list). */
  const lastScrolledKeyRef = useRef<string | null>(null);
  const seasons = useMemo(
    () =>
      Array.from({ length: seasonCount(detail, season) }, (_, i) => i + 1),
    [detail, season]
  );
  const [watchedEps, setWatchedEps] = useState<Set<number>>(() => new Set());
  const [resumeEpisode, setResumeEpisode] = useState<{
    episode: number;
    progress: number;
  } | null>(null);
  /** Episode currently on Continue Watching for this season (even at 0%). */
  const [continueEpisode, setContinueEpisode] = useState<number | null>(null);

  const activeEp = episodes.find((ep) => ep.episode_number === episode) ?? null;

  useEffect(() => {
    if (!detail?.id || detail.media_type !== "tv") {
      setWatchedEps(new Set());
      setResumeEpisode(null);
      setContinueEpisode(null);
      return;
    }
    const sync = () => {
      setWatchedEps(
        listWatchedEpisodeNumbers(detail.media_type, detail.id, season)
      );
      const resume = getContinueWatching(detail.media_type, detail.id);
      if (
        resume &&
        (resume.season ?? 1) === season &&
        (resume.episode ?? 1) > 0
      ) {
        const ep = resume.episode ?? 1;
        setContinueEpisode(ep);
        if (resume.progress > 0.03 && resume.progress < 0.95) {
          setResumeEpisode({ episode: ep, progress: resume.progress });
        } else {
          setResumeEpisode(null);
        }
      } else {
        setContinueEpisode(null);
        setResumeEpisode(null);
      }
    };
    sync();
    const unsubWatch = subscribeEpisodeWatch(sync);
    const unsubContinue = subscribeContinueWatching(sync);
    return () => {
      unsubWatch();
      unsubContinue();
    };
  }, [detail?.id, detail?.media_type, season]);

  // New title → allow initial rail positioning again.
  useEffect(() => {
    lastScrolledKeyRef.current = null;
  }, [detail?.id]);

  // On modal open / season load: put the current season + episode in view.
  // Do not re-run when the user only clicks another episode (same list).
  useEffect(() => {
    const episodeRail = episodeRailRef.current;
    const seasonRail = seasonRailRef.current;
    if (!episodeRail || episodes.length === 0) return;

    const listSig = episodes.map((ep) => ep.episode_number).join(",");
    const scrollKey = `${detail?.id ?? "?"}:${season}:${listSig}`;
    if (lastScrolledKeyRef.current === scrollKey) return;

    const alignRailTo = (rail: HTMLElement, card: HTMLElement | null) => {
      if (!card) {
        rail.scrollLeft = 0;
        return;
      }
      const railRect = rail.getBoundingClientRect();
      const cardRect = card.getBoundingClientRect();
      rail.scrollLeft += cardRect.left - railRect.left - 12;
    };

    let cancelled = false;
    const run = (commit: boolean) => {
      if (cancelled) return;
      const epCard = episodeRail.querySelector<HTMLElement>(
        `.solo-series-episode[data-episode="${episode}"]`
      );
      const hasTarget = episodes.some((ep) => ep.episode_number === episode);
      // Wait for the selected card to paint before locking the scroll key.
      if (hasTarget && !epCard && !commit) return;

      if (commit || epCard || !hasTarget) {
        lastScrolledKeyRef.current = scrollKey;
      }

      if (seasonRail) {
        alignRailTo(
          seasonRail,
          seasonRail.querySelector<HTMLElement>(
            `.solo-series-season[data-season="${season}"]`
          )
        );
      }
      alignRailTo(episodeRail, epCard);
    };

    // Wait for layout after episodes paint inside the title modal.
    const id = window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => run(false));
    });
    const t = window.setTimeout(() => run(true), 120);
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(id);
      window.clearTimeout(t);
    };
  }, [detail?.id, season, episodes, episode]);

  useEffect(() => {
    // Title page already focuses Play; only boot focus for full-screen picker.
    if (!tv || embedded) return;
    const boot = window.setTimeout(() => {
      focusTvEl(
        document.getElementById("solo-series-play") ??
          document.querySelector<HTMLElement>("[data-tv-zone='seasons'] [data-tv-card]")
      );
    }, 120);
    return () => window.clearTimeout(boot);
  }, [tv, embedded, detail?.id]);

  useEffect(() => {
    // Embedded picker is driven by the title-page focus rail so ArrowDown
    // can continue into Cast / Crew below.
    if (!tv || embedded) return;

    const focusablesIn = (zone: HTMLElement) =>
      Array.from(
        zone.querySelectorAll<HTMLElement>("[data-tv-card]")
      ).filter((el) => {
        const style = window.getComputedStyle(el);
        return style.display !== "none" && el.getClientRects().length > 0;
      });

    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key !== "ArrowDown" &&
        e.key !== "ArrowUp" &&
        e.key !== "ArrowLeft" &&
        e.key !== "ArrowRight"
      ) {
        return;
      }
      const active = document.activeElement as HTMLElement | null;
      const zone = active?.closest("[data-tv-zone]") as HTMLElement | null;
      const zones = Array.from(
        document.querySelectorAll<HTMLElement>(
          ".solo-series-picker [data-tv-zone]"
        )
      );
      if (!zone || zones.length === 0) return;
      e.preventDefault();
      e.stopPropagation();
      const items = focusablesIn(zone);
      const idx = active ? items.indexOf(active) : -1;
      const zi = zones.indexOf(zone);

      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        if (items.length === 0) return;
        const at = idx < 0 ? 0 : idx;
        const next =
          e.key === "ArrowRight"
            ? items[Math.min(at + 1, items.length - 1)]
            : items[Math.max(at - 1, 0)];
        focusTvEl(next, { pageScroll: false });
        return;
      }

      const targetZone = e.key === "ArrowDown" ? zones[zi + 1] : zones[zi - 1];
      if (!targetZone) return;
      const targets = focusablesIn(targetZone);
      if (targets.length === 0) return;
      focusTvEl(targets[Math.min(Math.max(idx, 0), targets.length - 1)], {
        pageScroll: false,
      });
    };

    const onFocusIn = (e: FocusEvent) => {
      const target = e.target;
      if (!(target instanceof HTMLElement)) return;
      if (!target.closest(".solo-series-picker")) return;
      document
        .querySelectorAll(".solo-series-picker .is-tv-focused")
        .forEach((node) => node.classList.remove("is-tv-focused"));
      target.classList.add("is-tv-focused");
    };

    window.addEventListener("keydown", onKeyDown, true);
    document.addEventListener("focusin", onFocusIn, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      document.removeEventListener("focusin", onFocusIn, true);
    };
  }, [tv, embedded]);

  return (
    <section
      className={`solo-series-picker ${tv && !embedded ? "solo-series-picker-tv" : ""} ${
        embedded ? "solo-series-picker-embedded" : ""
      }`}
      aria-label="Season and episode"
    >
      {tv && !embedded && (
        <div
          className="solo-series-backdrop"
          style={
            detail?.backdrop_url
              ? { backgroundImage: `url(${detail.backdrop_url})` }
              : undefined
          }
        />
      )}

      <div className="solo-series-picker-inner">
        {tv && !embedded && (
          <div data-tv-zone="back">
            <a
              href={backHref}
              className="solo-tv-back solo-series-back"
              data-tv-card="1"
              tabIndex={0}
            >
              ← Home
            </a>
          </div>
        )}

        {!embedded && (
          <header className="solo-series-head">
            <p className="solo-series-kicker">Series</p>
            <h1 className="solo-series-title">
              {detail?.title ?? (loading ? "Loading…" : "Series")}
            </h1>
            <p className="solo-series-meta">
              S{season}E{episode}
              {activeEp?.name ? ` · ${activeEp.name}` : ""}
              {detail?.year ? ` · ${detail.year}` : ""}
              {detail && detail.rating > 0
                ? ` · ★ ${detail.rating.toFixed(1)}`
                : ""}
            </p>
          </header>
        )}

        {embedded && (
          <p className="solo-series-embedded-meta">
            S{season}E{episode}
            {activeEp?.name ? ` · ${activeEp.name}` : ""}
          </p>
        )}

        <div className="solo-series-block" data-tv-zone="title-seasons">
          <h2 className="solo-series-label">Season</h2>
          <div
            ref={seasonRailRef}
            className="solo-series-season-rail"
            role="listbox"
            aria-label="Seasons"
          >
            {seasons.map((s) => (
              <button
                key={s}
                type="button"
                role="option"
                aria-selected={season === s}
                data-season={s}
                className={`solo-series-season ${
                  season === s ? "is-active" : ""
                }`}
                data-tv-card="1"
                tabIndex={0}
                onClick={() => onSeasonChange(s)}
                onFocus={() => {
                  // Magic Remote: focusing a season selects it (no separate OK).
                  if (tv && season !== s) onSeasonChange(s);
                }}
              >
                <span className="solo-series-season-mark" aria-hidden>
                  ◆
                </span>
                S{String(s).padStart(2, "0")}
              </button>
            ))}
          </div>
        </div>

        <div className="solo-series-block" data-tv-zone="title-episodes">
          <h2 className="solo-series-label">
            Episode
            {tv && onEpisodePlay ? (
              <span className="solo-series-label-hint"> · OK to play</span>
            ) : null}
          </h2>
          <div
            ref={episodeRailRef}
            className="solo-series-episode-rail"
            role="listbox"
            aria-label="Episodes"
          >
            {episodes.length === 0 && (
              <div className="solo-series-episode-empty">
                {loading ? "Loading episodes…" : "No episodes found"}
              </div>
            )}
            {episodes.map((ep) => {
              const active = episode === ep.episode_number;
              // Don't label the Continue Watching episode as Watched while the
              // user is still on it (watermark can race ahead during credits).
              const watched =
                watchedEps.has(ep.episode_number) &&
                continueEpisode !== ep.episode_number;
              const inProgress =
                !watched &&
                resumeEpisode?.episode === ep.episode_number &&
                resumeEpisode.progress > 0.03;
              return (
                <div
                  key={ep.episode_number}
                  role="option"
                  aria-selected={active}
                  data-episode={ep.episode_number}
                  className={`solo-series-episode ${active ? "is-active" : ""}${
                    watched ? " is-watched" : ""
                  }`}
                >
                  <button
                    type="button"
                    className="solo-series-episode-hit"
                    data-tv-card="1"
                    tabIndex={0}
                    onMouseDown={(e) => {
                      // Keep the user's rail / page scroll — don't jump the
                      // focused card to the start of the viewport.
                      if (!tv) e.preventDefault();
                    }}
                    onClick={() => {
                      onEpisodeChange(ep.episode_number);
                      if (tv && onEpisodePlay) {
                        onEpisodePlay(ep.episode_number);
                      }
                    }}
                    onFocus={() => {
                      if (tv && episode !== ep.episode_number) {
                        onEpisodeChange(ep.episode_number);
                      }
                    }}
                  >
                    <div className="solo-series-episode-still">
                      {ep.still_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        // Eager: native lazy often never loads inside overflow-x rails (WebView2/desktop).
                        <img
                          src={ep.still_url}
                          alt=""
                          loading="eager"
                          decoding="async"
                          referrerPolicy="no-referrer"
                          draggable={false}
                        />
                      ) : (
                        <span className="solo-series-episode-fallback">
                          E{ep.episode_number}
                        </span>
                      )}
                      <span className="solo-series-episode-badge">
                        E{ep.episode_number}
                      </span>
                      {watched ? (
                        <span className="solo-series-episode-watched-tag">
                          Watched
                        </span>
                      ) : null}
                      {inProgress ? (
                        <span
                          className="solo-series-episode-progress"
                          aria-hidden
                        >
                          <span
                            style={{
                              width: `${Math.min(
                                100,
                                Math.max(4, resumeEpisode.progress * 100)
                              )}%`,
                            }}
                          />
                        </span>
                      ) : null}
                    </div>
                    <span className="solo-series-episode-copy">
                      <span className="solo-series-episode-name">
                        {ep.episode_number}.{" "}
                        {ep.name || `Episode ${ep.episode_number}`}
                      </span>
                      {ep.overview ? (
                        <span className="solo-series-episode-overview">
                          {ep.overview}
                        </span>
                      ) : null}
                      {ep.rating > 0 && (
                        <span className="solo-series-episode-rating">
                          ★ {ep.rating.toFixed(1)}
                        </span>
                      )}
                    </span>
                  </button>
                  {showEpisodeActions && (
                    <div
                      className={`solo-series-episode-actions ${
                        active ? "is-open" : ""
                      }`}
                      aria-hidden={!active}
                    >
                      <div className="solo-series-episode-actions-inner">
                        {onEpisodePlay && (
                          <button
                            type="button"
                            className="solo-series-episode-action is-primary"
                            tabIndex={active ? 0 : -1}
                            onClick={(e) => {
                              e.stopPropagation();
                              onEpisodePlay(ep.episode_number);
                            }}
                          >
                            Watch
                          </button>
                        )}
                        {onEpisodeSendToTv && (
                          <button
                            type="button"
                            className="solo-series-episode-action"
                            tabIndex={active ? 0 : -1}
                            onClick={(e) => {
                              e.stopPropagation();
                              onEpisodeSendToTv(ep.episode_number);
                            }}
                          >
                            Send to TV
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {onPlay && (
          <div className="solo-series-play-row" data-tv-zone="play">
            <button
              id="solo-series-play"
              type="button"
              className="solo-btn-primary solo-series-play"
              data-oxide="play"
              data-tv-card="1"
              tabIndex={0}
              onClick={onPlay}
            >
              {playLabel ?? `Play S${season}E${episode}`}
            </button>
          </div>
        )}
      </div>
    </section>
  );
}

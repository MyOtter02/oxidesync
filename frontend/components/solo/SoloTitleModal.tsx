"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

import {
  fetchCatalogDetail,
  fetchCatalogRecommendations,
  fetchCatalogSimilar,
  fetchTvSeason,
  type CatalogDetail,
  type CatalogEpisode,
  type CatalogItem,
  type CatalogMediaType,
} from "@/lib/catalog";
import {
  usePartyShareSurface,
  usePlaySurface,
  useTvProxySurface,
} from "@/hooks/useStreamPlugin";
import { addTitleToPartyQueue } from "@/lib/addTitleToPartyQueue";
import { navigateBackToPartyRoom, navigateToSoloWatch } from "@/lib/navigate";
import {
  getPartyPickSession,
  subscribePartyPickSession,
  type PartyPickSession,
} from "@/lib/partyRoomSession";
import { isBookmarked, toggleBookmark } from "@/lib/soloBookmarks";
import {
  getContinueWatching,
  removeContinueWatching,
  upsertContinueWatching,
} from "@/lib/soloContinueWatching";
import {
  isWatched,
  markWatched,
  removeWatched,
  subscribeWatched,
} from "@/lib/soloWatched";
import { isDesktopApp } from "@/lib/desktop";
import { setDesktopWatchFullscreen } from "@/lib/desktopWindow";
import { getActivePluginPreferredServer } from "@/lib/plugins";
import {
  exitDocumentFullscreen,
  getFullscreenElement,
  onFullscreenChange,
  requestElementFullscreen,
} from "@/lib/fullscreen";
import { focusTvEl } from "@/lib/tvFocus";
import { useTvPlayRequest } from "@/hooks/useTvPlayRequest";
import { isPlayOnTvError } from "@/lib/tvPlay";
import { isWebOsBuild } from "@/lib/webos";

import {
  IconBack,
  IconBookmarks,
  IconEye,
  IconParty,
  IconPlay,
  IconTrailer,
  IconTv,
} from "./SoloIcons";
import { SoloMediaRow } from "./SoloMediaRow";
import {
  SoloSharePartyModal,
  type SharePartyTitle,
} from "./SoloSharePartyModal";
import { SoloSeriesPicker } from "./SoloSeriesPicker";
import { SoloTvReadyPrompt } from "./SoloTvReadyPrompt";

interface SoloTitleModalProps {
  media: CatalogMediaType;
  id: number;
  seed?: CatalogItem | null;
  onClose: () => void;
  /** Backdrop only — may ignore the opening Magic Remote gesture. */
  onBackdropClose?: () => void;
  /** Timestamp when open was requested — ignore backdrop close for a beat (webOS). */
  openedAt?: number;
  /** Full-page title screen (desktop + webOS) instead of centered modal card. */
  page?: boolean;
}

function formatMoney(n?: number): string | null {
  if (!n || n <= 0) return null;
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
      maximumFractionDigits: 0,
    }).format(n);
  } catch {
    // Older webOS Chromium can throw on currency NumberFormat.
    return `$${Math.round(n)}`;
  }
}

function formatNumber(n?: number): string | null {
  if (n == null || !Number.isFinite(n)) return null;
  try {
    return n.toLocaleString("en-US");
  } catch {
    return String(Math.round(n));
  }
}

function formatRating(n?: number | null): string | null {
  const v = typeof n === "number" ? n : Number(n);
  if (!Number.isFinite(v) || v <= 0) return null;
  return `★ ${v.toFixed(1)}`;
}

function formatRuntime(mins?: number): string | null {
  if (!mins || mins <= 0) return null;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h <= 0) return `${m}m`;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

function Fact({ label, value }: { label: string; value?: string | null }) {
  if (!value) return null;
  return (
    <div className="solo-title-fact">
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

export function SoloTitleModal({
  media,
  id,
  seed = null,
  onClose,
  onBackdropClose,
  openedAt = 0,
  page = false,
}: SoloTitleModalProps) {
  const dismissBackdrop = onBackdropClose ?? onClose;
  const tv = isWebOsBuild();
  const playRef = useRef<HTMLButtonElement>(null);
  const trailerSectionRef = useRef<HTMLElement | null>(null);
  const trailerLayerRef = useRef<HTMLDivElement | null>(null);
  const [detail, setDetail] = useState<CatalogDetail | null>(seed);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [bookmarked, setBookmarked] = useState(false);
  const [watched, setWatched] = useState(false);
  const [continuePrompt, setContinuePrompt] = useState(false);
  const [trailerOpen, setTrailerOpen] = useState(false);
  const [tvBusy, setTvBusy] = useState(false);
  const [tvMessage, setTvMessage] = useState<string | null>(null);
  const [tvError, setTvError] = useState<Error | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const [shareTitle, setShareTitle] = useState<SharePartyTitle | null>(null);
  const [party, setParty] = useState<PartyPickSession | null>(null);
  const [queueBusy, setQueueBusy] = useState(false);
  const [queueMessage, setQueueMessage] = useState<string | null>(null);
  const resumeSeed = getContinueWatching(media, id);
  const [season, setSeason] = useState(resumeSeed?.season ?? 1);
  const [episode, setEpisode] = useState(resumeSeed?.episode ?? 1);
  const [episodes, setEpisodes] = useState<CatalogEpisode[]>([]);
  const [episodesLoading, setEpisodesLoading] = useState(false);
  const [recommendations, setRecommendations] = useState<CatalogItem[]>([]);
  const [recsPage, setRecsPage] = useState(1);
  const [recsTotalPages, setRecsTotalPages] = useState(1);
  const [recsSource, setRecsSource] = useState<"recommendations" | "similar">(
    "recommendations"
  );
  const [recsHasMore, setRecsHasMore] = useState(false);
  const [recsLoadingMore, setRecsLoadingMore] = useState(false);
  const [pageTab, setPageTab] = useState<"episodes" | "cast" | "details">(
    "episodes"
  );
  const desktop = !tv && (isDesktopApp() || process.env.NEXT_PUBLIC_DESKTOP === "1");
  const asPage = page || tv;
  const inParty = !!party;
  const canPlay = usePlaySurface();
  const canCast = useTvProxySurface();
  const canPartyEmbed = usePartyShareSurface();
  const { requestPlay, picker: tvTargetPicker } = useTvPlayRequest();

  useEffect(() => {
    const sync = () => setParty(getPartyPickSession());
    sync();
    return subscribePartyPickSession(sync);
  }, []);

  useEffect(() => {
    setLoading(true);
    setError(null);
    setRecommendations([]);
    void fetchCatalogDetail(media, id)
      .then((item) => {
        setDetail(item);
        const existing = getContinueWatching(media, id);
        if (media === "tv") {
          setSeason(existing?.season ?? 1);
          setEpisode(existing?.episode ?? 1);
        }
      })
      .catch((e) =>
        setError(e instanceof Error ? e.message : "Could not load title")
      )
      .finally(() => setLoading(false));
  }, [media, id]);

  const filterRecs = useCallback(
    (results: CatalogItem[] | undefined) =>
      (results ?? []).filter(
        (item) =>
          item?.id &&
          (!item.media_type || item.media_type === media) &&
          item.id !== id &&
          Boolean(item.poster_url)
      ),
    [media, id]
  );

  const mergeRecs = useCallback((prev: CatalogItem[], fresh: CatalogItem[]) => {
    const seen = new Set(prev.map((r) => `${r.media_type}:${r.id}`));
    const merged = [...prev];
    for (const item of fresh) {
      const key = `${item.media_type}:${item.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push(item);
    }
    return merged;
  }, []);

  useEffect(() => {
    let cancelled = false;
    setRecommendations([]);
    setRecsPage(1);
    setRecsTotalPages(1);
    setRecsSource("recommendations");
    setRecsHasMore(false);
    setRecsLoadingMore(false);
    void fetchCatalogRecommendations(media, id, 1)
      .then((list) => {
        if (cancelled) return;
        const items = filterRecs(list.results);
        setRecommendations(items);
        const page = list.page || 1;
        const total = Math.max(1, list.total_pages || 1);
        setRecsPage(page);
        setRecsTotalPages(total);
        setRecsHasMore(page < total || items.length >= 12);
      })
      .catch(() => {
        if (!cancelled) {
          setRecommendations([]);
          setRecsHasMore(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [media, id, filterRecs]);

  const loadMoreRecommendations = useCallback(() => {
    if (recsLoadingMore || !recsHasMore) return;
    setRecsLoadingMore(true);

    const normalize = (items: CatalogItem[]) =>
      filterRecs(items).map((item) => ({
        ...item,
        media_type: (item.media_type || media) as CatalogMediaType,
      }));

    void (async () => {
      try {
        let source = recsSource;
        let page = recsPage + 1;

        if (source === "recommendations" && page > recsTotalPages) {
          source = "similar";
          page = 1;
        }

        let list =
          source === "similar"
            ? await fetchCatalogSimilar(media, id, page)
            : await fetchCatalogRecommendations(media, id, page);
        let fresh = normalize(list.results);

        if (source === "recommendations" && fresh.length === 0) {
          source = "similar";
          page = 1;
          list = await fetchCatalogSimilar(media, id, 1);
          fresh = normalize(list.results);
        }

        setRecommendations((prev) => mergeRecs(prev, fresh));

        const nextPage = list.page || page;
        const nextTotal = Math.max(1, list.total_pages || 1);

        if (source === "recommendations" && nextPage >= nextTotal) {
          // Next press loads similar from page 1.
          setRecsSource("similar");
          setRecsPage(0);
          setRecsTotalPages(1);
          setRecsHasMore(true);
          return;
        }

        setRecsSource(source);
        setRecsPage(nextPage);
        setRecsTotalPages(nextTotal);
        setRecsHasMore(
          source === "recommendations"
            ? nextPage < nextTotal || fresh.length >= 12
            : nextPage < nextTotal && fresh.length > 0
        );
      } catch {
        setRecsHasMore(false);
      } finally {
        setRecsLoadingMore(false);
      }
    })();
  }, [
    recsLoadingMore,
    recsHasMore,
    recsSource,
    recsPage,
    recsTotalPages,
    media,
    id,
    filterRecs,
    mergeRecs,
  ]);

  useEffect(() => {
    if (media !== "tv") {
      setEpisodes([]);
      return;
    }
    setEpisodesLoading(true);
    void fetchTvSeason(id, season)
      .then((data) => {
        setEpisodes(data.episodes);
        setEpisode((prev) => {
          if (data.episodes.some((ep) => ep.episode_number === prev)) {
            return prev;
          }
          return data.episodes[0]?.episode_number ?? 1;
        });
      })
      .catch(() => setEpisodes([]))
      .finally(() => setEpisodesLoading(false));
  }, [media, id, season]);

  useEffect(() => {
    setBookmarked(isBookmarked(media, id));
    const sync = () => setBookmarked(isBookmarked(media, id));
    window.addEventListener("solo-bookmarks-changed", sync);
    return () => window.removeEventListener("solo-bookmarks-changed", sync);
  }, [media, id]);

  useEffect(() => {
    setWatched(isWatched(media, id));
    setContinuePrompt(false);
    return subscribeWatched(() => setWatched(isWatched(media, id)));
  }, [media, id]);

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" || e.key === "Backspace" || e.keyCode === 461) {
        try {
          if (document.fullscreenElement) {
            void document.exitFullscreen?.();
            return;
          }
        } catch {
          // ignore missing Fullscreen API on older webOS
        }
        if (trailerOpen) {
          e.preventDefault();
          setTrailerOpen(false);
          return;
        }
        // Backspace only when not typing; modal has no text fields.
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    // TV remote: land on Play / first action. Desktop: hover-only, no default selected.
    let focusTimer: number | undefined;
    if (tv) {
      focusTimer = window.setTimeout(() => {
        const target =
          playRef.current ||
          (document.querySelector(
            ".solo-title-actions [data-tv-card]"
          ) as HTMLElement | null);
        try {
          focusTvEl(target, { pageScroll: false });
        } catch {
          target?.focus?.({ preventScroll: true });
        }
      }, 80);
    } else if (typeof document !== "undefined") {
      const active = document.activeElement;
      if (
        active instanceof HTMLElement &&
        active.closest?.(".solo-title-overlay, .solo-title-panel")
      ) {
        active.blur();
      }
    }
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
      if (focusTimer != null) window.clearTimeout(focusTimer);
      try {
        if (document.fullscreenElement) {
          void document.exitFullscreen?.().catch(() => undefined);
        }
      } catch {
        // ignore
      }
    };
  }, [onClose, trailerOpen, canPlay, tv]);

  const openTrailer = () => {
    // Match movie watch: edge-to-edge stage + native/desktop fullscreen
    // (YouTube iframe FS is blocked inside the title panel).
    setTrailerOpen(true);
    window.setTimeout(() => {
      const layer = trailerLayerRef.current;
      if (layer) {
        void (async () => {
          try {
            await requestElementFullscreen(layer);
          } catch {
            /* CSS fixed inset still covers the viewport */
          }
          await setDesktopWatchFullscreen(true);
        })();
      }
      if (!tv) return;
      try {
        focusTvEl(
          document.getElementById("solo-title-trailer-close") as HTMLElement | null,
          { pageScroll: false }
        );
      } catch {
        document.getElementById("solo-title-trailer-close")?.focus?.();
      }
    }, 80);
  };

  const closeTrailer = () => {
    setTrailerOpen(false);
    void (async () => {
      await exitDocumentFullscreen().catch(() => undefined);
      await setDesktopWatchFullscreen(false);
    })();
    if (!tv) return;
    window.setTimeout(() => {
      try {
        focusTvEl(playRef.current, { pageScroll: false });
      } catch {
        playRef.current?.focus?.({ preventScroll: true });
      }
    }, 60);
  };

  useEffect(() => {
    if (!trailerOpen) return;
    return onFullscreenChange(() => {
      const active = getFullscreenElement() === trailerLayerRef.current;
      if (!active && trailerOpen) {
        // User left OS fullscreen (Esc) — close our layer too.
        setTrailerOpen(false);
        void setDesktopWatchFullscreen(false);
      }
    });
  }, [trailerOpen]);

  useEffect(() => {
    if (!trailerOpen) return;
    return () => {
      void exitDocumentFullscreen().catch(() => undefined);
      void setDesktopWatchFullscreen(false);
    };
  }, [trailerOpen]);

  const item = detail ?? seed;
  const kind = media === "tv" ? "TV Show" : "Movie";

  const toggleWatched = () => {
    if (!item) return;
    if (watched) {
      removeWatched(media, id);
      setWatched(false);
      setContinuePrompt(false);
      return;
    }
    markWatched(item, 1);
    setWatched(true);
    if (getContinueWatching(media, id)) {
      setContinuePrompt(true);
    }
  };

  const metaBits = useMemo(() => {
    if (!item) return [];
    const bits: string[] = [kind];
    if (item.year) bits.push(String(item.year));
    const rating = formatRating(item.rating);
    if (rating) bits.push(rating);
    const runtime = formatRuntime(item.runtime);
    if (runtime) bits.push(runtime);
    if (media === "tv" && item.seasons) {
      bits.push(`${item.seasons} season${item.seasons === 1 ? "" : "s"}`);
    }
    return bits;
  }, [item, kind, media]);

  /** Accent pills on the full title page. */
  const pageBadges = useMemo(() => {
    if (!item) return [] as { label: string; muted?: boolean }[];
    const badges: { label: string; muted?: boolean }[] = [];
    if (media === "tv" && detail?.episodes) {
      badges.push({ label: `${detail.episodes} EP` });
    } else if (media === "tv" && item.seasons) {
      badges.push({ label: `${item.seasons} SE` });
    }
    badges.push({ label: media === "tv" ? "TV" : "Movie" });
    if (detail?.status) badges.push({ label: detail.status });
    else if (kind && kind !== "TV Show" && kind !== "Movie") {
      badges.push({ label: kind });
    }
    if (item.year) badges.push({ label: String(item.year) });
    const rating =
      typeof item.rating === "number" ? item.rating : Number(item.rating);
    if (Number.isFinite(rating) && rating > 0) {
      badges.push({ label: `${Math.round(rating * 10)}%`, muted: true });
    }
    return badges;
  }, [item, detail, media, kind]);

  const titleContentKind = useMemo((): "anime" | "general" | undefined => {
    if (typeof window !== "undefined") {
      try {
        if (
          new URLSearchParams(window.location.search).get("content") === "anime"
        ) {
          return "anime";
        }
      } catch {
        /* ignore */
      }
    }
    return (
      (seed as { contentKind?: "anime" | "general" } | null | undefined)
        ?.contentKind || undefined
    );
  }, [seed]);

  const genreNames = useMemo(
    () =>
      (detail?.genres || [])
        .map((g) => g?.name)
        .filter((name): name is string => Boolean(name)),
    [detail?.genres]
  );

  const originalTitle =
    detail?.original_title &&
    detail.original_title !== (detail.title || item?.title)
      ? detail.original_title
      : null;

  const overviewText = detail?.overview || seed?.overview || null;

  useEffect(() => {
    if (!asPage) return;
    if (media === "tv") setPageTab("episodes");
    else if (detail?.cast && detail.cast.length > 0) setPageTab("cast");
    else setPageTab("details");
  }, [asPage, media, id, detail?.cast]);

  const facts = useMemo(() => {
    if (!detail) return [];
    try {
      const rows: { label: string; value: string | null | undefined }[] = [
        { label: "Status", value: detail.status },
        { label: "Released", value: detail.release_date },
        {
          label: "Original title",
          value:
            detail.original_title && detail.original_title !== detail.title
              ? detail.original_title
              : null,
        },
        {
          label: "Language",
          value:
            detail.spoken_languages?.[0]?.english_name ||
            detail.original_language?.toUpperCase() ||
            null,
        },
        {
          label: "Countries",
          value: detail.origin_country?.join(", ") || null,
        },
        {
          label: "Votes",
          value: formatNumber(detail.vote_count),
        },
        {
          label: "Popularity",
          value:
            detail.popularity != null && Number.isFinite(Number(detail.popularity))
              ? Number(detail.popularity).toFixed(1)
              : null,
        },
        { label: "IMDb", value: detail.imdb_id },
        {
          label: "Episodes",
          value:
            media === "tv" && detail.episodes
              ? String(detail.episodes)
              : null,
        },
        { label: "Budget", value: formatMoney(detail.budget) },
        { label: "Revenue", value: formatMoney(detail.revenue) },
        {
          label: "Studios",
          value:
            detail.production_companies
              ?.map((c) => c?.name)
              .filter(Boolean)
              .join(", ") || null,
        },
        {
          label: "Networks",
          value:
            detail.networks
              ?.map((n) => n?.name)
              .filter(Boolean)
              .join(", ") || null,
        },
      ];
      return rows.filter((r) => r.value);
    } catch {
      return [];
    }
  }, [detail, media]);

  const resume = getContinueWatching(media, id);
  const playSeason = media === "tv" ? season : 1;
  const playEpisode = media === "tv" ? episode : 1;
  const sameResumeEpisode =
    media !== "tv" ||
    (resume?.season === playSeason && resume?.episode === playEpisode);
  const queueTitleAt = async (s = playSeason, e = playEpisode) => {
    if (!party || queueBusy) return;
    const seed = detail ?? item;
    if (!seed) return;
    if (media === "tv") {
      setSeason(s);
      setEpisode(e);
    }
    setQueueBusy(true);
    setQueueMessage(null);
    try {
      const fromQuery =
        typeof window !== "undefined" &&
        new URLSearchParams(window.location.search).get("content") === "anime"
          ? ("anime" as const)
          : undefined;
      const contentKind =
        fromQuery ||
        (seed as { contentKind?: "anime" | "general" } | null | undefined)
          ?.contentKind ||
        undefined;
      const result = await addTitleToPartyQueue({
        media,
        id,
        title: seed.title,
        season: s,
        episode: e,
        contentKind,
        genres: detail?.genres || seed?.genres,
        originalLanguage:
          detail?.original_language || seed?.original_language || null,
        session: party,
      });
      setQueueMessage(
        result.queued
          ? `Added to queue${
              result.queuePosition != null ? ` (#${result.queuePosition})` : ""
            }`
          : "Now playing in the party"
      );
    } catch (err) {
      setQueueMessage(
        err instanceof Error ? err.message : "Could not add to queue"
      );
    } finally {
      setQueueBusy(false);
    }
  };

  const playAt = (s = playSeason, e = playEpisode) => {
    if (!canPlay) return;
    if (party) {
      void queueTitleAt(s, e);
      return;
    }
    const seed = detail ?? item;
    const sameEp =
      media !== "tv" || (resume?.season === s && resume?.episode === e);
    const resumeAt =
      sameEp && resume && resume.currentTime > 5 ? resume.currentTime : 0;
    // Appear in Continue Watching as soon as Play is pressed.
    if (seed) {
      upsertContinueWatching({
        item: seed,
        season: s,
        episode: e,
        currentTime: resumeAt,
        duration: sameEp && resume ? resume.duration : 0,
        force: true,
        preservePosition: true,
      });
    }
    if (media === "tv") {
      setSeason(s);
      setEpisode(e);
    }
    const content =
      typeof window !== "undefined" &&
      new URLSearchParams(window.location.search).get("content") === "anime"
        ? ("anime" as const)
        : undefined;
    navigateToSoloWatch(media, id, s, e, resumeAt > 0 ? resumeAt : undefined, {
      contentKind: content,
    });
  };

  const play = () => playAt();
  const canContinue =
    sameResumeEpisode && !!resume && resume.currentTime > 5;
  const playLabel = inParty
    ? queueBusy
      ? "Adding…"
      : media === "tv"
        ? `Add S${playSeason}E${playEpisode} to queue`
        : "Add to queue"
    : canContinue
      ? media === "tv"
        ? `Continue S${playSeason}E${playEpisode}`
        : "Continue Watching"
      : asPage
        ? "Watch Now"
        : media === "tv"
          ? `Play S${playSeason}E${playEpisode}`
          : "Play Now";
  const tvPlayLabel = canContinue ? "Continue on TV" : "Play on TV";

  const openShareParty = () => {
    const seed = detail ?? item;
    if (!seed) return;
    const fromQuery =
      typeof window !== "undefined" &&
      new URLSearchParams(window.location.search).get("content") === "anime"
        ? ("anime" as const)
        : undefined;
    const contentKind =
      fromQuery ||
      (seed as { contentKind?: "anime" | "general" } | null | undefined)
        ?.contentKind ||
      undefined;
    setShareTitle({
      media,
      id,
      title: seed.title,
      poster_url: seed.poster_url,
      season: playSeason,
      episode: playEpisode,
      contentKind,
      genres: detail?.genres || seed?.genres,
      originalLanguage:
        detail?.original_language || seed?.original_language || null,
    });
    setShareOpen(true);
  };

  const sendToTvAt = async (s = playSeason, e = playEpisode) => {
    if (!canCast) return;
    setTvBusy(true);
    setTvMessage(null);
    setTvError(null);
    if (media === "tv") {
      setSeason(s);
      setEpisode(e);
    }
    try {
      const seed = detail ?? item;
      const fromQuery =
        typeof window !== "undefined" &&
        new URLSearchParams(window.location.search).get("content") === "anime"
          ? ("anime" as const)
          : undefined;
      const contentKind =
        fromQuery ||
        (seed as { contentKind?: "anime" | "general" } | null | undefined)
          ?.contentKind ||
        undefined;
      if (seed) {
        const sameEp =
          media !== "tv" ||
          (resume?.season === s && resume?.episode === e);
        const resumeAt =
          sameEp && resume && resume.currentTime > 5 ? resume.currentTime : 0;
        upsertContinueWatching({
          item: seed,
          season: s,
          episode: e,
          currentTime: resumeAt,
          duration: sameEp && resume ? resume.duration || 0 : 0,
          force: true,
          preservePosition: true,
          contentKind,
        });
      }
      await requestPlay(media, id, s, e, undefined, {
        title: seed?.title || detail?.title || item?.title,
        poster_url:
          seed?.poster_url ?? detail?.poster_url ?? item?.poster_url ?? null,
        contentKind,
        genres: detail?.genres || seed?.genres,
        originalLanguage:
          detail?.original_language || seed?.original_language || null,
        server: getActivePluginPreferredServer(),
      });
      // Close details so the cast bar is front and center (like a cast session).
      if (!asPage) onClose();
      else setTvMessage("Playing on TV · use the bar below to control");
    } catch (err) {
      if (isPlayOnTvError(err) && err.message === "Cancelled") {
        // User closed the multi-TV picker.
      } else if (isPlayOnTvError(err) || err instanceof Error) {
        setTvError(err);
      } else {
        setTvError(new Error("Could not play on TV"));
      }
    } finally {
      setTvBusy(false);
    }
  };
  const sendToTv = () => sendToTvAt();

  return (
    <div
      className={`solo-title-overlay ${asPage ? "solo-title-page" : ""}`}
      role="dialog"
      aria-modal
      aria-label={item?.title ? `${item.title} details` : "Title details"}
      onClick={(e) => {
        if (asPage) return;
        // Magic Remote: the click that opened us can land on the new overlay.
        if (openedAt && Date.now() - openedAt < 700) return;
        if (e.target === e.currentTarget) dismissBackdrop();
      }}
      onMouseUp={(e) => {
        if (asPage) return;
        if (openedAt && Date.now() - openedAt < 700) {
          e.preventDefault();
          e.stopPropagation();
        }
      }}
      onPointerUp={(e) => {
        if (asPage) return;
        if (openedAt && Date.now() - openedAt < 700) {
          e.preventDefault();
          e.stopPropagation();
        }
      }}
    >
      <div className="solo-title-panel">
        {/* Hero only: backdrop + poster + description. BG ends here. */}
        <div className="solo-title-hero">
          {(item?.backdrop_url || item?.poster_url) && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={item.backdrop_url || item.poster_url || ""}
              alt=""
              className="solo-title-bg"
              aria-hidden
            />
          )}
          <div className="solo-title-fade" />

          <div className="solo-title-toolbar" data-tv-zone="title-close">
            <button
              type="button"
              className="solo-title-close"
              data-tv-card="1"
              aria-label="Back"
              title="Back"
              onClick={onClose}
            >
              <IconBack />
            </button>
            {!tv && !asPage ? (
              <div className="solo-title-toolbar-actions">
                <button
                  type="button"
                  className={`solo-title-bookmark-btn ${
                    bookmarked ? "is-active" : ""
                  }`}
                  data-oxide="bookmark"
                  aria-label={bookmarked ? "Remove bookmark" : "Bookmark"}
                  aria-pressed={bookmarked}
                  data-tv-card="1"
                  title={bookmarked ? "Bookmarked" : "Bookmark"}
                  onClick={() => {
                    if (!item) return;
                    setBookmarked(toggleBookmark(item));
                  }}
                >
                  <IconBookmarks />
                </button>
                <button
                  type="button"
                  className={`solo-title-bookmark-btn ${
                    watched ? "is-active" : ""
                  }`}
                  data-oxide="watched"
                  aria-label={watched ? "Remove watched" : "Mark as watched"}
                  aria-pressed={watched}
                  data-tv-card="1"
                  title={watched ? "Watched" : "Mark as watched"}
                  onClick={toggleWatched}
                >
                  <IconEye />
                </button>
              </div>
            ) : null}
          </div>

          <div className="solo-title-body solo-title-body-hero">
            <div className="solo-title-main">
              {item?.poster_url && (
                <div className="solo-title-poster">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={item.poster_url} alt="" />
                </div>
              )}

              <div className="solo-title-copy">
                {asPage ? (
                  <div className="solo-title-badges" aria-label="Title badges">
                    {pageBadges.map((bit) => (
                      <span
                        key={bit.label}
                        className={`solo-title-badge${
                          bit.muted ? " is-muted" : ""
                        }`}
                      >
                        {bit.label}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="solo-title-kicker">
                    {metaBits.map((bit, i) => (
                      <span key={`${bit}-${i}`}>
                        {i > 0 && (
                          <span className="solo-hero-tag-sep" aria-hidden>
                            ·
                          </span>
                        )}
                        <span className="solo-hero-tag">{bit}</span>
                      </span>
                    ))}
                  </p>
                )}
                {asPage && originalTitle && (
                  <p className="solo-title-original">{originalTitle}</p>
                )}
                <h2 className="solo-title-heading">
                  {item?.title ?? (loading ? "Loading…" : "Untitled")}
                </h2>
                {!asPage && detail?.tagline && (
                  <p className="solo-title-tagline">{detail.tagline}</p>
                )}
                {asPage && genreNames.length > 0 ? (
                  <div className="solo-title-genre-list" aria-label="Genres">
                    {genreNames.map((name) => (
                      <span key={name} className="solo-title-genre">
                        {name}
                      </span>
                    ))}
                  </div>
                ) : detail?.genres && detail.genres.length > 0 ? (
                  <p className="solo-title-genres">
                    {genreNames.join(" · ")}
                  </p>
                ) : null}

                {asPage && overviewText && (
                  <p className="solo-title-overview solo-title-overview-hero">
                    {overviewText}
                  </p>
                )}

                <div className="solo-title-actions" data-tv-zone="title-actions">
                  {canPlay && (
                    <button
                      ref={playRef}
                      id="solo-title-play"
                      type="button"
                      className="solo-btn-primary"
                      data-oxide="play"
                      data-tv-card="1"
                      disabled={queueBusy}
                      onClick={play}
                    >
                      {asPage ? (
                        <>
                          <IconPlay />
                          <span>{playLabel}</span>
                        </>
                      ) : (
                        playLabel
                      )}
                    </button>
                  )}
                  {asPage && !tv && item ? (
                    <>
                      <button
                        type="button"
                        className={`solo-btn-secondary solo-btn-icon${
                          bookmarked ? " is-active" : ""
                        }`}
                        data-oxide="bookmark"
                        data-tv-card="1"
                        title={bookmarked ? "Bookmarked" : "Bookmark"}
                        aria-label={bookmarked ? "Remove bookmark" : "Bookmark"}
                        aria-pressed={bookmarked}
                        onClick={() => setBookmarked(toggleBookmark(item))}
                      >
                        <IconBookmarks />
                      </button>
                      <button
                        type="button"
                        className={`solo-btn-secondary solo-btn-icon${
                          watched ? " is-active" : ""
                        }`}
                        data-oxide="watched"
                        data-tv-card="1"
                        title={watched ? "Watched" : "Mark as watched"}
                        aria-label={
                          watched ? "Remove watched" : "Mark as watched"
                        }
                        aria-pressed={watched}
                        onClick={toggleWatched}
                      >
                        <IconEye />
                      </button>
                    </>
                  ) : null}
                  {inParty && party && (
                    <button
                      type="button"
                      className="solo-btn-secondary"
                      data-oxide="back-to-room"
                      data-tv-card="1"
                      onClick={() => navigateBackToPartyRoom(party)}
                    >
                      Back to room
                    </button>
                  )}
                  {detail?.trailer_key && (
                    <button
                      type="button"
                      className="solo-btn-secondary solo-title-trailer-btn"
                      data-oxide="trailer"
                      data-tv-card="1"
                      title="Trailer"
                      aria-label="Trailer"
                      onClick={openTrailer}
                    >
                      <IconTrailer />
                      <span>Trailer</span>
                    </button>
                  )}
                  {desktop && !inParty && canPartyEmbed && (
                    <button
                      type="button"
                      className="solo-btn-secondary solo-btn-icon"
                      data-oxide="share-party"
                      data-tv-card="1"
                      title="Share party"
                      aria-label="Share party"
                      onClick={openShareParty}
                    >
                      <IconParty />
                    </button>
                  )}
                  {desktop && !inParty && canCast && (
                    <button
                      type="button"
                      className="solo-btn-secondary solo-btn-icon"
                      data-oxide="play-tv"
                      data-tv-card="1"
                      disabled={tvBusy}
                      title={tvBusy ? "Sending…" : tvPlayLabel}
                      aria-label={tvBusy ? "Sending to TV" : tvPlayLabel}
                      onClick={() => void sendToTv()}
                    >
                      <IconTv />
                    </button>
                  )}
                </div>
                {continuePrompt ? (
                  <div
                    className="solo-title-continue-prompt"
                    role="status"
                    aria-live="polite"
                  >
                    <p className="solo-title-continue-prompt-copy">
                      Remove from Continue Watching?
                    </p>
                    <div className="solo-title-continue-prompt-actions">
                      <button
                        type="button"
                        className="solo-btn-secondary"
                        data-tv-card="1"
                        onClick={() => setContinuePrompt(false)}
                      >
                        Keep
                      </button>
                      <button
                        type="button"
                        className="solo-btn-primary"
                        data-tv-card="1"
                        onClick={() => {
                          removeContinueWatching(media, id);
                          setContinuePrompt(false);
                        }}
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                ) : null}
                {queueMessage && (
                  <p
                    className={`mt-2 text-sm ${
                      queueMessage.toLowerCase().match(/could not|failed/)
                        ? "solo-error"
                        : "solo-muted"
                    }`}
                  >
                    {queueMessage}
                  </p>
                )}
                {tvMessage && !tvError && (
                  <p className="mt-2 text-sm solo-muted">{tvMessage}</p>
                )}
                {tvError && (
                  <SoloTvReadyPrompt
                    className="mt-3"
                    error={tvError}
                    onProxyStarted={() => {
                      setTvError(null);
                      setTvMessage("TV proxy is online. Try Play on TV again.");
                    }}
                  />
                )}

                {error && <p className="solo-error mt-3">{error}</p>}
                {loading && !overviewText && (
                  <p className="solo-muted mt-3">Loading TMDB details…</p>
                )}
                {!asPage && overviewText && (
                  <section className="solo-title-section solo-title-about">
                    <h3>About</h3>
                    <p className="solo-title-overview">{overviewText}</p>
                  </section>
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="solo-title-body solo-title-body-rest">
          {asPage && (
            <nav className="solo-title-tabs" aria-label="Title sections">
              {media === "tv" && (
                <button
                  type="button"
                  className={`solo-title-tab${pageTab === "episodes" ? " is-active" : ""}`}
                  aria-pressed={pageTab === "episodes"}
                  onClick={() => setPageTab("episodes")}
                >
                  Episodes
                </button>
              )}
              {(detail?.cast?.length || 0) > 0 && (
                <button
                  type="button"
                  className={`solo-title-tab${pageTab === "cast" ? " is-active" : ""}`}
                  aria-pressed={pageTab === "cast"}
                  onClick={() => setPageTab("cast")}
                >
                  Characters
                </button>
              )}
              <button
                type="button"
                className={`solo-title-tab${pageTab === "details" ? " is-active" : ""}`}
                aria-pressed={pageTab === "details"}
                onClick={() => setPageTab("details")}
              >
                Details
              </button>
            </nav>
          )}

          {((asPage && pageTab === "episodes") || !asPage) && media === "tv" && (
            <section className="solo-title-section solo-title-episodes">
              {!asPage && <h3>Episodes</h3>}
              <SoloSeriesPicker
                detail={detail}
                season={season}
                episode={episode}
                episodes={episodes}
                loading={loading || episodesLoading}
                tv={tv}
                embedded
                onSeasonChange={(s) => {
                  setSeason(s);
                  const resume = getContinueWatching(media, id);
                  if (resume?.season === s && (resume.episode ?? 0) > 0) {
                    setEpisode(resume.episode ?? 1);
                  } else {
                    setEpisode(1);
                  }
                }}
                onEpisodeChange={setEpisode}
                onEpisodePlay={
                  canPlay ? (epNum) => playAt(season, epNum) : undefined
                }
                onEpisodeSendToTv={
                  desktop && canCast
                    ? (epNum) => {
                        void sendToTvAt(season, epNum);
                      }
                    : undefined
                }
                playLabel={
                  inParty
                    ? `Add S${season}E${episode} to queue`
                    : undefined
                }
              />
            </section>
          )}

          {/* Desktop: inline preview; expand uses our fullscreen layer (YouTube FS is blocked in-app). */}
          {((asPage && pageTab === "details") || !asPage) &&
            detail?.trailer_key &&
            !tv && (
              <section
                ref={trailerSectionRef}
                className="solo-title-section"
                id="solo-title-trailer"
              >
                <div className="solo-title-trailer-head">
                  <h3>{detail.trailer_name || "Trailer"}</h3>
                  <button
                    type="button"
                    className="solo-btn-secondary solo-title-trailer-expand"
                    onClick={openTrailer}
                  >
                    Fullscreen
                  </button>
                </div>
                <div className="solo-title-trailer">
                  <iframe
                    title={detail.trailer_name || "Trailer"}
                    src={`https://www.youtube.com/embed/${detail.trailer_key}?rel=0&modestbranding=1&playsinline=1`}
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                    referrerPolicy="strict-origin-when-cross-origin"
                  />
                </div>
              </section>
            )}

          {((asPage && pageTab === "cast") || !asPage) &&
            detail?.cast &&
            detail.cast.length > 0 && (
              <section className="solo-title-section" data-tv-zone="title-cast">
                {!asPage && <h3>Cast</h3>}
                <div className="solo-title-cast">
                  {detail.cast.map((person) => (
                    <button
                      key={`${person.id}-${person.character ?? ""}`}
                      type="button"
                      className="solo-title-person"
                      data-tv-card="1"
                      tabIndex={0}
                      aria-label={`${person.name}${person.character ? `, ${person.character}` : ""}`}
                    >
                      <div className="solo-title-person-avatar">
                        {person.profile_url ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={person.profile_url} alt="" loading="lazy" />
                        ) : (
                          <span aria-hidden>
                            {(person.name || "?").slice(0, 1)}
                          </span>
                        )}
                      </div>
                      <p className="solo-title-person-name">{person.name}</p>
                      {person.character && (
                        <p className="solo-title-person-role">
                          {person.character}
                        </p>
                      )}
                    </button>
                  ))}
                </div>
              </section>
            )}

          {((asPage && pageTab === "details") || !asPage) &&
            detail?.crew &&
            detail.crew.length > 0 && (
              <section className="solo-title-section" data-tv-zone="title-crew">
                <h3>Crew</h3>
                <div className="solo-title-cast">
                  {detail.crew.map((person) => (
                    <button
                      key={`${person.id}-${person.job ?? ""}`}
                      type="button"
                      className="solo-title-person"
                      data-tv-card="1"
                      tabIndex={0}
                      aria-label={`${person.name}${person.job ? `, ${person.job}` : ""}`}
                    >
                      <div className="solo-title-person-avatar">
                        {person.profile_url ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={person.profile_url} alt="" loading="lazy" />
                        ) : (
                          <span aria-hidden>
                            {(person.name || "?").slice(0, 1)}
                          </span>
                        )}
                      </div>
                      <p className="solo-title-person-name">{person.name}</p>
                      {person.job && (
                        <p className="solo-title-person-role">{person.job}</p>
                      )}
                    </button>
                  ))}
                </div>
              </section>
            )}

          {((asPage && pageTab === "details") || !asPage) && facts.length > 0 && (
            <section className="solo-title-section" data-tv-zone="title-facts">
              <h3>Details from TMDB</h3>
              <dl className="solo-title-facts">
                {facts.map((f) => (
                  <Fact key={f.label} label={f.label} value={f.value} />
                ))}
              </dl>
            </section>
          )}

          {recommendations.length > 0 && (
            <section className="solo-title-section solo-title-recs">
              <SoloMediaRow
                title={asPage ? "Recommendations" : `If you liked ${detail?.title || seed?.title || "this"}, you might also like...`}
                items={recommendations}
                tvZone="title-recs"
                contentKind={titleContentKind}
                endSlot={
                  recsHasMore ? (
                    <button
                      type="button"
                      className="solo-title-recs-load"
                      data-tv-card="1"
                      disabled={recsLoadingMore}
                      onClick={loadMoreRecommendations}
                    >
                      <span className="solo-title-recs-load-label">
                        {recsLoadingMore ? "Loading…" : "Load more"}
                      </span>
                    </button>
                  ) : null
                }
              />
            </section>
          )}
        </div>
      </div>

      {trailerOpen &&
        detail?.trailer_key &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={trailerLayerRef}
            className={`solo-title-trailer-layer ${tv ? "" : "is-desktop"}`}
            data-tv-zone="title-trailer"
            role="dialog"
            aria-modal
            aria-label="Trailer"
          >
            <button
              id="solo-title-trailer-close"
              type="button"
              className="solo-btn-secondary solo-title-trailer-close"
              data-tv-card="1"
              onClick={closeTrailer}
            >
              Close
            </button>
            <div className="solo-title-trailer solo-title-trailer-tv">
              <iframe
                title={detail.trailer_name || "Trailer"}
                src={`https://www.youtube.com/embed/${detail.trailer_key}?rel=0&modestbranding=1&playsinline=0&fs=0&autoplay=1`}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
                allowFullScreen
                referrerPolicy="strict-origin-when-cross-origin"
              />
            </div>
          </div>,
          document.body
        )}

      {desktop && (
        <SoloSharePartyModal
          open={shareOpen}
          title={shareTitle}
          onClose={() => {
            setShareOpen(false);
            setShareTitle(null);
          }}
        />
      )}
      {tvTargetPicker}
    </div>
  );
}

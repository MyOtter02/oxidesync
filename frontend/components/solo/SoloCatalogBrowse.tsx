"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { SoloCatalogLoading } from "@/components/solo/SoloCatalogLoading";
import { SoloMediaCard } from "@/components/solo/SoloMediaCard";
import { SoloMediaRow } from "@/components/solo/SoloMediaRow";
import { SoloShell } from "@/components/solo/SoloShell";
import type { SoloTab } from "@/components/solo/SoloBottomNav";
import { useTvMode } from "@/hooks/useTvMode";
import {
  fetchCatalogAnime,
  fetchCatalogDiscover,
  fetchCatalogDiscoverAnime,
  fetchCatalogHome,
  peekCatalogAnime,
  peekCatalogHome,
  subscribeCatalogHome,
  type CatalogAnimeHome,
  type CatalogHome,
  type CatalogItem,
  type CatalogMediaType,
  type DiscoverSort,
} from "@/lib/catalog";
import {
  fetchBecauseYouWatchedRows,
  type BecauseScope,
  type BecauseYouWatchedRow,
} from "@/lib/soloBecauseYouWatched";
import { subscribeWatched } from "@/lib/soloWatched";
import { focusTvEl, useTvHomeFocusRail } from "@/lib/tvFocus";

type ViewMode = "browse" | "curated";

const SORT_OPTIONS: { id: DiscoverSort; label: string }[] = [
  { id: "popular", label: "Most Popular" },
  { id: "trending", label: "Trending" },
  { id: "rating", label: "Top Rated" },
  { id: "newest", label: "Newest" },
  { id: "revenue", label: "Box Office" },
];

export interface SoloCatalogBrowseProps {
  active: SoloTab;
  /** Locked catalog type for Movies / TV. Anime starts on TV series. */
  media: CatalogMediaType;
  title: string;
  subtitle: string;
  /** Anime: AniList browse + curated rows (TMDB ja+animation fallback). */
  mode?: "standard" | "anime";
  /** When false, render catalog only (parent already provides SoloShell). */
  embedShell?: boolean;
}

export function SoloCatalogBrowse({
  active,
  media: lockedMedia,
  title,
  subtitle,
  mode = "standard",
  embedShell = true,
}: SoloCatalogBrowseProps) {
  const tv = useTvMode();
  const animeMode = mode === "anime";
  const [viewMode, setViewMode] = useState<ViewMode>("curated");
  const [media, setMedia] = useState<CatalogMediaType>(lockedMedia);
  const [sort, setSort] = useState<DiscoverSort>("popular");
  const [sortOpen, setSortOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [genre, setGenre] = useState<number | null>(null);
  const [genres, setGenres] = useState<{ id: number; name: string }[]>(() =>
    animeMode ? [] : peekCatalogHome()?.genres ?? []
  );
  const [items, setItems] = useState<CatalogItem[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalResults, setTotalResults] = useState(0);
  const [home, setHome] = useState<CatalogHome | null>(() =>
    animeMode ? null : peekCatalogHome()
  );
  const [animeHome, setAnimeHome] = useState<CatalogAnimeHome | null>(() =>
    animeMode ? peekCatalogAnime() : null
  );
  const [becauseRows, setBecauseRows] = useState<BecauseYouWatchedRow[]>([]);
  const [loading, setLoading] = useState(() => {
    if (animeMode) return !peekCatalogAnime();
    return !peekCatalogHome();
  });
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const gridRef = useRef<HTMLDivElement | null>(null);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const loadingMoreRef = useRef(false);
  const pageRef = useRef(1);
  const totalPagesRef = useRef(1);

  useEffect(() => {
    if (!animeMode) setMedia(lockedMedia);
  }, [lockedMedia, animeMode]);

  useEffect(() => {
    setGenre(null);
  }, [media, animeMode]);

  const sortLabel = useMemo(
    () => SORT_OPTIONS.find((o) => o.id === sort)?.label ?? "Most Popular",
    [sort]
  );

  const sortOptions = useMemo(() => {
    if (animeMode) {
      return SORT_OPTIONS.filter((o) =>
        o.id === "popular" ||
        o.id === "trending" ||
        o.id === "rating" ||
        o.id === "newest"
      );
    }
    return SORT_OPTIONS.filter(
      (o) =>
        o.id === "popular" ||
        o.id === "trending" ||
        o.id === "rating" ||
        o.id === "newest" ||
        (o.id === "revenue" && media === "movie")
    );
  }, [media, animeMode]);

  const activeGenreName = useMemo(() => {
    if (genre == null) return null;
    return genres.find((g) => g.id === genre)?.name ?? null;
  }, [genre, genres]);

  useEffect(() => {
    pageRef.current = page;
  }, [page]);
  useEffect(() => {
    totalPagesRef.current = totalPages;
  }, [totalPages]);
  useEffect(() => {
    loadingMoreRef.current = loadingMore;
  }, [loadingMore]);

  const loadBrowse = useCallback(
    async (nextPage: number, append: boolean) => {
      if (append) {
        if (loadingMoreRef.current) return;
        if (nextPage > totalPagesRef.current) return;
        setLoadingMore(true);
        loadingMoreRef.current = true;
      } else {
        setLoading(true);
      }
      setError(null);
      try {
        const sortSafe =
          sort === "revenue" && (animeMode || media === "tv")
            ? "popular"
            : sort;
        const data = animeMode
          ? await fetchCatalogDiscoverAnime({
              media,
              sort: sortSafe,
              page: nextPage,
              genre,
              genreName: activeGenreName,
            })
          : await fetchCatalogDiscover({
              media,
              sort: sortSafe,
              genre,
              page: nextPage,
            });
        setPage(data.page);
        pageRef.current = data.page;
        setTotalPages(data.total_pages);
        totalPagesRef.current = data.total_pages;
        setTotalResults(data.total_results ?? data.results.length);
        if (data.genres?.length) {
          setGenres(data.genres);
        }
        setItems((prev) =>
          append ? [...prev, ...data.results] : data.results
        );
      } catch (e) {
        setError(e instanceof Error ? e.message : `Could not load ${title}`);
      } finally {
        setLoading(false);
        setLoadingMore(false);
        loadingMoreRef.current = false;
      }
    },
    [media, sort, genre, activeGenreName, animeMode, title]
  );

  useEffect(() => {
    if (!animeMode) return;
    let cancelled = false;
    void import("@/lib/anilistClient")
      .then(({ clientAniListGenres }) => clientAniListGenres())
      .then((list) => {
        if (!cancelled && list.length > 0) setGenres(list);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [animeMode]);

  const loadNextSection = useCallback(() => {
    if (viewMode !== "browse") return;
    if (loadingMoreRef.current) return;
    const next = pageRef.current + 1;
    if (next > totalPagesRef.current) return;
    void loadBrowse(next, true);
  }, [loadBrowse, viewMode]);

  const becauseScope: BecauseScope = animeMode
    ? "anime"
    : lockedMedia === "tv"
      ? "tv"
      : "movie";

  const loadBecause = useCallback(() => {
    void fetchBecauseYouWatchedRows(becauseScope)
      .then(setBecauseRows)
      .catch(() => setBecauseRows([]));
  }, [becauseScope]);

  useEffect(() => {
    let cancelled = false;
    if (animeMode) {
      const cached = peekCatalogAnime();
      if (cached) {
        setAnimeHome(cached);
        setLoading(false);
      }
      void fetchCatalogAnime()
        .then((data) => {
          if (!cancelled) setAnimeHome(data);
        })
        .catch(() => undefined)
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    } else {
      const cached = peekCatalogHome();
      if (cached) {
        setHome(cached);
        if (cached.genres?.length) setGenres(cached.genres);
        setLoading(false);
      }
      void fetchCatalogHome()
        .then((data) => {
          if (cancelled) return;
          setHome(data);
          if (data.genres?.length) setGenres(data.genres);
        })
        .catch(() => undefined)
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }
    loadBecause();
    return () => {
      cancelled = true;
    };
  }, [animeMode, loadBecause]);

  useEffect(() => {
    if (animeMode) return;
    return subscribeCatalogHome((data) => {
      setHome(data);
      if (data.genres?.length) setGenres(data.genres);
    });
  }, [animeMode]);

  useEffect(() => {
    return subscribeWatched(() => {
      loadBecause();
    });
  }, [loadBecause]);

  useEffect(() => {
    if (!sortOpen && !filtersOpen) return;
    const onDoc = (ev: MouseEvent | TouchEvent) => {
      const target = ev.target as Node | null;
      if (!target) return;
      const menu = (target as Element).closest?.(".solo-discover-menu");
      if (menu) return;
      setSortOpen(false);
      setFiltersOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("touchstart", onDoc);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("touchstart", onDoc);
    };
  }, [sortOpen, filtersOpen]);

  useEffect(() => {
    if (viewMode !== "browse") return;
    setItems([]);
    void loadBrowse(1, false);
  }, [viewMode, loadBrowse]);

  const browseHeading = useMemo(() => {
    if (genre != null) {
      return genres.find((g) => g.id === genre)?.name ?? sortLabel;
    }
    return sortLabel;
  }, [genre, genres, sortLabel]);

  useEffect(() => {
    if (viewMode !== "browse") return;
    const node = sentinelRef.current;
    if (!node) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) loadNextSection();
      },
      { root: null, rootMargin: "320px 0px", threshold: 0 }
    );
    io.observe(node);
    return () => io.disconnect();
  }, [viewMode, loadNextSection, items.length]);

  useEffect(() => {
    if (!tv || viewMode !== "browse") return;
    const grid = gridRef.current;
    if (!grid) return;
    const onNeedMore = () => loadNextSection();
    grid.addEventListener("oxide-tv-need-more", onNeedMore);
    return () => grid.removeEventListener("oxide-tv-need-more", onNeedMore);
  }, [tv, viewMode, loadNextSection, items.length]);

  const curatedRows = useMemo(() => {
    const because = becauseRows.map((row) => ({
      id: row.id,
      title: row.title,
      ranked: row.ranked,
      items: row.items,
    }));

    if (animeMode) {
      if (!animeHome) return because;
      return [
        ...because,
        {
          id: "anime_trending",
          title: "Trending Now",
          ranked: false,
          items: animeHome.trending ?? [],
        },
        {
          id: "anime_top_series",
          title: "Top Anime Series",
          ranked: true,
          items: animeHome.popular_tv ?? [],
        },
        {
          id: "anime_top_movies",
          title: "Top Anime Movies",
          ranked: true,
          items: animeHome.popular_movies ?? [],
        },
        {
          id: "anime_rated_series",
          title: "Top Rated Series",
          ranked: false,
          items: animeHome.top_rated_tv ?? [],
        },
        {
          id: "anime_rated_movies",
          title: "Top Rated Movies",
          ranked: false,
          items: animeHome.top_rated_movies ?? [],
        },
        {
          id: "anime_newest",
          title: "Newest Releases",
          ranked: false,
          items: animeHome.newest ?? [],
        },
        {
          id: "anime_favourites",
          title: "Most Favourited",
          ranked: false,
          items: animeHome.favourites ?? [],
        },
      ].filter((r) => r.items.length > 0);
    }

    if (!home) return because;
    if (media === "tv") {
      return [
        ...because,
        {
          id: "top10_tv",
          title: "Top 10 TV",
          ranked: true,
          items: home.top10?.tv ?? [],
        },
        {
          id: "tv_popular",
          title: "Popular TV",
          ranked: false,
          items: home.rows.find((r) => r.id === "tv_popular")?.items ?? [],
        },
        ...home.rows
          .filter((r) => r.id !== "tv_popular" && r.id !== "top10")
          .filter((r) =>
            r.items.some((item) => item.media_type === "tv")
          )
          .map((r) => ({
            ...r,
            items: r.items.filter((item) => item.media_type === "tv"),
          })),
      ].filter((r) => r.items.length > 0);
    }
    return [
      ...because,
      {
        id: "top10",
        title: "Top 10",
        ranked: true,
        items: home.top10?.movies ?? [],
      },
      ...home.rows
        .filter((r) => r.id !== "tv_popular")
        .map((r) => ({
          ...r,
          items:
            r.id === "top10"
              ? r.items
              : r.items.filter((item) => item.media_type === "movie"),
        })),
    ].filter((r) => r.items.length > 0);
  }, [home, media, animeMode, animeHome, becauseRows]);

  useEffect(() => {
    if (!tv) return;
    if (!sortOpen && !filtersOpen) return;
    const id = window.setTimeout(() => {
      const zone = document.querySelector(
        sortOpen
          ? '[data-tv-zone="discover-sort"]'
          : '[data-tv-zone="discover-filters"]'
      ) as HTMLElement | null;
      if (!zone) return;
      const opts = Array.from(
        zone.querySelectorAll<HTMLElement>("[data-tv-card]")
      );
      const preferred =
        opts.find((el) => el.classList.contains("is-active")) ?? opts[0];
      if (preferred) focusTvEl(preferred, { pageScroll: false, rowScroll: "none" });
    }, 40);
    return () => window.clearTimeout(id);
  }, [tv, sortOpen, filtersOpen]);

  const curatedReady = animeMode ? Boolean(animeHome) : Boolean(home);
  const pageLoading =
    viewMode === "curated"
      ? !curatedReady
      : loading && items.length === 0;
  const ready =
    viewMode === "curated"
      ? curatedReady
      : !loading || items.length > 0;
  useTvHomeFocusRail(tv, ready);

  const loadingLabel = useMemo(() => {
    if (animeMode) return "Loading anime";
    if (media === "tv") return "Loading series";
    return "Loading movies";
  }, [animeMode, media]);

  if (pageLoading) {
    const loader = <SoloCatalogLoading label={loadingLabel} />;
    if (!embedShell) return loader;
    return (
      <SoloShell active={active} overlayHeader>
        {loader}
      </SoloShell>
    );
  }

  const body = (
      <div className="solo-discover">
        <div className="solo-discover-hero">
          <div className="solo-discover-hero-copy">
            <h1 className="solo-discover-title">{title}</h1>
            <p className="solo-discover-sub">{subtitle}</p>
          </div>
          <div
            className="solo-discover-hero-actions"
            data-tv-zone="discover-view"
          >
            <div className="solo-segment" role="radiogroup" aria-label="View">
              <button
                type="button"
                role="radio"
                aria-checked={viewMode === "browse"}
                className={`solo-segment-item ${viewMode === "browse" ? "is-active" : ""}`}
                data-tv-card="1"
                tabIndex={0}
                onClick={() => setViewMode("browse")}
              >
                Browse
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={viewMode === "curated"}
                className={`solo-segment-item ${viewMode === "curated" ? "is-active" : ""}`}
                data-tv-card="1"
                tabIndex={0}
                onClick={() => setViewMode("curated")}
              >
                Curated rows
              </button>
            </div>
          </div>
        </div>

        <div
          className="solo-discover-toolbar"
          data-tv-zone={viewMode === "browse" ? "discover-toolbar" : undefined}
        >
          {animeMode && viewMode === "browse" && (
            <div
              className="solo-segment"
              role="radiogroup"
              aria-label="Anime type"
            >
              <button
                type="button"
                role="radio"
                aria-checked={media === "tv"}
                className={`solo-segment-item ${media === "tv" ? "is-active" : ""}`}
                data-tv-card="1"
                tabIndex={0}
                onClick={() => setMedia("tv")}
              >
                Series
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={media === "movie"}
                className={`solo-segment-item ${media === "movie" ? "is-active" : ""}`}
                data-tv-card="1"
                tabIndex={0}
                onClick={() => setMedia("movie")}
              >
                Movies
              </button>
            </div>
          )}

          {viewMode === "browse" && (
            <>
              <div
                className={`solo-discover-menu${sortOpen ? " is-open" : ""}`}
              >
                <div className="solo-segment solo-discover-pill">
                  <button
                    type="button"
                    className="solo-segment-item is-active"
                    data-tv-card="1"
                    tabIndex={0}
                    aria-expanded={sortOpen}
                    aria-haspopup="listbox"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setSortOpen((v) => !v);
                      setFiltersOpen(false);
                    }}
                  >
                    {sortLabel}
                    <span aria-hidden className="solo-glass-caret">
                      ▾
                    </span>
                  </button>
                </div>
                {sortOpen && (
                  <div
                    className="solo-discover-dropdown"
                    role="listbox"
                    data-tv-zone="discover-sort"
                    data-tv-menu="1"
                  >
                    {sortOptions.map((o) => (
                      <button
                        key={o.id}
                        type="button"
                        role="option"
                        aria-selected={sort === o.id}
                        className={`solo-discover-option ${sort === o.id ? "is-active" : ""}`}
                        data-tv-card="1"
                        tabIndex={0}
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setSort(o.id);
                          setSortOpen(false);
                        }}
                      >
                        {o.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div
                className={`solo-discover-menu${filtersOpen ? " is-open" : ""}`}
              >
                <div className="solo-segment solo-discover-pill">
                  <button
                    type="button"
                    className="solo-segment-item is-active"
                    data-tv-card="1"
                    tabIndex={0}
                    aria-expanded={filtersOpen}
                    aria-haspopup="listbox"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setFiltersOpen((v) => !v);
                      setSortOpen(false);
                    }}
                  >
                    <svg
                      className="solo-discover-filter-icon"
                      viewBox="0 0 24 24"
                      fill="none"
                      aria-hidden
                    >
                      <path
                        d="M4 6h16M7 12h10M10 18h4"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                      />
                    </svg>
                    {activeGenreName ||
                      (animeMode ? "Categories" : "Filters")}
                    <span aria-hidden className="solo-glass-caret">
                      ▾
                    </span>
                  </button>
                </div>
                {filtersOpen && (
                  <div
                    className="solo-discover-dropdown solo-discover-filters"
                    role="listbox"
                    data-tv-zone="discover-filters"
                    data-tv-menu="1"
                  >
                    <button
                      type="button"
                      role="option"
                      aria-selected={genre == null}
                      className={`solo-discover-option ${genre == null ? "is-active" : ""}`}
                      data-tv-card="1"
                      tabIndex={0}
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setGenre(null);
                        setFiltersOpen(false);
                      }}
                    >
                      {animeMode ? "All categories" : "All genres"}
                    </button>
                    {genres.map((g) => (
                      <button
                        key={`${g.id}-${g.name}`}
                        type="button"
                        role="option"
                        aria-selected={genre === g.id}
                        className={`solo-discover-option ${genre === g.id ? "is-active" : ""}`}
                        data-tv-card="1"
                        tabIndex={0}
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setGenre(g.id);
                          setFiltersOpen(false);
                        }}
                      >
                        {g.name}
                      </button>
                    ))}
                    {genres.length === 0 && (
                      <p className="solo-discover-option is-empty">
                        Loading categories…
                      </p>
                    )}
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {viewMode === "browse" && (
          <p className="solo-discover-count">
            {totalResults > 0
              ? `${totalResults.toLocaleString()} results`
              : "0 results"}
            {activeGenreName && (
              <>
                {" · "}
                {activeGenreName}
              </>
            )}
          </p>
        )}

        {error && <div className="solo-state solo-state-error">{error}</div>}

        {viewMode === "browse" && (
          <>
            <div className="solo-discover-browse-wrap solo-main">
              {browseHeading && (
                <h2 className="solo-discover-browse-title">{browseHeading}</h2>
              )}
              <div
                ref={gridRef}
                className="solo-discover-browse"
                data-tv-zone="discover-browse"
                data-tv-grid="1"
                data-tv-infinite="1"
              >
                {items.map((item) => (
                  <SoloMediaCard
                    key={`${item.media_type}-${item.id}`}
                    item={item}
                    contentKind={animeMode ? "anime" : undefined}
                  />
                ))}
              </div>
            </div>

            <div
              ref={sentinelRef}
              className="solo-discover-sentinel"
              aria-hidden
            />
          </>
        )}

        {viewMode === "curated" && (
          <div className="solo-discover-curated solo-main">
            {curatedRows.map((row) => (
              <SoloMediaRow
                key={row.id}
                title={row.title}
                items={row.items}
                ranked={row.ranked}
                tvZone={`discover-${row.id}`}
                contentKind={animeMode ? "anime" : undefined}
              />
            ))}
          </div>
        )}
      </div>
  );

  if (!embedShell) return body;
  return (
    <SoloShell active={active} overlayHeader>
      {body}
    </SoloShell>
  );
}

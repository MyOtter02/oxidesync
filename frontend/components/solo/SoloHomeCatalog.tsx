"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import { SoloCatalogLoading } from "@/components/solo/SoloCatalogLoading";
import { SoloContinueRow } from "@/components/solo/SoloContinueRow";
import { SoloHero } from "@/components/solo/SoloHero";
import { SoloMediaRow } from "@/components/solo/SoloMediaRow";
import {
  fetchCatalogAnime,
  fetchCatalogHome,
  peekCatalogHome,
  subscribeCatalogHome,
  type CatalogHome,
  type Top10Category,
} from "@/lib/catalog";
import {
  fetchBecauseYouWatchedRows,
  type BecauseYouWatchedRow,
} from "@/lib/soloBecauseYouWatched";
import { subscribeWatched } from "@/lib/soloWatched";
import { useTvMode } from "@/hooks/useTvMode";
import { useTvHomeFocusRail } from "@/lib/tvFocus";

const TOP10_CATEGORIES = [
  { id: "trending", label: "Trending" },
  { id: "movies", label: "Movies" },
  { id: "tv", label: "TV" },
  { id: "anime", label: "Anime" },
] as const;

/** Shared home-catalog rows (used by /solo and party browse overlay). */
export function SoloHomeCatalog() {
  const tv = useTvMode();
  const [home, setHome] = useState<CatalogHome | null>(() => peekCatalogHome());
  const [becauseRows, setBecauseRows] = useState<BecauseYouWatchedRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(() => !peekCatalogHome());
  const [top10Tab, setTop10Tab] = useState<Top10Category>("trending");

  const loadBecause = useCallback(() => {
    void fetchBecauseYouWatchedRows()
      .then(setBecauseRows)
      .catch(() => setBecauseRows([]));
  }, []);

  const loadHome = useCallback((opts?: { forceSpinner?: boolean }) => {
    const cached = peekCatalogHome();
    if (cached) {
      setHome(cached);
      setLoading(false);
    } else if (opts?.forceSpinner !== false) {
      setLoading(true);
    }
    setError(null);
    void fetchCatalogHome()
      .then((data) => {
        setHome(data);
        // Warm Movies / TV / Anime curated caches while user is on Home.
        void fetchCatalogAnime();
      })
      .catch((e) =>
        setError(e instanceof Error ? e.message : "Could not load catalog")
      )
      .finally(() => setLoading(false));
    loadBecause();
  }, [loadBecause]);

  useEffect(() => {
    loadHome({ forceSpinner: !peekCatalogHome() });
  }, [loadHome]);

  useEffect(() => subscribeCatalogHome(setHome), []);

  useEffect(() => {
    return subscribeWatched(() => {
      loadBecause();
    });
  }, [loadBecause]);

  const top10Items = useMemo(() => {
    if (!home?.top10) {
      return home?.rows.find((r) => r.id === "top10")?.items ?? [];
    }
    if (top10Tab === "trending") {
      const mixed = home.top10.trending ?? [];
      if (mixed.length > 0) return mixed;
      // Older backends without top10.trending — merge movie + TV trending.
      return [...(home.top10.movies ?? []), ...(home.top10.tv ?? [])].slice(
        0,
        10
      );
    }
    if (top10Tab === "tv") return home.top10.tv;
    if (top10Tab === "anime") return home.top10.anime;
    return home.top10.movies;
  }, [home, top10Tab]);

  const rows = useMemo(() => {
    if (!home) return [];
    return home.rows.filter((r) => r.id !== "top10");
  }, [home]);

  const heroItems = useMemo(() => {
    if (!home) return [];
    const fromTop = home.top10?.movies ?? [];
    if (fromTop.length > 0) return fromTop;
    const legacy = home.rows.find((r) => r.id === "top10")?.items ?? [];
    if (legacy.length > 0) return legacy;
    return home.hero ? [home.hero] : [];
  }, [home]);

  const ready = !loading && !error && Boolean(home);

  useTvHomeFocusRail(tv, ready);

  if (loading) return <SoloCatalogLoading />;

  if (error) {
    return (
      <div className="solo-state solo-state-error">
        <p>{error}</p>
        <p className="solo-muted mt-2">
          Check network / TMDB key, then retry.
        </p>
        <button
          type="button"
          className="solo-btn-secondary mt-4"
          onClick={() => loadHome({ forceSpinner: true })}
        >
          Retry
        </button>
      </div>
    );
  }

  if (!home) return null;

  return (
    <>
      <SoloHero items={heroItems} />

      <div className="solo-main">
        <SoloContinueRow />

        <SoloMediaRow
          title="Top 10"
          items={top10Items}
          ranked
          categories={[...TOP10_CATEGORIES]}
          activeCategory={top10Tab}
          onCategoryChange={(id) => setTop10Tab(id as Top10Category)}
          tvZone="top10"
          contentKind={top10Tab === "anime" ? "anime" : undefined}
        />

        {becauseRows.map((row) => (
          <SoloMediaRow
            key={row.id}
            title={row.title}
            items={row.items}
            tvZone={`row-${row.id}`}
          />
        ))}

        {rows.map((row) => (
          <SoloMediaRow
            key={row.id}
            title={row.title}
            items={row.items}
            ranked={row.ranked}
            tvZone={`row-${row.id}`}
          />
        ))}
      </div>
    </>
  );
}

"use client";

import { useEffect, useState } from "react";

import { SoloBookmarksPanel } from "@/components/solo/SoloBookmarksPanel";
import type { SoloTab } from "@/components/solo/SoloBottomNav";
import { SoloCatalogBrowse } from "@/components/solo/SoloCatalogBrowse";
import { SoloHomeCatalog } from "@/components/solo/SoloHomeCatalog";
import { SoloShell } from "@/components/solo/SoloShell";

interface PartyCatalogOverlayProps {
  onClose: () => void;
  hasVideo?: boolean;
  backLabel?: string;
  /** Desktop solo PiP: hide the “back to player” banner. */
  showBanner?: boolean;
}

type CatalogPane = "home" | "movies" | "tv" | "anime" | "bookmarks";

function resolvePane(tab: SoloTab): CatalogPane {
  if (tab === "movies" || tab === "discover") return "movies";
  if (tab === "tv") return "tv";
  if (tab === "anime") return "anime";
  if (tab === "bookmarks") return "bookmarks";
  return "home";
}

/** Full-screen catalog picker that keeps the watch page mounted underneath (PiP). */
export function PartyCatalogOverlay({
  onClose,
  hasVideo = false,
  backLabel,
  showBanner = true,
}: PartyCatalogOverlayProps) {
  const [tab, setTab] = useState<SoloTab>("home");
  const pane = resolvePane(tab);
  // Mount once visited so tab switches stay instant (no remount / refetch flash).
  const [visited, setVisited] = useState<Record<CatalogPane, boolean>>({
    home: true,
    movies: false,
    tv: false,
    anime: false,
    bookmarks: false,
  });

  useEffect(() => {
    setVisited((prev) => (prev[pane] ? prev : { ...prev, [pane]: true }));
  }, [pane]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // SoloSearch portals to body and handles its own Escape.
      if (document.querySelector(".solo-search-overlay")) return;
      onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="party-catalog-overlay"
      role="dialog"
      aria-label="Browse catalog"
    >
      <SoloShell
        active={tab === "discover" ? "movies" : tab}
        overlayHeader
        onSelectTab={(next) =>
          setTab(next === "discover" ? "movies" : next === "find" ? tab : next)
        }
        partyPickBanner={
          showBanner
            ? { onBack: onClose, hasVideo, backLabel }
            : undefined
        }
      >
        {visited.home && (
          <div hidden={pane !== "home"} className="party-catalog-pane">
            <SoloHomeCatalog />
          </div>
        )}
        {visited.movies && (
          <div hidden={pane !== "movies"} className="party-catalog-pane">
            <SoloCatalogBrowse
              embedShell={false}
              active="movies"
              media="movie"
              title="Movies"
              subtitle="Browse the catalog by popularity, rating, or genre."
            />
          </div>
        )}
        {visited.tv && (
          <div hidden={pane !== "tv"} className="party-catalog-pane">
            <SoloCatalogBrowse
              embedShell={false}
              active="tv"
              media="tv"
              title="TV"
              subtitle="Browse series by popularity, rating, or genre."
            />
          </div>
        )}
        {visited.anime && (
          <div hidden={pane !== "anime"} className="party-catalog-pane">
            <SoloCatalogBrowse
              embedShell={false}
              active="anime"
              media="tv"
              mode="anime"
              title="Anime"
              subtitle="Browse anime series and movies, or jump into curated rows."
            />
          </div>
        )}
        {visited.bookmarks && (
          <div hidden={pane !== "bookmarks"} className="party-catalog-pane">
            <SoloBookmarksPanel />
          </div>
        )}
      </SoloShell>
    </div>
  );
}

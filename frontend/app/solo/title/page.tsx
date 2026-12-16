"use client";

import { useEffect, useState } from "react";

import { SoloTitleModal } from "@/components/solo/SoloTitleModal";
import type { CatalogItem, CatalogMediaType } from "@/lib/catalog";
import { navigateToHome } from "@/lib/navigate";
import { useTvMode } from "@/hooks/useTvMode";
import { useTvHomeFocusRail } from "@/lib/tvFocus";
import { peekTvReturn } from "@/lib/tvReturn";
import { takeTitleSeed } from "@/lib/titleOpen";

function parseTitleRoute(): {
  media: CatalogMediaType | null;
  id: number | null;
} {
  if (typeof window === "undefined") return { media: null, id: null };
  const params = new URLSearchParams(window.location.search);
  const mediaRaw = (params.get("media") || "").toLowerCase();
  const media =
    mediaRaw === "movie" || mediaRaw === "tv" ? mediaRaw : null;
  const id = Number(params.get("id"));
  if (!media || !Number.isFinite(id) || id <= 0) {
    return { media: null, id: null };
  }
  return { media, id };
}

export default function SoloTitlePage() {
  const tv = useTvMode();
  const [route, setRoute] = useState(parseTitleRoute);
  const [seed, setSeed] = useState<CatalogItem | null>(null);

  useEffect(() => {
    const next = parseTitleRoute();
    setRoute(next);
    if (next.media && next.id) {
      setSeed(takeTitleSeed(next.media, next.id));
    }
  }, []);

  useTvHomeFocusRail(tv, Boolean(route.media && route.id));

  const close = () => {
    const ret = peekTvReturn();
    if (ret?.href) {
      // Go to the exact catalog page we left (anime/discover/…), not always home.
      // Keep session key so that page can restore focus on this title card.
      window.location.assign(ret.href);
      return;
    }
    if (typeof window !== "undefined" && window.history.length > 1) {
      window.history.back();
      return;
    }
    navigateToHome();
  };

  if (!route.media || !route.id) {
    return (
      <div className="solo-shell solo-shell-tv">
        <div className="solo-state solo-state-error">
          <p>Missing title.</p>
          <button type="button" className="solo-btn-secondary mt-4" onClick={close}>
            Back
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className={`solo-shell solo-title-shell ${tv ? "solo-shell-tv" : ""}`}>
      <SoloTitleModal
        media={route.media}
        id={route.id}
        seed={seed}
        onClose={close}
        openedAt={Date.now()}
        page
      />
    </div>
  );
}

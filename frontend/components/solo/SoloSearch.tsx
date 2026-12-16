"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { createPortal } from "react-dom";

import type { CatalogItem } from "@/lib/catalog";
import { searchCatalog, searchCatalogAnime } from "@/lib/catalog";
import { focusTvEl } from "@/lib/tvFocus";
import { isWebOsBuild } from "@/lib/webos";
import { SoloMediaCard } from "./SoloMediaCard";

interface SoloSearchProps {
  open: boolean;
  onClose: () => void;
  /** When "anime", only anime titles are returned. */
  scope?: "all" | "anime";
  /**
   * overlay = full-screen (TV / party).
   * dock = desktop: bar above navbar until results, then bar sticky at top.
   */
  placement?: "overlay" | "dock";
}

function liveQuery(el: HTMLInputElement | null, fallback: string): string {
  const fromDom = el?.value;
  if (typeof fromDom === "string") return fromDom;
  return fallback;
}

export function SoloSearch({
  open,
  onClose,
  scope = "all",
  placement = "overlay",
}: SoloSearchProps) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<CatalogItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mounted, setMounted] = useState(false);
  const [tv, setTv] = useState(false);
  /** True after a search has been run (dock mode elevates the bar). */
  const [hasSearched, setHasSearched] = useState(false);
  /** Dock enter animation settled (pop out of navbar). */
  const [dockReady, setDockReady] = useState(false);
  const [dockOrigin, setDockOrigin] = useState<{
    cx: number;
    cy: number;
    w: number;
    h: number;
  } | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const lastQueryRef = useRef("");
  const debounceRef = useRef<number | null>(null);
  const reqIdRef = useRef(0);
  const scopeRef = useRef(scope);
  scopeRef.current = scope;

  const dockMode = placement === "dock";

  useEffect(() => {
    setMounted(true);
    setTv(isWebOsBuild());
  }, []);

  // Desktop Find: keep dock opaque above the scrim, measure Find for pop-out.
  useEffect(() => {
    if (!open || !dockMode) {
      document.body.classList.remove("solo-find-open");
      setDockReady(false);
      setDockOrigin(null);
      return;
    }

    document.body.classList.add("solo-find-open");
    const sidebarNav =
      document.documentElement.getAttribute("data-ox-nav") === "sidebar";
    const topSearch = document.querySelector<HTMLElement>(".solo-top-search");
    const findBtn = document.querySelector<HTMLElement>('[data-tv-nav="find"]');
    const dock = document.querySelector<HTMLElement>(".solo-dock");
    if (sidebarNav && topSearch) {
      const tr = topSearch.getBoundingClientRect();
      setDockOrigin({
        cx: tr.left + tr.width / 2,
        cy: tr.top + tr.height / 2,
        w: Math.max(tr.width, 12 * 16),
        h: Math.max(tr.height, 2.75 * 16),
      });
    } else if (findBtn && dock) {
      const fr = findBtn.getBoundingClientRect();
      const dr = dock.getBoundingClientRect();
      setDockOrigin({
        cx: fr.left + fr.width / 2,
        cy: dr.top + dr.height / 2,
        w: Math.max(fr.width, 4.35 * 16),
        h: dr.height,
      });
    } else {
      setDockOrigin(null);
    }

    setDockReady(false);
    let raf2 = 0;
    const raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(() => setDockReady(true));
    });

    return () => {
      document.body.classList.remove("solo-find-open");
      window.cancelAnimationFrame(raf1);
      window.cancelAnimationFrame(raf2);
      setDockReady(false);
    };
  }, [open, dockMode]);

  const runSearch = useCallback(async (raw: string) => {
    const trimmed = raw.trim();
    setQ(raw);
    if (inputRef.current && inputRef.current.value !== raw) {
      inputRef.current.value = raw;
    }
    if (debounceRef.current) {
      window.clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    if (trimmed.length < 1) {
      setResults([]);
      setError(null);
      setLoading(false);
      setHasSearched(false);
      lastQueryRef.current = "";
      return;
    }
    const scopedKey = `${scopeRef.current}:${trimmed}`;
    if (scopedKey === lastQueryRef.current) return;
    lastQueryRef.current = scopedKey;
    const reqId = ++reqIdRef.current;
    setLoading(true);
    setError(null);
    setHasSearched(true);
    try {
      const data =
        scopeRef.current === "anime"
          ? await searchCatalogAnime(trimmed)
          : await searchCatalog(trimmed);
      if (reqId !== reqIdRef.current) return;
      setResults(data.results || []);
      if (!(data.results || []).length) {
        setError(null);
      }
    } catch (e) {
      if (reqId !== reqIdRef.current) return;
      setResults([]);
      setError(e instanceof Error ? e.message : "Search failed");
    } finally {
      if (reqId === reqIdRef.current) setLoading(false);
    }
  }, []);

  const submitNow = useCallback(() => {
    // LG IME often commits the final character after Enter keydown.
    window.setTimeout(() => {
      const raw = liveQuery(inputRef.current, q);
      lastQueryRef.current = "";
      void runSearch(raw);
      try {
        inputRef.current?.blur();
      } catch {
        /* ignore */
      }
    }, 30);
  }, [q, runSearch]);

  const onTyped = useCallback(
    (raw: string) => {
      setQ(raw);
      if (debounceRef.current) window.clearTimeout(debounceRef.current);
      const trimmed = raw.trim();
      if (trimmed.length < 1) {
        setResults([]);
        setError(null);
        setLoading(false);
        setHasSearched(false);
        lastQueryRef.current = "";
        return;
      }
      // Live search after 2+ chars; Enter always forces submitNow.
      if (trimmed.length < 2) return;
      debounceRef.current = window.setTimeout(() => {
        void runSearch(raw);
      }, 250);
    },
    [runSearch]
  );

  useEffect(() => {
    if (!open) {
      setQ("");
      setResults([]);
      setError(null);
      setLoading(false);
      setHasSearched(false);
      lastQueryRef.current = "";
      if (debounceRef.current) {
        window.clearTimeout(debounceRef.current);
        debounceRef.current = null;
      }
      return;
    }

    let tries = 0;
    const focusInput = () => {
      const el = inputRef.current;
      if (!el) {
        if (tries++ < 24) window.setTimeout(focusInput, 40);
        return;
      }
      focusTvEl(el, { pageScroll: false });
      try {
        el.focus({ preventScroll: true });
        // Open LG system keyboard.
        el.click();
      } catch {
        try {
          el.focus();
        } catch {
          /* ignore */
        }
      }
    };
    window.requestAnimationFrame(() => window.setTimeout(focusInput, 60));
  }, [open]);

  // LG IME often mutates input.value without React events — poll while open.
  useEffect(() => {
    if (!open || !tv) return;
    const tick = window.setInterval(() => {
      const el = inputRef.current;
      if (!el) return;
      if (el.value !== q) onTyped(el.value);
    }, 350);
    return () => window.clearInterval(tick);
  }, [open, tv, q, onTyped]);

  useEffect(() => {
    if (!open) return;

    const onKey = (e: KeyboardEvent) => {
      const active = document.activeElement;
      const inInput =
        active instanceof HTMLInputElement &&
        active.hasAttribute("data-tv-search-input");

      // Enter / OK / IME Done → always search from live DOM value.
      if (e.key === "Enter" || e.keyCode === 13) {
        if (inInput || document.querySelector(".solo-search-overlay")) {
          e.preventDefault();
          e.stopPropagation();
          submitNow();
          return;
        }
      }

      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }

      if (e.key === "Backspace" || e.keyCode === 461) {
        const typing =
          active instanceof HTMLInputElement ||
          active instanceof HTMLTextAreaElement;
        if (typing && (active as HTMLInputElement).value) return;
        if (!typing) {
          e.preventDefault();
          onClose();
        }
      }
    };

    const onSubmitEvent = () => submitNow();

    window.addEventListener("keydown", onKey, true);
    document.addEventListener("oxide-search-submit", onSubmitEvent);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      document.removeEventListener("oxide-search-submit", onSubmitEvent);
    };
  }, [open, onClose, submitNow]);

  if (!open || !mounted) return null;

  const elevated = dockMode && hasSearched;
  const docked = dockMode && !hasSearched;

  const dockStyle =
    dockMode && dockOrigin
      ? ({
          "--find-cx": `${dockOrigin.cx}px`,
          "--find-cy": `${dockOrigin.cy}px`,
          "--find-w": `${dockOrigin.w}px`,
          "--find-h": `${dockOrigin.h}px`,
        } as CSSProperties)
      : undefined;

  const searchBar = (
    <form
      className={`solo-search-bar ${dockMode ? "solo-search-bar-dock" : ""}`}
      onSubmit={(e) => {
        e.preventDefault();
        submitNow();
      }}
    >
      <input
        ref={inputRef}
        value={q}
        onChange={(e) => onTyped(e.target.value)}
        onInput={(e) => onTyped((e.target as HTMLInputElement).value)}
        onCompositionEnd={(e) => {
          const value = (e.target as HTMLInputElement).value;
          lastQueryRef.current = "";
          void runSearch(value);
        }}
        placeholder={
          scope === "anime" ? "Search anime…" : "What do you want to watch?"
        }
        className="solo-search-input"
        data-tv-card="1"
        data-tv-search-input="1"
        name="q"
        type="text"
        inputMode="search"
        enterKeyHint="search"
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        spellCheck={false}
      />
      {!dockMode && (
        <>
          <button
            type="submit"
            className="solo-search-go"
            data-tv-card="1"
            data-tv-search-go="1"
          >
            Search
          </button>
          <button
            type="button"
            className="solo-search-close"
            data-tv-card="1"
            onClick={onClose}
          >
            Close
          </button>
        </>
      )}
    </form>
  );

  const resultsBlock = (
    <>
      {loading && <p className="solo-muted">Searching…</p>}
      {error && <p className="solo-error">{error}</p>}
      {!loading && !error && q.trim().length >= 1 && results.length === 0 && hasSearched && (
        <p className="solo-muted">No results for “{q.trim()}”</p>
      )}
      {!loading && results.length > 0 && (
        <p className="solo-muted solo-search-count">
          {results.length} result{results.length === 1 ? "" : "s"}
        </p>
      )}
      <div
        className={`solo-search-grid ${tv ? "solo-grid" : ""}`}
        data-tv-grid={tv ? "1" : undefined}
      >
        {results.map((item) => (
          <SoloMediaCard key={`${item.media_type}-${item.id}`} item={item} />
        ))}
      </div>
    </>
  );

  const sidebarNav =
    typeof document !== "undefined" &&
    document.documentElement.getAttribute("data-ox-nav") === "sidebar";

  const overlay = (
    <div
      className={[
        "solo-search-overlay",
        tv ? "solo-search-overlay-tv" : "",
        dockMode ? "solo-search-overlay-dock" : "",
        dockMode && sidebarNav ? "is-topbar" : "",
        docked ? "is-docked" : "",
        elevated ? "is-elevated" : "",
        dockMode && dockReady ? "is-ready" : "",
      ]
        .filter(Boolean)
        .join(" ")}
      style={dockStyle}
      role="dialog"
      aria-modal
      aria-label="Search"
      data-tv-zone="search"
    >
      {dockMode && (
        <button
          type="button"
          className="solo-search-scrim"
          aria-label="Close search"
          onClick={onClose}
        />
      )}
      <div className="solo-search-panel">
        {tv && (
          <p className="solo-search-heading">
            {scope === "anime" ? "Search anime" : "Search"}
          </p>
        )}
        {dockMode ? (
          <>
            <div className="solo-search-lift" aria-hidden={!docked}>
              {docked && (
                <div className="solo-search-dock-prompt">
                  <p className="solo-search-dock-title">Find something to watch</p>
                  <p className="solo-search-dock-sub">
                    Search TMDB for movies, series, and more
                  </p>
                </div>
              )}
            </div>
            {searchBar}
            <div
              className={`solo-search-results ${elevated ? "is-visible" : ""}`}
              aria-hidden={!elevated}
            >
              {elevated && resultsBlock}
            </div>
          </>
        ) : (
          <>
            {searchBar}
            {tv && (
              <p className="solo-search-hint">
                Type with the remote keyboard, then press Enter
              </p>
            )}
            {resultsBlock}
          </>
        )}
      </div>
    </div>
  );

  return createPortal(overlay, document.body);
}

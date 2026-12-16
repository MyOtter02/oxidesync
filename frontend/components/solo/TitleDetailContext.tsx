"use client";

import {
  Component,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ErrorInfo,
  type ReactNode,
} from "react";

import type { CatalogItem, CatalogMediaType } from "@/lib/catalog";
import {
  openTitlePayload,
  setTitleOpenListener,
  type TitleOpenPayload,
} from "@/lib/titleOpen";
import { isWebOsBuild } from "@/lib/webos";

import { SoloTitleModal } from "./SoloTitleModal";

export interface TitleRef {
  media_type: CatalogMediaType;
  id: number;
  seed?: CatalogItem | null;
}

interface TitleDetailContextValue {
  open: boolean;
  openedAt: number;
  openTitle: (item: CatalogItem | TitleRef) => void;
  closeTitle: () => void;
}

const TitleDetailContext = createContext<TitleDetailContextValue | null>(null);

class TitleModalErrorBoundary extends Component<
  { children: ReactNode; onClose: () => void },
  { error: string | null }
> {
  state: { error: string | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error: error?.message || "Could not open title" };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("SoloTitleModal crashed", error, info);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="solo-title-overlay" role="alertdialog" aria-modal>
          <div className="solo-title-panel" style={{ padding: "2rem" }}>
            <p className="solo-error">{this.state.error}</p>
            <button
              type="button"
              className="solo-btn-primary"
              onClick={() => {
                this.setState({ error: null });
                this.props.onClose();
              }}
            >
              Back
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function isCatalogItem(item: CatalogItem | TitleRef): item is CatalogItem {
  return typeof (item as CatalogItem).title === "string";
}

function readSidebarTitlePage(): boolean {
  if (typeof document === "undefined") return false;
  return document.documentElement.getAttribute("data-ox-nav") === "sidebar";
}

export function TitleDetailProvider({ children }: { children: ReactNode }) {
  const [ref, setRef] = useState<TitleRef | null>(null);
  const [titleAsPage, setTitleAsPage] = useState(readSidebarTitlePage);
  const openedAtRef = useRef(0);
  const ignoreCloseUntil = useRef(0);

  const openTitle = useCallback((item: CatalogItem | TitleRef) => {
    // On TV, title cards navigate to /solo/title — skip in-shell modal.
    if (isWebOsBuild()) return;
    const now = Date.now();
    openedAtRef.current = now;
    ignoreCloseUntil.current = now + 700;
    setRef({
      media_type: item.media_type,
      id: item.id,
      seed: isCatalogItem(item) ? item : item.seed ?? null,
    });
  }, []);

  const closeTitle = useCallback(() => setRef(null), []);

  const closeTitleFromBackdrop = useCallback(() => {
    if (Date.now() < ignoreCloseUntil.current) return;
    setRef(null);
  }, []);

  useEffect(() => {
    setTitleOpenListener((payload: TitleOpenPayload) => {
      openTitle(payload);
    });
    return () => setTitleOpenListener(null);
  }, [openTitle]);

  // Pastel/sidebar themes use the full Animex title page; Default keeps the cyber modal.
  useEffect(() => {
    const sync = () => setTitleAsPage(readSidebarTitlePage());
    sync();
    window.addEventListener("oxide-user-css-changed", sync);
    return () => window.removeEventListener("oxide-user-css-changed", sync);
  }, []);

  const value = useMemo(
    () => ({
      open: ref != null,
      openedAt: openedAtRef.current,
      openTitle,
      closeTitle,
    }),
    [ref, openTitle, closeTitle]
  );

  return (
    <TitleDetailContext.Provider value={value}>
      {children}
      {ref ? (
        <TitleModalErrorBoundary onClose={closeTitle}>
          <SoloTitleModal
            media={ref.media_type}
            id={ref.id}
            seed={ref.seed}
            onClose={closeTitle}
            onBackdropClose={closeTitleFromBackdrop}
            openedAt={openedAtRef.current}
            page={titleAsPage}
          />
        </TitleModalErrorBoundary>
      ) : null}
    </TitleDetailContext.Provider>
  );
}

export function useTitleDetail(): TitleDetailContextValue {
  const ctx = useContext(TitleDetailContext);
  if (!ctx) {
    throw new Error("useTitleDetail must be used within TitleDetailProvider");
  }
  return ctx;
}

export function useOptionalTitleDetail(): TitleDetailContextValue | null {
  return useContext(TitleDetailContext);
}

export function dispatchOpenTitle(item: CatalogItem | TitleRef) {
  openTitlePayload({
    media_type: item.media_type,
    id: item.id,
    seed: isCatalogItem(item) ? item : item.seed ?? null,
  });
}

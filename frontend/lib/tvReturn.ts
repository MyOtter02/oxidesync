/** Remember which catalog page + title card to restore after /solo/title Back. */

const KEY = "oxide_tv_return";

export type TvReturnState = {
  /** Full href of the catalog page we left. */
  href: string;
  media: string;
  id: number;
  scrollTop: number;
};

function normPath(pathname: string): string {
  return (
    pathname
      .replace(/\/index\.html$/i, "")
      .replace(/\/+$/, "")
      .toLowerCase() || "/"
  );
}

export function saveTvReturn(state: TvReturnState) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* ignore */
  }
}

export function peekTvReturn(): TvReturnState | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as TvReturnState;
    if (!parsed?.href || !parsed.media || !parsed.id) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function clearTvReturn() {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}

/** Snapshot current catalog view before opening a title. */
export function rememberTvTitleExit(media: string, id: number) {
  if (typeof window === "undefined") return;
  const shell = document.querySelector(".solo-shell-tv") as HTMLElement | null;
  const scrollTop = shell
    ? shell.scrollTop
    : window.scrollY || window.pageYOffset || 0;
  saveTvReturn({
    href: window.location.href,
    media,
    id,
    scrollTop,
  });
}

export function returnHrefMatchesCurrent(href: string): boolean {
  try {
    const saved = new URL(href, window.location.href);
    const here = new URL(window.location.href);
    return normPath(saved.pathname) === normPath(here.pathname);
  } catch {
    return false;
  }
}

/** If we just came back to this catalog page, consume and return restore info. */
export function consumeTvReturnForCurrentPage(): TvReturnState | null {
  const state = peekTvReturn();
  if (!state) return null;
  if (!returnHrefMatchesCurrent(state.href)) return null;
  clearTvReturn();
  return state;
}

export function focusTvTitleCard(
  media: string,
  id: number,
  scrollTop?: number
): boolean {
  if (typeof document === "undefined") return false;
  const sel = `[data-open-title][data-media-type="${media}"][data-media-id="${id}"]`;
  const el = document.querySelector(sel) as HTMLElement | null;
  if (!el) return false;

  const shell = document.querySelector(".solo-shell-tv") as HTMLElement | null;
  if (typeof scrollTop === "number" && scrollTop >= 0) {
    if (shell) shell.scrollTop = scrollTop;
    else window.scrollTo(0, scrollTop);
  }

  try {
    el.focus({ preventScroll: true });
  } catch {
    /* ignore */
  }
  el.classList.add("is-tv-focused");
  const card = el.closest(".solo-card");
  if (card) {
    card.classList.add("is-tv-focused");
    card.setAttribute("data-tv-selected", "1");
  }
  // Soft-scroll card into view if needed
  try {
    el.scrollIntoView({ block: "nearest", inline: "nearest" });
  } catch {
    /* ignore */
  }
  return true;
}

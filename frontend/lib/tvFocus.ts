"use client";

import { useEffect } from "react";

import { setHoveredTitleEl } from "@/lib/titleOpen";
import {
  consumeTvReturnForCurrentPage,
  focusTvTitleCard,
  rememberTvTitleExit,
} from "@/lib/tvReturn";
import { isWebOsPackaged, resolveWebOsUrl, withTvParam } from "@/lib/webos";

function isVisible(el: HTMLElement): boolean {
  if (el.closest("[aria-hidden='true']")) return false;
  const style = window.getComputedStyle(el);
  if (style.display === "none" || style.visibility === "hidden") return false;
  return el.getClientRects().length > 0;
}

function belongsToZone(el: HTMLElement, zone: HTMLElement): boolean {
  const owner = el.closest("[data-tv-zone]") as HTMLElement | null;
  return owner === zone;
}

function focusablesIn(zone: HTMLElement): HTMLElement[] {
  const cards = Array.from(
    zone.querySelectorAll<HTMLElement>("[data-tv-card]")
  ).filter((el) => isVisible(el) && belongsToZone(el, zone));
  if (cards.length > 0) return cards;

  return Array.from(
    zone.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'
    )
  ).filter(
    (el) =>
      !el.hasAttribute("data-tv-skip") &&
      el.tabIndex !== -1 &&
      isVisible(el) &&
      belongsToZone(el, zone)
  );
}

/** Vertical popup menus (discover sort/filters): Up/Down steps items. */
function isMenuZone(zone: HTMLElement): boolean {
  return (
    zone.classList.contains("solo-discover-dropdown") ||
    zone.getAttribute("data-tv-menu") === "1"
  );
}

/** Trigger button that owns an open dropdown menu (sibling). */
function menuTriggerFor(zone: HTMLElement): HTMLElement | null {
  const menu = zone.closest(".solo-discover-menu");
  if (!menu) return null;
  return menu.querySelector<HTMLElement>(
    ".solo-glass-btn[data-tv-card], button[data-tv-card]"
  );
}

function zones(): HTMLElement[] {
  return Array.from(
    document.querySelectorAll<HTMLElement>("[data-tv-zone]")
  ).filter((z) => {
    if (!isVisible(z)) return false;
    // Skip empty wrappers (e.g. discover-toolbar in Curated mode) — otherwise
    // ArrowDown lands on them and aborts before reaching the next media row.
    if (focusablesIn(z).length === 0) return false;
    // Skip zones that only wrap other zones (no own focusables beyond children).
    const childZones = z.querySelectorAll("[data-tv-zone]");
    if (childZones.length > 0) {
      const own = focusablesIn(z).filter((el) => belongsToZone(el, z));
      if (own.length === 0) return false;
    }
    return true;
  });
}

/** CSS poster grids (discover / bookmarks / search): navigate by row, not next zone. */
function isPosterGridZone(zone: HTMLElement): boolean {
  return (
    zone.classList.contains("solo-discover-grid") ||
    zone.classList.contains("solo-grid") ||
    zone.getAttribute("data-tv-grid") === "1"
  );
}

/** Visible column count for a CSS grid of focusable cards. */
export function gridColumnCount(zone: HTMLElement): number {
  const items = focusablesIn(zone);
  if (items.length === 0) return 1;
  if (items.length === 1) return 1;

  const style = window.getComputedStyle(zone);
  const tpl = style.gridTemplateColumns;
  if (tpl && tpl !== "none") {
    const parts = tpl.trim().split(/\s+/).filter(Boolean);
    if (parts.length > 1) return parts.length;
  }

  const y0 = items[0].getBoundingClientRect().top;
  let cols = 1;
  for (let i = 1; i < items.length; i++) {
    if (Math.abs(items[i].getBoundingClientRect().top - y0) > 12) break;
    cols++;
  }
  return Math.max(1, cols);
}

function requestMoreFromGrid(zone: HTMLElement) {
  if (zone.getAttribute("data-tv-infinite") !== "1") return;
  try {
    zone.dispatchEvent(
      new CustomEvent("oxide-tv-need-more", { bubbles: true })
    );
  } catch {
    /* ignore */
  }
}

function clearInlineFocusChrome(node: HTMLElement) {
  [
    "background",
    "color",
    "padding",
    "transform",
    "-webkit-transform",
    "box-shadow",
    "outline",
    "outline-offset",
    "border-color",
    "z-index",
    "position",
  ].forEach((prop) => node.style.removeProperty(prop));
}

function clearPosterRing() {
  document.querySelectorAll<HTMLElement>(".solo-poster-frame[data-tv-ring]").forEach((frame) => {
    frame.removeAttribute("data-tv-ring");
    frame.classList.remove("is-tv-ring");
    clearInlineFocusChrome(frame);
  });
}

function applyPosterRing(card: Element) {
  const frame = card.querySelector(".solo-poster-frame") as HTMLElement | null;
  if (!frame) return;
  frame.setAttribute("data-tv-ring", "1");
  frame.classList.add("is-tv-ring");
  // One ring only: white padding frame + zoom (no outline / outer ring).
  frame.style.setProperty("position", "relative", "important");
  frame.style.setProperty("z-index", "50", "important");
  frame.style.setProperty("background", "#ffffff", "important");
  frame.style.setProperty("padding", "8px", "important");
  frame.style.setProperty("transform", "scale(1.1)", "important");
  frame.style.setProperty("-webkit-transform", "scale(1.1)", "important");
  frame.style.setProperty("box-shadow", "0 22px 48px rgba(0,0,0,.7)", "important");
  frame.style.setProperty("outline", "none", "important");
  frame.style.setProperty("outline-offset", "0", "important");
}

function applyChipRing(el: HTMLElement) {
  // One ring only: outer white box-shadow (no outline).
  el.style.setProperty("outline", "none", "important");
  el.style.setProperty("outline-offset", "0", "important");
  el.style.setProperty("border-color", "#fff", "important");
  el.style.setProperty(
    "box-shadow",
    "0 0 0 3px #111, 0 0 0 7px #fff",
    "important"
  );
  if (el.classList.contains("solo-btn-primary")) {
    el.style.setProperty("background", "#ffffff", "important");
    el.style.setProperty("color", "#111111", "important");
  } else {
    el.style.setProperty("background", "rgba(255,255,255,0.2)", "important");
    el.style.setProperty("color", "#fff", "important");
  }
}

function applyDockRing(el: HTMLElement) {
  el.style.setProperty("outline", "none", "important");
  el.style.setProperty("background", "#ffffff", "important");
  el.style.setProperty("color", "#111111", "important");
  el.style.setProperty(
    "box-shadow",
    "0 0 0 3px #111, 0 0 0 7px #fff",
    "important"
  );
}

function clearTvFocused() {
  clearPosterRing();
  document.querySelectorAll<HTMLElement>("[data-tv-chrome]").forEach((node) => {
    node.removeAttribute("data-tv-chrome");
    clearInlineFocusChrome(node);
  });
  document.querySelectorAll("[data-tv-selected]").forEach((node) => {
    node.removeAttribute("data-tv-selected");
  });
  document
    .querySelectorAll(".is-tv-focused")
    .forEach((node) => node.classList.remove("is-tv-focused"));
}

function markTvFocused(el: HTMLElement) {
  clearTvFocused();
  const dockItem =
    (el.closest(".solo-dock-item") as HTMLElement | null) ??
    (el.classList.contains("solo-dock-item") ? el : null);
  if (dockItem) {
    dockItem.classList.add("is-tv-focused");
    dockItem.setAttribute("data-tv-chrome", "1");
    applyDockRing(dockItem);
    return;
  }

  el.classList.add("is-tv-focused");
  const card = el.closest(".solo-card");
  if (card) {
    card.classList.add("is-tv-focused");
    card.setAttribute("data-tv-selected", "1");
    applyPosterRing(card);
  }
  const link =
    el.closest(".solo-card-link") ??
    (el.classList.contains("solo-card-link") ? el : null);
  if (link instanceof HTMLElement) {
    link.classList.add("is-tv-focused");
    if (!card) {
      const ownCard = link.closest(".solo-card");
      if (ownCard) applyPosterRing(ownCard);
    }
  }

  // Episodes: focus is on .solo-series-episode-hit — zoom the card wrapper.
  // Cast/crew: zoom the person button itself. Avoid :has() (flaky on webOS).
  const episodeCard =
    (el.closest(".solo-series-episode") as HTMLElement | null) ??
    (el.classList.contains("solo-series-episode") ? el : null);
  if (episodeCard) {
    episodeCard.classList.add("is-tv-focused");
    episodeCard.setAttribute("data-tv-chrome", "1");
    episodeCard.style.setProperty("outline", "none", "important");
    episodeCard.style.setProperty("background", "transparent", "important");
    episodeCard.style.setProperty("box-shadow", "none", "important");
    episodeCard.style.setProperty("border", "0", "important");
    episodeCard.style.setProperty("transform", "scale(1.12)", "important");
    episodeCard.style.setProperty("-webkit-transform", "scale(1.12)", "important");
    episodeCard.style.setProperty("z-index", "5", "important");
    episodeCard.style.setProperty("position", "relative", "important");
    return;
  }
  if (el.matches(".solo-title-person")) {
    el.setAttribute("data-tv-chrome", "1");
    el.style.setProperty("outline", "none", "important");
    el.style.setProperty("background", "transparent", "important");
    el.style.setProperty("box-shadow", "none", "important");
    el.style.setProperty("border", "0", "important");
    el.style.setProperty("transform", "scale(1.12)", "important");
    el.style.setProperty("-webkit-transform", "scale(1.12)", "important");
    el.style.setProperty("z-index", "5", "important");
    el.style.setProperty("position", "relative", "important");
    return;
  }

  if (
    el.matches(
      ".solo-chip, .solo-segment-item, .solo-btn-primary, .solo-btn-secondary, .solo-glass-btn, .solo-discover-option, .solo-series-season, .solo-title-close"
    )
  ) {
    el.setAttribute("data-tv-chrome", "1");
    applyChipRing(el);
  }
}

/** First content control on the current Solo page (hero Play, else first card). */
export function focusTvPageStart() {
  // Title detail: land on Play / action row, never the back/close control.
  const titlePlay = document.getElementById("solo-title-play");
  if (titlePlay instanceof HTMLElement && isVisible(titlePlay)) {
    focusTvEl(titlePlay, { pageScroll: false });
    return true;
  }
  const titleAction = document.querySelector(
    ".solo-title-overlay .solo-title-actions [data-tv-card]"
  ) as HTMLElement | null;
  if (titleAction && isVisible(titleAction)) {
    focusTvEl(titleAction, { pageScroll: false });
    return true;
  }

  const play = document.getElementById("solo-hero-play");
  if (play instanceof HTMLElement && isVisible(play)) {
    focusTvEl(play, { pageScroll: false });
    return true;
  }
  const zones = Array.from(
    document.querySelectorAll<HTMLElement>("[data-tv-zone]")
  ).filter(
    (z) =>
      isVisible(z) &&
      !z.classList.contains("solo-dock") &&
      !z.classList.contains("is-closed") &&
      z.getAttribute("data-tv-zone") !== "title-close"
  );
  for (const zone of zones) {
    const items = focusablesIn(zone);
    if (items[0]) {
      focusTvEl(items[0], { pageScroll: false });
      return true;
    }
  }
  return false;
}

/** Move remote focus onto Home in the top TV navbar (after it is open). */
export function focusTvNavHome() {
  const dock = document.querySelector(".solo-dock.is-open") as HTMLElement | null;
  if (!dock) return false;

  // Dock may still report aria-hidden / visibility mid-open — force focusable.
  dock.removeAttribute("aria-hidden");
  const home =
    dock.querySelector<HTMLElement>(
      '.solo-dock-item[data-tv-nav="home"]'
    ) ??
    dock.querySelector<HTMLElement>(".solo-dock-item[data-tv-card]");
  if (!home) return false;
  home.tabIndex = 0;
  focusTvEl(home, { pageScroll: false, rowScroll: "none" });
  return (
    document.activeElement === home || home.classList.contains("is-tv-focused")
  );
}

const scrollRafs = new WeakMap<HTMLElement, number>();

/** Short ease-out horizontal scroll — smooth without webOS native scroll jank. */
export function smoothScrollLeft(
  scroller: HTMLElement,
  targetLeft: number,
  durationMs = 520
) {
  const max = Math.max(0, scroller.scrollWidth - scroller.clientWidth);
  const target = Math.max(0, Math.min(max, targetLeft));
  const from = scroller.scrollLeft;
  const dist = target - from;
  if (Math.abs(dist) < 0.5) {
    scroller.scrollLeft = target;
    return;
  }

  const prev = scrollRafs.get(scroller);
  if (prev) cancelAnimationFrame(prev);

  const start = performance.now();
  // Slower ease-in-out so L/R title switches feel deliberate.
  const easeInOut = (t: number) =>
    t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;

  const step = (now: number) => {
    const t = Math.min(1, (now - start) / durationMs);
    scroller.scrollLeft = from + dist * easeInOut(t);
    if (t < 1) {
      scrollRafs.set(scroller, requestAnimationFrame(step));
    } else {
      scrollRafs.delete(scroller);
      scroller.scrollLeft = target;
    }
  };

  scrollRafs.set(scroller, requestAnimationFrame(step));
}

/** Center an item horizontally inside its overflow scroller. */
export function centerInScroller(
  scroller: HTMLElement,
  item: HTMLElement,
  durationMs = 520
) {
  const sRect = scroller.getBoundingClientRect();
  const iRect = item.getBoundingClientRect();
  const delta =
    iRect.left + iRect.width / 2 - (sRect.left + sRect.width / 2);
  const target = scroller.scrollLeft + delta;
  if (durationMs <= 0) {
    const prev = scrollRafs.get(scroller);
    if (prev) cancelAnimationFrame(prev);
    scrollRafs.delete(scroller);
    const max = Math.max(0, scroller.scrollWidth - scroller.clientWidth);
    scroller.scrollLeft = Math.max(0, Math.min(max, target));
    return;
  }
  smoothScrollLeft(scroller, target, durationMs);
}

function scrollCardIntoRow(el: HTMLElement, durationMs = 520) {
  const scroller =
    (el.closest(".solo-row-scroller") as HTMLElement | null) ||
    (el.closest(
      ".solo-series-season-rail, .solo-series-episode-rail, .solo-title-cast"
    ) as HTMLElement | null);
  if (!scroller) return;
  const card =
    (el.closest(".solo-card") as HTMLElement | null) ||
    (el.closest(
      ".solo-series-season, .solo-series-episode, .solo-title-person"
    ) as HTMLElement | null) ||
    el;
  centerInScroller(scroller, card, durationMs);
}

/** Prefer the card already under the same screen X (avoids huge row rewind). */
function nearestByScreenX(
  targets: HTMLElement[],
  fromEl: HTMLElement
): HTMLElement {
  const fromBox = (fromEl.closest(".solo-card") as HTMLElement | null) ?? fromEl;
  const fromRect = fromBox.getBoundingClientRect();
  const fromCx = fromRect.left + fromRect.width / 2;
  let best = targets[0];
  let bestDist = Infinity;
  for (const t of targets) {
    const box = (t.closest(".solo-card") as HTMLElement | null) ?? t;
    const r = box.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const dist = Math.abs(cx - fromCx);
    if (dist < bestDist) {
      bestDist = dist;
      best = t;
    }
  }
  return best;
}

function isVerticallyScrollable(node: HTMLElement | null): node is HTMLElement {
  if (!node) return false;
  if (node.scrollHeight <= node.clientHeight + 1) return false;
  const style = window.getComputedStyle(node);
  const oy = style.overflowY;
  return oy === "auto" || oy === "scroll" || oy === "overlay";
}

/** Vertical: only scroll if the item is clipped — do NOT force mid-screen. */
function softScrollIntoView(el: HTMLElement) {
  const target =
    (el.closest(".solo-card") as HTMLElement | null) ||
    (el.closest(
      ".solo-series-episode, .solo-series-season, .solo-title-person, .solo-title-recs-load"
    ) as HTMLElement | null) ||
    el;

  // Title page in the TV shell scrolls the shell (overlay is overflow:visible).
  // Prefer a real scroll container over a non-scrolling overlay ancestor.
  const shell = el.closest(".solo-shell-tv") as HTMLElement | null;
  const overlay = el.closest(
    ".solo-title-overlay.solo-title-page"
  ) as HTMLElement | null;
  const page =
    (isVerticallyScrollable(shell) && shell) ||
    (isVerticallyScrollable(overlay) && overlay) ||
    (document.querySelector(".solo-shell-tv") as HTMLElement | null) ||
    (document.scrollingElement as HTMLElement | null);
  if (!page) return;

  const rect = target.getBoundingClientRect();
  const viewH = window.innerHeight;
  const pad = Math.min(140, viewH * 0.14);
  let delta = 0;
  if (rect.top < pad) {
    delta = rect.top - pad;
  } else if (rect.bottom > viewH - pad) {
    delta = rect.bottom - (viewH - pad);
  }
  if (Math.abs(delta) < 2) return;

  const usesElementScroll =
    page instanceof HTMLElement &&
    page !== document.documentElement &&
    page !== document.body &&
    page.scrollHeight > page.clientHeight + 1;

  const from = usesElementScroll ? page.scrollTop : window.scrollY || window.pageYOffset;
  const max = usesElementScroll
    ? Math.max(0, page.scrollHeight - page.clientHeight)
    : Math.max(
        0,
        (document.documentElement.scrollHeight || document.body.scrollHeight) -
          window.innerHeight
      );
  const targetTop = Math.max(0, Math.min(max, from + delta));
  const start = performance.now();
  const duration = 420;
  const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;
  const key = page as HTMLElement;
  const prev = scrollRafs.get(key);
  if (prev) cancelAnimationFrame(prev);

  const step = (now: number) => {
    const t = Math.min(1, (now - start) / duration);
    const next = from + (targetTop - from) * easeOutCubic(t);
    if (usesElementScroll) {
      page.scrollTop = next;
    } else {
      window.scrollTo(0, next);
    }
    if (t < 1) {
      scrollRafs.set(key, requestAnimationFrame(step));
    } else {
      scrollRafs.delete(key);
    }
  };
  scrollRafs.set(key, requestAnimationFrame(step));
}

/** Scroll Solo TV home back to the hero (same as first paint). */
export function scrollTvShellToTop(durationMs = 480) {
  const page =
    (document.querySelector(".solo-shell-tv") as HTMLElement | null) ??
    (document.scrollingElement as HTMLElement | null);
  if (!page) return;

  const usesElementScroll =
    page instanceof HTMLElement && page.classList.contains("solo-shell-tv");
  const from = usesElementScroll
    ? page.scrollTop
    : window.scrollY || window.pageYOffset;
  if (from < 2) {
    if (usesElementScroll) page.scrollTop = 0;
    else window.scrollTo(0, 0);
    return;
  }

  const start = performance.now();
  const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;
  const key = page as HTMLElement;
  const prev = scrollRafs.get(key);
  if (prev) cancelAnimationFrame(prev);

  const step = (now: number) => {
    const t = Math.min(1, (now - start) / durationMs);
    const next = from * (1 - easeOutCubic(t));
    if (usesElementScroll) {
      page.scrollTop = next;
    } else {
      window.scrollTo(0, next);
    }
    if (t < 1) {
      scrollRafs.set(key, requestAnimationFrame(step));
    } else {
      scrollRafs.delete(key);
      if (usesElementScroll) page.scrollTop = 0;
      else window.scrollTo(0, 0);
    }
  };
  scrollRafs.set(key, requestAnimationFrame(step));
}

export function focusTvEl(
  el: HTMLElement | null | undefined,
  opts?: {
    pageScroll?: boolean;
    /** smooth = L/R within a row; instant = row change (no horizontal rewind) */
    rowScroll?: "smooth" | "instant" | "none";
  }
) {
  if (!el) return;
  markTvFocused(el);
  el.focus({ preventScroll: true });
  markTvFocused(el);
  const rowMode = opts?.rowScroll ?? "smooth";
  if (rowMode === "smooth") {
    scrollCardIntoRow(el, 520);
  } else if (rowMode === "instant") {
    scrollCardIntoRow(el, 0);
  }
  // Vertical: only if clipped.
  if (opts?.pageScroll !== false) {
    softScrollIntoView(el);
  }
}

/**
 * Step-focus rail for LG TV (home, anime, discover, bookmarks…):
 * top controls → rows/cards L/R → ArrowUp opens navbar.
 * Arrow keys never free-scroll the page.
 */
export function useTvHomeFocusRail(enabled: boolean, ready: boolean) {
  useEffect(() => {
    if (!enabled || !ready) return;

    document.documentElement.classList.add("webos-tv");
    document.body.classList.add("webos-tv-lock");

    const boot = window.setTimeout(() => {
      // Returning from /solo/title: restore scroll + the card that was opened.
      const ret = consumeTvReturnForCurrentPage();
      if (ret) {
        const shell = document.querySelector(
          ".solo-shell-tv"
        ) as HTMLElement | null;
        if (shell && ret.scrollTop >= 0) shell.scrollTop = ret.scrollTop;
        const el = document.querySelector(
          `[data-open-title][data-media-type="${ret.media}"][data-media-id="${ret.id}"]`
        ) as HTMLElement | null;
        if (el) {
          focusTvEl(el, { pageScroll: true, rowScroll: "instant" });
          return;
        }
        // Card not in DOM yet — try once more shortly.
        window.setTimeout(() => {
          if (focusTvTitleCard(ret.media, ret.id, ret.scrollTop)) {
            const again = document.querySelector(
              `[data-open-title][data-media-type="${ret.media}"][data-media-id="${ret.id}"]`
            ) as HTMLElement | null;
            if (again) focusTvEl(again, { pageScroll: true, rowScroll: "instant" });
            return;
          }
          scrollTvShellToTop(0);
          focusTvPageStart();
        }, 320);
        return;
      }
      scrollTvShellToTop(0);
      focusTvPageStart();
    }, 200);

    const blockFreeScroll = (e: Event) => {
      e.preventDefault();
    };

    const onFocusIn = (e: FocusEvent) => {
      const target = e.target;
      if (!(target instanceof HTMLElement)) return;
      if (target.closest(".solo-dock")) {
        const item =
          (target.closest(".solo-dock-item") as HTMLElement | null) ?? target;
        markTvFocused(item);
        return;
      }
      if (
        target.matches(
          "[data-tv-card], .solo-chip, .solo-segment-item, .solo-btn-primary, .solo-btn-secondary, .solo-glass-btn, .solo-discover-option, .solo-card-link, button.solo-card-link, .solo-series-season, .solo-series-episode-hit"
        ) ||
        target.closest("[data-tv-zone]")
      ) {
        markTvFocused(target);
      }
    };

    const onPointerOver = (e: Event) => {
      const raw = e.target;
      if (!(raw instanceof Element)) return;
      const target = raw.closest(
        "[data-tv-card], .solo-chip, .solo-segment-item, .solo-btn-primary, .solo-btn-secondary, .solo-glass-btn, .solo-discover-option, .solo-dock-item, .solo-series-season, .solo-series-episode-hit"
      ) as HTMLElement | null;
      if (!target || !isVisible(target)) return;
      const titleEl =
        (target.closest("[data-open-title]") as HTMLElement | null) ||
        (target.hasAttribute("data-open-title") ? target : null);
      setHoveredTitleEl(titleEl);
      // Magic Remote: never scroll/refocus on hover — that moves the card
      // out from under the cursor and eats the following click/OK press.
      if (document.activeElement === target) {
        markTvFocused(target);
        return;
      }
      markTvFocused(target);
      try {
        target.focus({ preventScroll: true });
      } catch {
        /* ignore */
      }
    };

    /** Magic Remote leave: drop stuck black dock chrome when pointer exits the item. */
    const onPointerOut = (e: Event) => {
      const pe = e as PointerEvent;
      const raw = pe.target;
      if (!(raw instanceof Element)) return;
      const from = raw.closest(".solo-dock-item") as HTMLElement | null;
      if (!from) return;
      const to =
        pe.relatedTarget instanceof Element
          ? (pe.relatedTarget.closest(".solo-dock-item") as HTMLElement | null)
          : null;
      if (to === from) return;
      // Leaving this dock item — clear its selection look unless remote still on it.
      if (document.activeElement === from || from.classList.contains("is-tv-focused")) {
        if (to) {
          // Moving to another tab — pointerover will select it.
          return;
        }
        // Left the dock entirely: clear chrome + blur so black does not stick.
        clearTvFocused();
        from.blur();
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      // Remote OK / Enter
      const isOk =
        e.key === "Enter" ||
        e.key === " " ||
        e.keyCode === 13 ||
        e.keyCode === 32;
      if (isOk) {
        const active = document.activeElement as HTMLElement | null;
        // On title page: OK activates the focused control (season/episode/play).
        if (document.querySelector(".solo-title-overlay") && active) {
          const actionable = active.closest(
            "button, a[href], [data-tv-card]"
          ) as HTMLElement | null;
          if (actionable && document.querySelector(".solo-title-overlay")?.contains(actionable)) {
            e.preventDefault();
            e.stopPropagation();
            actionable.click();
            return;
          }
        }
        if (!document.querySelector(".solo-title-overlay")) {
          const titleEl =
            (active?.closest?.("[data-open-title]") as HTMLElement | null) ||
            (document.querySelector(
              "[data-open-title].is-tv-focused, .is-tv-focused [data-open-title]"
            ) as HTMLElement | null);
          if (titleEl) {
            e.preventDefault();
            e.stopPropagation();
            const media = titleEl.getAttribute("data-media-type");
            const id = Number(titleEl.getAttribute("data-media-id"));
            if (media && Number.isFinite(id) && id > 0) {
              rememberTvTitleExit(media, id);
            }
            const href =
              titleEl instanceof HTMLAnchorElement
                ? titleEl.getAttribute("href")
                : null;
            if (href) {
              const path =
                href.startsWith("http") || href.startsWith("file:")
                  ? href
                  : isWebOsPackaged()
                    ? resolveWebOsUrl(href)
                    : withTvParam(href);
              window.location.assign(path);
            } else {
              titleEl.click();
            }
            return;
          }
          // Discover toolbar / dropdown options (and similar controls).
          const control = active?.closest(
            ".solo-discover-option, .solo-glass-btn, .solo-segment-item, .solo-btn-primary, .solo-btn-secondary"
          ) as HTMLElement | null;
          if (control) {
            e.preventDefault();
            e.stopPropagation();
            control.click();
            return;
          }
          // Dock Find / other dock buttons (OK must click; native Enter is flaky on webOS).
          const dockItem = active?.closest(
            ".solo-dock-item"
          ) as HTMLElement | null;
          if (dockItem) {
            e.preventDefault();
            e.stopPropagation();
            dockItem.click();
            return;
          }
          // Search field: Enter submits with live IME text (do not re-open keyboard).
          if (
            active instanceof HTMLInputElement &&
            active.hasAttribute("data-tv-search-input")
          ) {
            e.preventDefault();
            e.stopPropagation();
            document.dispatchEvent(new CustomEvent("oxide-search-submit"));
            try {
              active.form?.requestSubmit?.();
            } catch {
              /* ignore */
            }
            return;
          }
          // Search overlay buttons (Search / Close).
          const searchOverlay = document.querySelector(
            ".solo-search-overlay"
          ) as HTMLElement | null;
          if (searchOverlay && active) {
            const btn = active.closest(
              "button.solo-search-go, button.solo-search-close, [data-tv-search-go]"
            ) as HTMLElement | null;
            if (btn && searchOverlay.contains(btn)) {
              e.preventDefault();
              e.stopPropagation();
              btn.click();
              return;
            }
          }
        }
      }

      if (
        e.key !== "ArrowDown" &&
        e.key !== "ArrowUp" &&
        e.key !== "ArrowLeft" &&
        e.key !== "ArrowRight"
      ) {
        return;
      }

      const titleOverlay = document.querySelector(
        ".solo-title-overlay"
      ) as HTMLElement | null;
      if (titleOverlay) {
        e.preventDefault();
        e.stopPropagation();
        const activeTitle = document.activeElement as HTMLElement | null;
        // Prefer explicit zones (actions → seasons → episodes → cast → crew).
        // Only direct section zones — skip nested empty wrappers.
        const titleZones = Array.from(
          titleOverlay.querySelectorAll<HTMLElement>("[data-tv-zone]")
        ).filter((z) => {
          if (focusablesIn(z).length === 0) return false;
          // Drop a zone that merely wraps other zones (would steal Down).
          const childZones = z.querySelectorAll("[data-tv-zone]");
          return childZones.length === 0;
        });
        const zone =
          (activeTitle?.closest("[data-tv-zone]") as HTMLElement | null) ||
          titleZones[0] ||
          null;

        if (titleZones.length > 0 && zone) {
          const items = focusablesIn(zone);
          const idx = activeTitle ? items.indexOf(activeTitle) : -1;
          const zi = titleZones.indexOf(zone);
          if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
            if (items.length === 0) return;
            const at = idx < 0 ? 0 : idx;
            const next =
              e.key === "ArrowRight"
                ? items[Math.min(at + 1, items.length - 1)]
                : items[Math.max(at - 1, 0)];
            const zoneId = zone.getAttribute("data-tv-zone") || "";
            const inRail =
              zoneId === "title-seasons" ||
              zoneId === "title-episodes" ||
              zoneId === "title-cast" ||
              zoneId === "title-crew" ||
              zoneId.startsWith("title-recs");
            focusTvEl(next, {
              pageScroll: zoneId.startsWith("title-recs"),
              rowScroll: inRail ? "smooth" : "none",
            });
            return;
          }
          const targetZone =
            e.key === "ArrowDown" ? titleZones[zi + 1] : titleZones[zi - 1];
          if (!targetZone) return;
          const targets = focusablesIn(targetZone);
          if (targets.length === 0) return;
          const next =
            activeTitle && targets.length > 1
              ? nearestByScreenX(targets, activeTitle)
              : targets[0];
          const targetId = targetZone.getAttribute("data-tv-zone") || "";
          const targetRail =
            targetId === "title-cast" ||
            targetId === "title-crew" ||
            targetId === "title-seasons" ||
            targetId === "title-episodes" ||
            targetId.startsWith("title-recs");
          focusTvEl(next, {
            pageScroll: true,
            rowScroll: targetRail ? "instant" : "none",
          });
          // Bring lower title sections (cast / recs) into the TV viewport.
          try {
            next.scrollIntoView({
              block: targetId.startsWith("title-recs") ? "center" : "nearest",
              inline: "nearest",
            });
          } catch {
            /* ignore */
          }
          return;
        }

        // Fallback: flat list
        const titleItems = focusablesIn(titleOverlay);
        if (titleItems.length === 0) return;
        const tIdx = activeTitle ? titleItems.indexOf(activeTitle) : -1;
        const at = tIdx < 0 ? 0 : tIdx;
        const next =
          e.key === "ArrowRight" || e.key === "ArrowDown"
            ? titleItems[Math.min(at + 1, titleItems.length - 1)]
            : titleItems[Math.max(at - 1, 0)];
        focusTvEl(next, {
          pageScroll: e.key === "ArrowDown" || e.key === "ArrowUp",
        });
        return;
      }

      if (document.querySelector(".solo-search-overlay")) {
        // Let search handle its own input; still move across result cards.
        const searchZone = document.querySelector(
          ".solo-search-overlay"
        ) as HTMLElement | null;
        if (!searchZone) return;
        const searchItems = focusablesIn(searchZone);
        if (searchItems.length === 0) return;
        e.preventDefault();
        e.stopPropagation();
        const activeSearch = document.activeElement as HTMLElement | null;
        const typingInSearch =
          activeSearch instanceof HTMLInputElement &&
          activeSearch.hasAttribute("data-tv-search-input");
        // From the text field, Down jumps to first result (or Close).
        const resultCards = searchItems.filter(
          (el) =>
            !el.hasAttribute("data-tv-search-input") &&
            !el.hasAttribute("data-tv-search-go") &&
            !el.classList.contains("solo-search-close") &&
            !el.classList.contains("solo-search-go")
        );
        const chrome = searchItems.filter(
          (el) =>
            el.hasAttribute("data-tv-search-input") ||
            el.hasAttribute("data-tv-search-go") ||
            el.classList.contains("solo-search-close") ||
            el.classList.contains("solo-search-go")
        );
        const sIdx = activeSearch ? searchItems.indexOf(activeSearch) : -1;
        if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
          if (typingInSearch || activeSearch?.classList.contains("solo-search-close")) {
            const cIdx = activeSearch ? chrome.indexOf(activeSearch) : -1;
            const at = cIdx < 0 ? 0 : cIdx;
            const next =
              e.key === "ArrowRight"
                ? chrome[Math.min(at + 1, chrome.length - 1)]
                : chrome[Math.max(at - 1, 0)];
            focusTvEl(next, { pageScroll: false });
            return;
          }
          const at = sIdx < 0 ? 0 : sIdx;
          const next =
            e.key === "ArrowRight"
              ? searchItems[Math.min(at + 1, searchItems.length - 1)]
              : searchItems[Math.max(at - 1, 0)];
          focusTvEl(next, { pageScroll: false });
        } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          if (typingInSearch && e.key === "ArrowDown") {
            const land = resultCards[0] || chrome[1] || searchItems[0];
            focusTvEl(land, { pageScroll: true });
            return;
          }
          if (
            e.key === "ArrowUp" &&
            resultCards[0] &&
            activeSearch === resultCards[0]
          ) {
            focusTvEl(chrome[0] || searchItems[0], { pageScroll: false });
            return;
          }
          const gridRoot =
            (searchZone.querySelector(
              ".solo-search-grid"
            ) as HTMLElement | null) || searchZone;
          const at = sIdx < 0 ? 0 : sIdx;
          const cols = Math.max(1, gridColumnCount(gridRoot) || 4);
          const nextIdx =
            e.key === "ArrowDown"
              ? Math.min(at + cols, searchItems.length - 1)
              : Math.max(at - cols, 0);
          focusTvEl(searchItems[nextIdx], { pageScroll: true });
        }
        return;
      }

      const active = document.activeElement as HTMLElement | null;
      const dock = document.querySelector(
        ".solo-dock.is-open"
      ) as HTMLElement | null;
      const inDock = Boolean(active?.closest(".solo-dock.is-open"));

      // Top header menu: L/R moves across tabs; selection always starts at Home.
      const dockHasSelection = Boolean(
        dock?.querySelector(".solo-dock-item.is-tv-focused")
      );
      if (dock && (inDock || active?.closest(".solo-dock") || dockHasSelection)) {
        e.preventDefault();
        e.stopPropagation();
        const dockItems = Array.from(
          dock.querySelectorAll<HTMLElement>(".solo-dock-item[data-tv-card]")
        );
        if (dockItems.length === 0) return;
        const home =
          dockItems.find((el) => el.getAttribute("data-tv-nav") === "home") ??
          dockItems[0];
        const focusedItem =
          (active?.closest(".solo-dock-item[data-tv-card]") as HTMLElement | null) ??
          (dock.querySelector(".solo-dock-item.is-tv-focused") as HTMLElement | null);
        let dIdx = focusedItem ? dockItems.indexOf(focusedItem) : -1;
        if (dIdx < 0) {
          focusTvEl(home, { pageScroll: false, rowScroll: "none" });
          dIdx = dockItems.indexOf(home);
          if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
            scrollTvShellToTop();
            return;
          }
          if (e.key === "ArrowRight") {
            // First Right after landing on Home → move to next tab.
            const next = dockItems[Math.min(dIdx + 1, dockItems.length - 1)];
            focusTvEl(next, { pageScroll: false, rowScroll: "none" });
            return;
          }
          // ArrowDown falls through to leave-nav.
        }
        if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
          const next =
            e.key === "ArrowRight"
              ? dockItems[Math.min(dIdx + 1, dockItems.length - 1)]
              : dockItems[Math.max(dIdx - 1, 0)];
          focusTvEl(next, { pageScroll: false, rowScroll: "none" });
          return;
        }
        if (e.key === "ArrowDown") {
          document.dispatchEvent(
            new CustomEvent("oxide-tv-close-nav", { bubbles: true })
          );
          scrollTvShellToTop();
          focusTvPageStart();
          return;
        }
        if (e.key === "ArrowUp") {
          scrollTvShellToTop();
          focusTvEl(
            focusedItem && dockItems.includes(focusedItem)
              ? focusedItem
              : home,
            { pageScroll: false, rowScroll: "none" }
          );
        }
        return;
      }

      const zone = active?.closest("[data-tv-zone]") as HTMLElement | null;
      // Dropdown menus are entered via their trigger, not the vertical zone rail.
      const all = zones().filter(
        (z) =>
          !z.classList.contains("solo-dock") &&
          !z.classList.contains("is-closed") &&
          !isMenuZone(z)
      );

      e.preventDefault();
      e.stopPropagation();

      if (!zone) {
        scrollTvShellToTop();
        if (e.key === "ArrowUp") {
          clearTvFocused();
          document.dispatchEvent(
            new CustomEvent("oxide-tv-open-nav", { bubbles: true })
          );
          return;
        }
        focusTvPageStart();
        return;
      }

      const items = focusablesIn(zone);
      const idx = active ? items.indexOf(active) : -1;
      const zi = all.indexOf(zone);

      // Vertical dropdown menus: Up/Down move options; Left returns to trigger.
      if (isMenuZone(zone) && items.length > 0) {
        const at = idx < 0 ? 0 : idx;
        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          if (e.key === "ArrowDown") {
            const next = items[Math.min(at + 1, items.length - 1)];
            focusTvEl(next, { pageScroll: false, rowScroll: "none" });
            try {
              next.scrollIntoView({ block: "nearest" });
            } catch {
              /* ignore */
            }
            return;
          }
          if (at <= 0) {
            const trigger = menuTriggerFor(zone);
            if (trigger) {
              focusTvEl(trigger, { pageScroll: false, rowScroll: "none" });
              return;
            }
          }
          const next = items[Math.max(at - 1, 0)];
          focusTvEl(next, { pageScroll: false, rowScroll: "none" });
          try {
            next.scrollIntoView({ block: "nearest" });
          } catch {
            /* ignore */
          }
          return;
        }
        if (e.key === "ArrowLeft") {
          const trigger = menuTriggerFor(zone);
          if (trigger) {
            focusTvEl(trigger, { pageScroll: false, rowScroll: "none" });
          }
          return;
        }
        if (e.key === "ArrowRight") {
          // Stay in menu; Right does not leave options.
          return;
        }
      }

      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        if (items.length === 0) return;
        const at = idx < 0 ? 0 : idx;
        // Poster grids: stay on the current row (no wrap into next/prev line).
        if (isPosterGridZone(zone)) {
          const cols = gridColumnCount(zone);
          const rowStart = Math.floor(at / cols) * cols;
          const rowEnd = Math.min(rowStart + cols - 1, items.length - 1);
          const nextIdx =
            e.key === "ArrowRight"
              ? Math.min(at + 1, rowEnd)
              : Math.max(at - 1, rowStart);
          focusTvEl(items[nextIdx], { pageScroll: false, rowScroll: "none" });
          if (e.key === "ArrowRight" && nextIdx >= items.length - cols) {
            requestMoreFromGrid(zone);
          }
          return;
        }
        const next =
          e.key === "ArrowRight"
            ? items[Math.min(at + 1, items.length - 1)]
            : items[Math.max(at - 1, 0)];
        focusTvEl(next, { pageScroll: false, rowScroll: "smooth" });
        return;
      }

      // From a toolbar trigger: ArrowDown into an open sibling dropdown.
      if (e.key === "ArrowDown" && active) {
        const menuRoot = active.closest(".solo-discover-menu");
        const openMenu = menuRoot?.querySelector(
          ".solo-discover-dropdown[data-tv-zone]"
        ) as HTMLElement | null;
        if (openMenu && isVisible(openMenu)) {
          const opts = focusablesIn(openMenu);
          if (opts.length > 0) {
            const preferred =
              opts.find((el) => el.classList.contains("is-active")) ?? opts[0];
            focusTvEl(preferred, { pageScroll: false, rowScroll: "none" });
            return;
          }
        }
      }

      // Poster grid: move by one visual row inside the same zone.
      if (isPosterGridZone(zone) && items.length > 0) {
        const at = idx < 0 ? 0 : idx;
        const cols = gridColumnCount(zone);
        if (e.key === "ArrowDown") {
          const nextIdx = at + cols;
          if (nextIdx < items.length) {
            const land = Math.min(nextIdx, items.length - 1);
            focusTvEl(items[land], { pageScroll: true, rowScroll: "none" });
            // Preload when entering the last two rows.
            if (land >= items.length - cols * 2) requestMoreFromGrid(zone);
            return;
          }
          // Past last row: ask for more content; stay on current card.
          requestMoreFromGrid(zone);
          softScrollIntoView(items[at]);
          return;
        }
        if (e.key === "ArrowUp") {
          const nextIdx = at - cols;
          if (nextIdx >= 0) {
            focusTvEl(items[nextIdx], { pageScroll: true, rowScroll: "none" });
            return;
          }
          // Fall through to previous zone (toolbar / hero).
        }
      }

      // Top of the page: open top navbar and land remote focus on Home.
      if (e.key === "ArrowUp" && zi <= 0) {
        scrollTvShellToTop();
        clearTvFocused();
        document.dispatchEvent(
          new CustomEvent("oxide-tv-open-nav", { bubbles: true })
        );
        return;
      }

      const targetZone = e.key === "ArrowDown" ? all[zi + 1] : all[zi - 1];
      if (!targetZone) return;

      const targets = focusablesIn(targetZone);
      if (targets.length === 0) return;

      const isHeroZone =
        targetZone.getAttribute("data-tv-zone") === "hero" ||
        Boolean(targetZone.querySelector("#solo-hero-play"));

      if (e.key === "ArrowUp" && isHeroZone) {
        scrollTvShellToTop();
        focusTvPageStart();
        return;
      }

      // Row change: land on the card under the same screen X, snap row
      // scroll instantly, then only animate vertical page scroll.
      const next =
        active && targetZone.querySelector(".solo-row-scroller, [data-tv-card]")
          ? nearestByScreenX(targets, active)
          : targets[0];
      focusTvEl(next, {
        pageScroll: true,
        rowScroll: isPosterGridZone(targetZone) ? "none" : "instant",
      });
    };

    window.addEventListener("keydown", onKeyDown, true);
    document.addEventListener("focusin", onFocusIn, true);
    document.addEventListener("mouseover", onPointerOver, true);
    document.addEventListener("pointerover", onPointerOver, true);
    document.addEventListener("pointerout", onPointerOut, true);
    document.addEventListener("mouseout", onPointerOut, true);
    // Only block wheel free-scroll. Do NOT block touchmove — Magic Remote
    // cursor movement can synthesize touchmove and preventDefault kills clicks.
    window.addEventListener("wheel", blockFreeScroll, { passive: false });

    return () => {
      window.clearTimeout(boot);
      window.removeEventListener("keydown", onKeyDown, true);
      document.removeEventListener("focusin", onFocusIn, true);
      document.removeEventListener("mouseover", onPointerOver, true);
      document.removeEventListener("pointerover", onPointerOver, true);
      document.removeEventListener("pointerout", onPointerOut, true);
      document.removeEventListener("mouseout", onPointerOut, true);
      window.removeEventListener("wheel", blockFreeScroll);
      document.body.classList.remove("webos-tv-lock");
      clearTvFocused();
    };
  }, [enabled, ready]);
}

"use client";

import { useEffect, useRef, type RefObject } from "react";

const DRAG_THRESHOLD_PX = 10;

type DragScrollOptions = {
  /** Disable on TV remotes / when the rail should stay click-only. */
  enabled?: boolean;
};

/**
 * Click-and-drag horizontal scrolling for overflow-x rails.
 * Windows mice lack Mac-style sideways trackpad gestures — this fills that gap.
 * Also maps vertical wheel to horizontal scroll while the pointer is over the rail.
 *
 * Important: pointer capture / click suppression only kick in AFTER the drag
 * threshold, so ordinary card clicks (Top 10, posters, episodes) still work.
 */
export function bindDragScroll(el: HTMLElement): () => void {
  let pointerId: number | null = null;
  let startX = 0;
  let startScroll = 0;
  let armed = false;
  let dragging = false;
  let suppressClick = false;

  const setDraggingUi = (on: boolean) => {
    el.classList.toggle("is-drag-scrolling", on);
  };

  const unbindWindow = () => {
    window.removeEventListener("pointermove", onPointerMove);
    window.removeEventListener("pointerup", endGesture);
    window.removeEventListener("pointercancel", endGesture);
  };

  const clearGesture = () => {
    armed = false;
    dragging = false;
    pointerId = null;
    setDraggingUi(false);
    unbindWindow();
  };

  const onPointerMove = (e: PointerEvent) => {
    if (!armed || pointerId !== e.pointerId) return;
    const dx = e.clientX - startX;

    if (!dragging) {
      if (Math.abs(dx) < DRAG_THRESHOLD_PX) return;
      dragging = true;
      suppressClick = true;
      setDraggingUi(true);
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        /* ignore */
      }
    }

    el.scrollLeft = startScroll - dx;
    e.preventDefault();
  };

  const endGesture = (e: PointerEvent) => {
    if (pointerId !== e.pointerId) return;
    const wasDragging = dragging;
    if (wasDragging) {
      try {
        el.releasePointerCapture(e.pointerId);
      } catch {
        /* ignore */
      }
      // Keep suppressClick through the trailing click event, then clear.
      window.setTimeout(() => {
        suppressClick = false;
      }, 0);
    } else {
      suppressClick = false;
    }
    clearGesture();
  };

  const onPointerDown = (e: PointerEvent) => {
    if (e.pointerType === "touch") return; // native touch pan is fine
    if (e.button !== 0) return;
    // Nothing to drag when the row fully fits.
    if (el.scrollWidth <= el.clientWidth + 1) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest("input, textarea, select, [data-no-drag-scroll]")) {
      return;
    }
    // Arm only — do NOT capture yet, or card <a>/button clicks break.
    pointerId = e.pointerId;
    startX = e.clientX;
    startScroll = el.scrollLeft;
    armed = true;
    dragging = false;
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", endGesture);
    window.addEventListener("pointercancel", endGesture);
  };

  const onClickCapture = (e: MouseEvent) => {
    if (!suppressClick) return;
    e.preventDefault();
    e.stopPropagation();
    suppressClick = false;
  };

  const onWheel = (e: WheelEvent) => {
    const max = el.scrollWidth - el.clientWidth;
    if (max <= 0) return;

    // Horizontal trackpad swipe, or Shift+wheel → scroll the rail.
    // Plain vertical wheel must keep scrolling the page (don't steal it).
    const sideways =
      Math.abs(e.deltaX) > Math.abs(e.deltaY)
        ? e.deltaX
        : e.shiftKey
          ? e.deltaY
          : 0;
    if (sideways === 0) return;

    const next = Math.max(0, Math.min(max, el.scrollLeft + sideways));
    if (next === el.scrollLeft) return;
    el.scrollLeft = next;
    e.preventDefault();
  };

  const onDragStart = (e: DragEvent) => {
    // Browser image/link drag steals the gesture — always kill it in rails.
    e.preventDefault();
  };

  el.classList.add("solo-drag-scroll");
  el.addEventListener("pointerdown", onPointerDown);
  el.addEventListener("click", onClickCapture, true);
  el.addEventListener("dragstart", onDragStart, true);
  el.addEventListener("wheel", onWheel, { passive: false });

  return () => {
    clearGesture();
    suppressClick = false;
    el.classList.remove("solo-drag-scroll", "is-drag-scrolling");
    el.removeEventListener("pointerdown", onPointerDown);
    el.removeEventListener("click", onClickCapture, true);
    el.removeEventListener("dragstart", onDragStart, true);
    el.removeEventListener("wheel", onWheel);
  };
}

export function useDragScroll<T extends HTMLElement>(
  options: DragScrollOptions = {}
): RefObject<T | null> {
  const { enabled = true } = options;
  const ref = useRef<T | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || !enabled) return;
    return bindDragScroll(el);
  }, [enabled]);

  return ref;
}

/** Attach drag-scroll to an existing ref (episode/season rails, etc.). */
export function useDragScrollOnRef<T extends HTMLElement>(
  targetRef: RefObject<T | null>,
  options: DragScrollOptions = {}
): void {
  const { enabled = true } = options;

  useEffect(() => {
    const el = targetRef.current;
    if (!el || !enabled) return;
    return bindDragScroll(el);
  }, [enabled, targetRef]);
}

"use client";

import { useEffect, useRef } from "react";

import { useTvMode } from "@/hooks/useTvMode";
import type { ActiveSkipAction } from "@/lib/skipSegments";

export function SkipSegmentButton({
  action,
  onSkip,
  className = "",
}: {
  action: ActiveSkipAction | null;
  onSkip: (seekTo: number, kind: ActiveSkipAction["kind"]) => void;
  className?: string;
}) {
  const tv = useTvMode();
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const hadActionRef = useRef(false);

  // When Skip Intro appears while the bottom bar is already hidden, take TV focus.
  useEffect(() => {
    const has = Boolean(action);
    const appeared = has && !hadActionRef.current;
    hadActionRef.current = has;
    if (!appeared || !tv || !has) return;

    const id = window.requestAnimationFrame(() => {
      const btn = btnRef.current;
      if (!btn) return;
      const wrap = btn.closest(".oxide-skip-segment-wrap");
      if (!wrap?.classList.contains("oxide-skip-segment-wrap--lowered")) return;
      btn.focus({ preventScroll: true });
      btn.classList.add("is-tv-focused");
    });
    return () => window.cancelAnimationFrame(id);
  }, [action, tv]);

  useEffect(() => {
    if (action) return;
    btnRef.current?.classList.remove("is-tv-focused");
  }, [action]);

  if (!action) return null;
  return (
    <button
      ref={btnRef}
      type="button"
      className={`oxide-skip-segment ${className}`.trim()}
      data-tv-card="1"
      data-oxide="skip-intro"
      onClick={(e) => {
        e.stopPropagation();
        onSkip(action.seekTo, action.kind);
      }}
      onBlur={() => {
        btnRef.current?.classList.remove("is-tv-focused");
      }}
      onFocus={() => {
        btnRef.current?.classList.add("is-tv-focused");
      }}
    >
      {action.label}
    </button>
  );
}

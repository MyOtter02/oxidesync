"use client";

import {
  forwardRef,
  useLayoutEffect,
  useRef,
  type CSSProperties,
} from "react";

interface FloatingPlayerShellProps {
  isFullscreen: boolean;
  /** Corner mini-player while browsing the party catalog. */
  isPip?: boolean;
  inlineClassName: string;
  fullscreenClassName: string;
  pipClassName?: string;
  children: React.ReactNode;
}

type ShellMode = "pip" | "fullscreen" | "inline";

function resolveMode(isPip: boolean, isFullscreen: boolean): ShellMode {
  if (isPip) return "pip";
  if (isFullscreen) return "fullscreen";
  return "inline";
}

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

export const FloatingPlayerShell = forwardRef<
  HTMLDivElement,
  FloatingPlayerShellProps
>(function FloatingPlayerShell(
  {
    isFullscreen,
    isPip = false,
    inlineClassName,
    fullscreenClassName,
    pipClassName,
    children,
  },
  ref
) {
  const localRef = useRef<HTMLDivElement | null>(null);
  const prevModeRef = useRef<ShellMode | null>(null);
  const prevRectRef = useRef<DOMRect | null>(null);

  const mode = resolveMode(isPip, isFullscreen);
  const className = isPip
    ? pipClassName || fullscreenClassName
    : isFullscreen
      ? fullscreenClassName
      : inlineClassName;

  const setRefs = (node: HTMLDivElement | null) => {
    localRef.current = node;
    if (typeof ref === "function") ref(node);
    else if (ref) ref.current = node;
  };

  useLayoutEffect(() => {
    const el = localRef.current;
    if (!el) return;

    const prevMode = prevModeRef.current;
    const first = prevRectRef.current;
    const last = el.getBoundingClientRect();

    prevModeRef.current = mode;
    prevRectRef.current = last;

    const involvesPip = prevMode === "pip" || mode === "pip";

    if (
      !prevMode ||
      prevMode === mode ||
      !first ||
      !involvesPip ||
      prefersReducedMotion() ||
      first.width < 2 ||
      last.width < 2
    ) {
      return;
    }

    const dx = first.left - last.left;
    const dy = first.top - last.top;
    const sx = first.width / Math.max(last.width, 1);
    const sy = first.height / Math.max(last.height, 1);

    // Skip near-no-ops (layout jitter).
    if (
      Math.abs(dx) < 1 &&
      Math.abs(dy) < 1 &&
      Math.abs(sx - 1) < 0.02 &&
      Math.abs(sy - 1) < 0.02
    ) {
      return;
    }

    el.getAnimations().forEach((a) => a.cancel());

    const fromRadius = prevMode === "pip" ? "0.75rem" : "0px";
    const toRadius = mode === "pip" ? "0.75rem" : "0px";

    el.animate(
      [
        {
          transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})`,
          borderRadius: fromRadius,
          boxShadow:
            prevMode === "pip"
              ? "0 18px 50px rgba(0,0,0,0.65)"
              : "0 0 0 rgba(0,0,0,0)",
        },
        {
          transform: "translate(0px, 0px) scale(1, 1)",
          borderRadius: toRadius,
          boxShadow:
            mode === "pip"
              ? "0 18px 50px rgba(0,0,0,0.65)"
              : "0 0 0 rgba(0,0,0,0)",
        },
      ],
      {
        duration: 480,
        easing: "cubic-bezier(0.22, 1, 0.36, 1)",
        fill: "none",
      }
    );
  }, [mode]);

  const shellStyle: CSSProperties = {
    transformOrigin: "top left",
    willChange: mode === "pip" || isFullscreen ? "transform" : undefined,
  };

  return (
    <div
      ref={setRefs}
      className={`oxide-player-shell ${className}`}
      data-oxide-shell-mode={mode}
      style={shellStyle}
    >
      <div className="h-full w-full">{children}</div>
    </div>
  );
});

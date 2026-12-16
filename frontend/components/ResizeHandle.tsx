"use client";

import { useRef } from "react";

interface ResizeHandleProps {
  direction: "horizontal" | "vertical";
  onDrag: (delta: number) => void;
  onDragEnd?: () => void;
  className?: string;
  label?: string;
}

export function ResizeHandle({
  direction,
  onDrag,
  onDragEnd,
  className = "",
  label,
}: ResizeHandleProps) {
  const lastPos = useRef(0);

  const endDrag = (target: EventTarget | null, pointerId: number) => {
    if (target && "releasePointerCapture" in target) {
      (target as HTMLElement).releasePointerCapture(pointerId);
    }
    onDragEnd?.();
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    lastPos.current = direction === "horizontal" ? e.clientX : e.clientY;

    const onPointerMove = (ev: PointerEvent) => {
      const pos = direction === "horizontal" ? ev.clientX : ev.clientY;
      const delta = pos - lastPos.current;
      lastPos.current = pos;
      if (delta !== 0) onDrag(delta);
    };

    const onPointerUp = (ev: PointerEvent) => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
      endDrag(ev.target, ev.pointerId);
    };

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);
  };

  const isHorizontal = direction === "horizontal";

  return (
    <div
      role="separator"
      aria-orientation={isHorizontal ? "vertical" : "horizontal"}
      aria-label={label ?? (isHorizontal ? "Adjust width" : "Adjust height")}
      onPointerDown={onPointerDown}
      className={`group z-20 shrink-0 touch-none select-none ${
        isHorizontal
          ? "w-1.5 cursor-col-resize hover:bg-accent/30 active:bg-accent/50"
          : "h-1.5 cursor-row-resize hover:bg-accent/30 active:bg-accent/50"
      } ${className}`}
    >
      <div
        className={`pointer-events-none mx-auto rounded-full bg-gray-600/80 opacity-0 transition-opacity group-hover:opacity-100 group-active:opacity-100 ${
          isHorizontal ? "my-auto h-10 w-0.5" : "mt-auto h-0.5 w-10"
        }`}
        aria-hidden
      />
    </div>
  );
}

"use client";

import { useCallback, useRef, useState } from "react";

import { ResizeHandle } from "@/components/ResizeHandle";
import {
  clampWatchLayoutSizes,
  DEFAULT_WATCH_LAYOUT_SIZES,
  type WatchLayoutSizes,
} from "@/lib/watchLayoutSizes";

type LayoutMode = "default" | "fullwidth";

interface WatchPageLayoutProps {
  mode: LayoutMode;
  resizable: boolean;
  showVideoPicker: boolean;
  isFullscreen?: boolean;
  player: React.ReactNode;
  roomInfo: React.ReactNode;
  chatArea: React.ReactNode;
  videoPicker: React.ReactNode | null;
  onLayoutChanged?: () => void;
}

export function WatchPageLayout({
  mode,
  resizable,
  showVideoPicker,
  isFullscreen = false,
  player,
  roomInfo,
  chatArea,
  videoPicker,
  onLayoutChanged,
}: WatchPageLayoutProps) {
  const [sizes, setSizes] = useState<WatchLayoutSizes>(DEFAULT_WATCH_LAYOUT_SIZES);
  const [resizing, setResizing] = useState(false);
  const sizesRef = useRef(sizes);
  sizesRef.current = sizes;
  const splitRef = useRef<HTMLDivElement>(null);
  const columnRef = useRef<HTMLDivElement>(null);
  const dragBumpRaf = useRef(0);

  const patchSizes = useCallback((patch: Partial<WatchLayoutSizes>) => {
    setSizes((prev) => {
      const next = clampWatchLayoutSizes({ ...prev, ...patch });
      sizesRef.current = next;
      return next;
    });
  }, []);

  const isDefault = mode === "default";
  const isFullwidth = mode === "fullwidth";
  const hidePanels = isFullscreen;
  const theaterPanelClass = isFullwidth
    ? "opacity-45 saturate-[0.85] transition-[opacity,filter] duration-300 hover:opacity-90 hover:saturate-100 focus-within:opacity-90 focus-within:saturate-100"
    : "";

  const chatMobileMinH =
    isFullwidth
      ? "max-lg:min-h-[min(48vh,420px)]"
      : showVideoPicker
        ? "max-lg:min-h-[min(48vh,420px)]"
        : "max-lg:min-h-[min(52vh,460px)]";

  const pickerMobileMinH =
    isFullwidth
      ? "max-lg:min-h-[min(36vh,320px)]"
      : "max-lg:min-h-[min(36vh,320px)]";

  const notifyLayoutChanged = useCallback(() => {
    onLayoutChanged?.();
  }, [onLayoutChanged]);

  const beginResize = useCallback(() => {
    setResizing(true);
  }, []);

  const bumpDuringDrag = useCallback(() => {
    if (dragBumpRaf.current) return;
    dragBumpRaf.current = window.requestAnimationFrame(() => {
      dragBumpRaf.current = 0;
      window.dispatchEvent(new Event("resize"));
    });
  }, []);

  const endResize = useCallback(() => {
    setResizing(false);
    if (dragBumpRaf.current) {
      window.cancelAnimationFrame(dragBumpRaf.current);
      dragBumpRaf.current = 0;
    }
    notifyLayoutChanged();
  }, [notifyLayoutChanged]);

  const chatPickerRow = (fullWidthBottom = false) => (
    <div
      ref={splitRef}
      className={`flex min-h-0 w-full max-lg:shrink-0 ${
        resizable ? "h-full" : "gap-3 lg:h-full"
      } ${
        showVideoPicker && (resizable || fullWidthBottom)
          ? "flex-row items-stretch"
          : showVideoPicker
            ? "flex-col gap-3 lg:grid lg:grid-cols-2"
            : "flex-col gap-3"
      }`}
    >
      <div
        className={`flex min-h-0 min-w-0 flex-col overflow-hidden ${
          resizable || fullWidthBottom
            ? showVideoPicker
              ? "h-full self-stretch"
              : "h-full flex-1"
            : `${chatMobileMinH} lg:h-full lg:min-h-0`
        }`}
        style={
          showVideoPicker && (resizable || fullWidthBottom)
            ? { width: `${sizes.chatSplitRatio * 100}%` }
            : undefined
        }
      >
        {chatArea}
      </div>
      {showVideoPicker && videoPicker && (
        <>
          {(resizable || fullWidthBottom) && (
            <ResizeHandle
              direction="horizontal"
              label="Adjust chat / video picker"
              onDrag={(dx) => {
                beginResize();
                const w = splitRef.current?.clientWidth ?? 800;
                patchSizes({
                  chatSplitRatio: sizesRef.current.chatSplitRatio + dx / w,
                });
                bumpDuringDrag();
              }}
              onDragEnd={endResize}
            />
          )}
          <div
            className={`flex min-h-0 min-w-0 flex-col overflow-hidden ${
              resizable || fullWidthBottom
                ? "h-full flex-1 self-stretch"
                : `${pickerMobileMinH} lg:h-full lg:min-h-0`
            }`}
          >
            {videoPicker}
          </div>
        </>
      )}
    </div>
  );

  const videoRowStyle =
    resizable && (isDefault || isFullwidth)
      ? { flex: `${sizes.mainSplitRatio} 1 0%` }
      : undefined;

  const bottomRowStyle =
    resizable && (isDefault || isFullwidth)
      ? { flex: `${1 - sizes.mainSplitRatio} 1 0%` }
      : { flex: 1 };

  const onVerticalSplitDrag = (dy: number) => {
    const h = columnRef.current?.clientHeight ?? 600;
    patchSizes({
      mainSplitRatio: sizesRef.current.mainSplitRatio + dy / h,
    });
  };

  return (
    <div
      ref={columnRef}
      data-oxide-layout-resizing={resizing ? "1" : undefined}
      className={`flex min-h-0 w-full flex-1 flex-col overflow-hidden lg:h-full ${
        hidePanels ? "h-0 overflow-visible" : ""
      }`}
    >
      <div
        className={`flex min-h-0 w-full overflow-hidden bg-black ${
          isFullwidth
            ? resizable
              ? "min-h-0"
              : "shrink-0"
            : "flex-col lg:flex-row"
        }`}
        style={videoRowStyle}
      >
        <div
          className={`min-h-0 min-w-0 flex-1 overflow-hidden bg-black ${
            isFullwidth ? "h-full" : ""
          }`}
        >
          {player}
        </div>
        {isDefault && !hidePanels && (
          <>
            {resizable && (
              <ResizeHandle
                direction="horizontal"
                label="Adjust sidebar width"
                onDrag={(dx) => {
                  beginResize();
                  patchSizes({
                    sidebarWidth: sizesRef.current.sidebarWidth - dx,
                  });
                  bumpDuringDrag();
                }}
                onDragEnd={endResize}
              />
            )}
            <div
              className={`flex h-full min-h-0 flex-col overflow-hidden ${
                resizable ? "" : "w-full lg:w-80"
              } ${theaterPanelClass}`}
              style={resizable ? { width: sizes.sidebarWidth } : undefined}
            >
              {roomInfo}
            </div>
          </>
        )}
      </div>

      {resizable && !hidePanels && (isDefault || isFullwidth) && (
        <ResizeHandle
          direction="vertical"
          label={isFullwidth ? "Adjust video / panels" : "Adjust video / chat"}
          onDrag={(dy) => {
            beginResize();
            onVerticalSplitDrag(dy);
            bumpDuringDrag();
          }}
          onDragEnd={endResize}
        />
      )}

      {isDefault && !hidePanels && (
        <div
          className="flex min-h-0 w-full flex-col overflow-hidden"
          style={bottomRowStyle}
        >
          {chatPickerRow(false)}
        </div>
      )}

      {isFullwidth && !hidePanels && (
        <div
          className={`flex min-h-0 w-full flex-1 flex-col overflow-hidden lg:h-full lg:flex-row lg:items-stretch ${theaterPanelClass}`}
          style={bottomRowStyle}
        >
          <div
            className="flex h-full max-h-full min-h-0 w-full shrink-0 flex-col overflow-hidden max-lg:max-h-[min(28vh,240px)] lg:min-h-0"
            style={resizable ? { width: sizes.sidebarWidth } : { width: 320 }}
          >
            {roomInfo}
          </div>
          {resizable && (
            <ResizeHandle
              direction="horizontal"
              label="Adjust room panel"
              onDrag={(dx) => {
                beginResize();
                patchSizes({
                  sidebarWidth: sizesRef.current.sidebarWidth + dx,
                });
                bumpDuringDrag();
              }}
              onDragEnd={endResize}
            />
          )}
          <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
            {chatPickerRow(true)}
          </div>
        </div>
      )}
    </div>
  );
}

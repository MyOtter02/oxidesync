export interface WatchLayoutSizes {
  /** Room info sidebar width in default layout (px). */
  sidebarWidth: number;
  /** Share of vertical space for player + sidebar row (0–1). */
  mainSplitRatio: number;
  /** Share of bottom row width for chat when video picker is visible (0–1). */
  chatSplitRatio: number;
  /** Room info strip height in fullwidth layout (px). */
  sidePanelHeight: number;
}

export const DEFAULT_WATCH_LAYOUT_SIZES: WatchLayoutSizes = {
  sidebarWidth: 320,
  mainSplitRatio: 0.4,
  chatSplitRatio: 0.55,
  sidePanelHeight: 220,
};

function clamp(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, n));
}

export function clampWatchLayoutSizes(
  sizes: WatchLayoutSizes
): WatchLayoutSizes {
  return {
    sidebarWidth: clamp(sizes.sidebarWidth, 240, 560),
    mainSplitRatio: clamp(sizes.mainSplitRatio, 0.28, 0.72),
    chatSplitRatio: clamp(sizes.chatSplitRatio, 0.25, 0.75),
    sidePanelHeight: clamp(sizes.sidePanelHeight, 120, 420),
  };
}

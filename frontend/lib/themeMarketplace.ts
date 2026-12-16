/**
 * Theme marketplace catalog for Settings → Themes.
 * Default = shipping look (no user CSS override).
 * Desktop and TV each keep their own active theme + CSS.
 */

import {
  applyUserCss,
  readStoredUserCss,
  resolveThemeSurface,
  saveAndApplyUserCss,
  type ThemeSurface,
} from "@/lib/theme";

/** Shared mirror of the active theme pack id. */
export const ACTIVE_THEME_STORAGE_KEY = "oxidesync_active_theme_v1";
export const ACTIVE_THEME_STORAGE_KEYS = {
  desktop: "oxidesync_active_theme_desktop_v1",
  tv: "oxidesync_active_theme_tv_v1",
} as const;
export const DEFAULT_THEME_ID = "default";
export const CUSTOM_THEME_ID = "custom";

export type { ThemeSurface };

export type ThemePreview = {
  bg: string;
  surface: string;
  accent: string;
  text: string;
};

export type ThemeScreenshot = {
  /** Absolute URL or path under the themes catalog / public host. */
  src: string;
  caption?: string;
};

export type ThemeManifest = {
  id: string;
  name: string;
  version: string;
  description: string;
  author?: string;
  preview: ThemePreview;
  /** Empty string = shipping Default look. */
  css: string;
  builtin?: boolean;
  /** Marketplace gallery — community PRs require ≥ MIN_THEME_SCREENSHOTS. */
  screenshots?: ThemeScreenshot[];
  repository?: string;
  license?: string;
};

/** Official theme marketplace contribution guide (GitHub). */
export const THEME_CONTRIBUTE_URL =
  "https://github.com/WonderWeasel01/oxidesync/blob/main/themes/guides/CONTRIBUTING.md";

export const THEME_REGISTRY_URL =
  "https://github.com/WonderWeasel01/oxidesync/blob/main/themes/registry.json";

export const THEME_CATALOG_URL =
  "https://github.com/WonderWeasel01/oxidesync/tree/main/themes/catalog";

/** Community marketplace packs must ship at least this many screenshots. */
export const MIN_THEME_SCREENSHOTS = 3;

export function themeScreenshotCount(theme: ThemeManifest): number {
  return theme.screenshots?.filter((s) => Boolean(s?.src?.trim())).length ?? 0;
}

/** True when a community theme meets the marketplace screenshot rule. */
export function themeMeetsScreenshotRequirement(theme: ThemeManifest): boolean {
  if (theme.builtin || theme.id === DEFAULT_THEME_ID) return true;
  return themeScreenshotCount(theme) >= MIN_THEME_SCREENSHOTS;
}

type ThemeTokenSet = {
  bg: string;
  bgRgb: string;
  surface: string;
  surfaceRgb: string;
  surfaceRaised: string;
  surfaceRaisedRgb: string;
  surfaceOverlay: string;
  surfaceOverlayRgb: string;
  panel: string;
  panelRgb: string;
  accent: string;
  accentRgb: string;
  accentHover: string;
  accentGlow: string;
  accentGlowRgb: string;
  accentSoft: string;
  accentBright: string;
  text: string;
  textRgb: string;
  textMuted: string;
  border: string;
  borderRgb: string;
};

/** Space-separated RGB channels for `rgb(var(--x) / a)` usage. */
function hexToRgbChannels(hex: string): string {
  const raw = hex.replace("#", "").trim();
  const full =
    raw.length === 3
      ? raw
          .split("")
          .map((c) => c + c)
          .join("")
      : raw;
  const n = Number.parseInt(full, 16);
  if (!Number.isFinite(n) || full.length !== 6) return "0 0 0";
  return `${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255}`;
}

function tokensCss(t: ThemeTokenSet, label: string): string {
  const accentHoverRgb = hexToRgbChannels(t.accentHover);
  const accentSoftRgb = hexToRgbChannels(t.accentSoft);
  const accentBrightRgb = hexToRgbChannels(t.accentBright);
  const textMutedRgb = hexToRgbChannels(t.textMuted);
  return `/* Theme: ${label} */
:root {
  --ox-bg: ${t.bg};
  --ox-bg-rgb: ${t.bgRgb};
  --ox-surface: ${t.surface};
  --ox-surface-rgb: ${t.surfaceRgb};
  --ox-surface-raised: ${t.surfaceRaised};
  --ox-surface-raised-rgb: ${t.surfaceRaisedRgb};
  --ox-surface-overlay: ${t.surfaceOverlay};
  --ox-surface-overlay-rgb: ${t.surfaceOverlayRgb};
  --ox-panel: ${t.panel};
  --ox-panel-rgb: ${t.panelRgb};
  --ox-accent: ${t.accent};
  --ox-accent-rgb: ${t.accentRgb};
  --ox-accent-hover: ${t.accentHover};
  --ox-accent-hover-rgb: ${accentHoverRgb};
  --ox-accent-glow: ${t.accentGlow};
  --ox-accent-glow-rgb: ${t.accentGlowRgb};
  --ox-accent-soft: ${t.accentSoft};
  --ox-accent-soft-rgb: ${accentSoftRgb};
  --ox-accent-bright: ${t.accentBright};
  --ox-accent-bright-rgb: ${accentBrightRgb};
  --ox-text: ${t.text};
  --ox-text-rgb: ${t.textRgb};
  --ox-text-muted: ${t.textMuted};
  --ox-text-muted-rgb: ${textMutedRgb};
  --ox-border: ${t.border};
  --ox-border-rgb: ${t.borderRgb};
  --cyber-blue: var(--ox-accent);
}
`;
}

/** Shipping Oxidesync look (no override). */
export const DEFAULT_THEME: ThemeManifest = {
  id: DEFAULT_THEME_ID,
  name: "Default",
  version: "1.0.0",
  description:
    "The built-in Oxidesync look: deep black surfaces with cobalt accent.",
  author: "oxidesync",
  license: "MIT",
  repository: THEME_CATALOG_URL,
  preview: {
    bg: "#000000",
    surface: "#080810",
    accent: "#2b50c0",
    text: "#ffffff",
  },
  css: "",
  builtin: true,
  screenshots: [],
};

const CYAN_CSS = tokensCss(
  {
    bg: "#02040a",
    bgRgb: "2 4 10",
    surface: "#070b14",
    surfaceRgb: "7 11 20",
    surfaceRaised: "#0c1220",
    surfaceRaisedRgb: "12 18 32",
    surfaceOverlay: "#121a2c",
    surfaceOverlayRgb: "18 26 44",
    panel: "#0a101c",
    panelRgb: "10 16 28",
    accent: "#0891b2",
    accentRgb: "8 145 178",
    accentHover: "#06b6d4",
    accentGlow: "#22d3ee",
    accentGlowRgb: "34 211 238",
    accentSoft: "#67e8f9",
    accentBright: "#38bdf8",
    text: "#f0f9ff",
    textRgb: "240 249 255",
    textMuted: "#8ba3b8",
    border: "#1e2a3c",
    borderRgb: "30 42 60",
  },
  "Cyan"
);

const EMBER_CSS = tokensCss(
  {
    bg: "#0a0604",
    bgRgb: "10 6 4",
    surface: "#140c08",
    surfaceRgb: "20 12 8",
    surfaceRaised: "#1c100c",
    surfaceRaisedRgb: "28 16 12",
    surfaceOverlay: "#281814",
    surfaceOverlayRgb: "40 24 20",
    panel: "#18100c",
    panelRgb: "24 16 12",
    accent: "#c2410c",
    accentRgb: "194 65 12",
    accentHover: "#ea580c",
    accentGlow: "#fb923c",
    accentGlowRgb: "251 146 60",
    accentSoft: "#fdba74",
    accentBright: "#f97316",
    text: "#fff7ed",
    textRgb: "255 247 237",
    textMuted: "#a8a29e",
    border: "#3f2a22",
    borderRgb: "63 42 34",
  },
  "Ember"
);

const FOREST_CSS = tokensCss(
  {
    bg: "#030806",
    bgRgb: "3 8 6",
    surface: "#071210",
    surfaceRgb: "7 18 16",
    surfaceRaised: "#0c1a16",
    surfaceRaisedRgb: "12 26 22",
    surfaceOverlay: "#12241e",
    surfaceOverlayRgb: "18 36 30",
    panel: "#0a1612",
    panelRgb: "10 22 18",
    accent: "#059669",
    accentRgb: "5 150 105",
    accentHover: "#10b981",
    accentGlow: "#34d399",
    accentGlowRgb: "52 211 153",
    accentSoft: "#6ee7b7",
    accentBright: "#2dd4bf",
    text: "#ecfdf5",
    textRgb: "236 253 245",
    textMuted: "#86a89a",
    border: "#1e332c",
    borderRgb: "30 51 44",
  },
  "Forest"
);

const VIOLET_CSS = tokensCss(
  {
    bg: "#06040c",
    bgRgb: "6 4 12",
    surface: "#0c0816",
    surfaceRgb: "12 8 22",
    surfaceRaised: "#140e22",
    surfaceRaisedRgb: "20 14 34",
    surfaceOverlay: "#1c1630",
    surfaceOverlayRgb: "28 22 48",
    panel: "#120c1c",
    panelRgb: "18 12 28",
    accent: "#7c3aed",
    accentRgb: "124 58 237",
    accentHover: "#8b5cf6",
    accentGlow: "#a78bfa",
    accentGlowRgb: "167 139 250",
    accentSoft: "#c4b5fd",
    accentBright: "#818cf8",
    text: "#f5f3ff",
    textRgb: "245 243 255",
    textMuted: "#9ca3af",
    border: "#2e2640",
    borderRgb: "46 38 64",
  },
  "Violet"
);

const PASTEL_ANIME_CSS = `/* Theme: Pastel Anime
 * Soft sakura/lilac night chrome. Keeps the Oxidesync logo.
 * Top search bar + hamburger sidebar drawer (no bottom navbar).
 */
:root {
  --ox-bg: #14101c;
  --ox-bg-rgb: 20 16 28;
  --ox-surface: #1c1628;
  --ox-surface-rgb: 28 22 40;
  --ox-surface-raised: #241c34;
  --ox-surface-raised-rgb: 36 28 52;
  --ox-surface-overlay: #2e2442;
  --ox-surface-overlay-rgb: 46 36 66;
  --ox-panel: #1a1426;
  --ox-panel-rgb: 26 20 38;
  --ox-accent: #f9a8d4;
  --ox-accent-rgb: 249 168 212;
  --ox-accent-hover: #fbcfe8;
  --ox-accent-hover-rgb: 251 207 232;
  --ox-accent-glow: #f0abfc;
  --ox-accent-glow-rgb: 240 171 252;
  --ox-accent-soft: #f5d0fe;
  --ox-accent-soft-rgb: 245 208 254;
  --ox-accent-bright: #e879f9;
  --ox-accent-bright-rgb: 232 121 249;
  --ox-text: #fdf2f8;
  --ox-text-rgb: 253 242 248;
  --ox-text-muted: #d8c4e0;
  --ox-text-muted-rgb: 216 196 224;
  --ox-border: #3d3154;
  --ox-border-rgb: 61 49 84;
  --ox-radius: 0.65rem;
  --ox-btn-radius: 0.7rem;
  --ox-hero-min-h: clamp(360px, 62vw, 520px);
  --ox-hero-min-h-md: clamp(560px, 78vh, 820px);
  --ox-card-w: clamp(8.5rem, 16vw, 11rem);
  --ox-card-w-md: clamp(9rem, 12vw, 11.5rem);
  --ox-card-gap: 0.75rem;
  --ox-poster-radius: 0.75rem;
  --ox-poster-bg: #241c34;
  --ox-title-panel-max: 64rem;
  --ox-title-panel-radius: 1rem;
  --ox-title-panel-bg: #14101c;
  --ox-title-page-bg: #14101c;
  --ox-title-poster-w: 11rem;
  --ox-modal-overlay: rgb(20 16 28 / 0.78);
  --ox-player-radius: 0.85rem;
  --ox-player-controls-radius: 0.85rem;
  --ox-episode-active: rgb(249 168 212 / 0.18);
  --ox-episode-active-border: rgb(249 168 212 / 0.55);
  --ox-nav-layout: sidebar;
  --ox-sidebar-w: 15.5rem;
  --cyber-blue: var(--ox-accent);
  /* Shift cobalt/chrome wordmark toward sakura/lilac */
  --ox-brand-filter:
    hue-rotate(128deg)
    saturate(1.35)
    brightness(1.12)
    contrast(1.06)
    drop-shadow(0 0 14px rgb(249 168 212 / 0.35));
}

/* ── Shell / page ── */
.solo-shell,
.solo-page,
.solo-watch-desktop,
.solo-watch-stage {
  background: var(--ox-bg) !important;
}

html[data-ox-nav="sidebar"] .solo-shell:not(.solo-shell-tv) {
  padding-bottom: 0 !important;
}

html[data-ox-nav="sidebar"] .solo-shell:not(.solo-shell-tv) .solo-dock {
  left: 0 !important;
  right: auto !important;
  top: 0 !important;
  bottom: auto !important;
  transform: translateX(-105%) !important;
}

html[data-ox-nav="sidebar"] .solo-shell:not(.solo-shell-tv) .solo-dock.is-open {
  transform: translateX(0) !important;
}

html[data-ox-nav="sidebar"] .solo-dock-surface {
  background: rgb(28 22 40 / 0.72);
  border-color: rgb(61 49 84 / 0.65);
  box-shadow: none;
  backdrop-filter: blur(14px);
}

html[data-ox-nav="sidebar"] .solo-search-overlay-dock .solo-search-bar-dock,
.solo-search-overlay-dock.is-topbar .solo-search-bar-dock {
  background: rgb(36 28 52 / 0.92);
  border-color: rgb(249 168 212 / 0.28);
  border-radius: 999px;
  box-shadow: 0 12px 36px rgb(0 0 0 / 0.4);
}

html[data-ox-nav="sidebar"] .solo-search-results.is-visible,
.solo-search-overlay-dock.is-topbar .solo-search-results.is-visible {
  background: rgb(28 22 40 / 0.88);
  border-color: rgb(61 49 84 / 0.7);
  border-radius: 1rem;
}

.solo-search input,
.solo-search-field,
input.solo-input,
.cyber-input {
  border-radius: 999px;
  background: #241c34;
  border-color: #3d3154;
}

/* ── Top navbar (keep Oxidesync logo) ── */
html[data-ox-nav="sidebar"] .solo-shell:not(.solo-shell-tv) .solo-topbar,
html[data-ox-nav="sidebar"] .solo-shell:not(.solo-shell-tv) .solo-topbar-cyber {
  background: linear-gradient(
    180deg,
    rgb(20 16 28 / 0.55) 0%,
    rgb(20 16 28 / 0.12) 100%
  );
  border: 0;
  box-shadow: none;
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  padding: 0.85rem 1.25rem;
}

html[data-ox-nav="sidebar"] .solo-brand-logo-wordmark {
  display: block !important;
  mix-blend-mode: screen;
  filter: var(--ox-brand-filter);
}

html[data-ox-nav="sidebar"] .solo-top-search {
  max-width: min(40rem, 52vw);
  background: rgb(36 28 52 / 0.72);
  border: 1px solid rgb(249 168 212 / 0.22);
  color: rgb(253 242 248 / 0.78);
  padding: 0.65rem 1.1rem;
}

html[data-ox-nav="sidebar"] .solo-top-actions [data-oxide="party"],
html[data-ox-nav="sidebar"] .solo-top-actions [data-oxide="proxy"],
html[data-ox-nav="sidebar"] .solo-top-actions .solo-top-settings-btn {
  display: none !important;
}

html[data-ox-nav="sidebar"] .solo-top-icon-btn.solo-top-profile {
  width: 2.35rem;
  height: 2.35rem;
  min-width: 2.35rem;
  min-height: 2.35rem;
  padding: 0 !important;
  border-radius: 50% !important;
  border: 2px solid rgb(249 168 212 / 0.65) !important;
  overflow: hidden !important;
  background: transparent !important;
  box-shadow: none !important;
  -webkit-mask-image: -webkit-radial-gradient(white, black);
}

html[data-ox-nav="sidebar"] .solo-top-icon-btn.solo-top-profile:hover {
  background: transparent !important;
  box-shadow: 0 0 0 2px rgb(249 168 212 / 0.45) !important;
}

html[data-ox-nav="sidebar"] .solo-top-profile-avatar,
html[data-ox-nav="sidebar"] .solo-top-profile .oxide-profile-avatar-media {
  position: absolute !important;
  inset: 0 !important;
  width: 100% !important;
  height: 100% !important;
  border-radius: 50% !important;
  border: 0 !important;
  background: transparent !important;
  overflow: hidden !important;
}

html[data-ox-nav="sidebar"] .solo-top-profile-avatar img,
html[data-ox-nav="sidebar"] .solo-top-profile-avatar video,
html[data-ox-nav="sidebar"] .solo-top-profile .oxide-profile-avatar-media img,
html[data-ox-nav="sidebar"] .solo-top-profile .oxide-profile-avatar-media video {
  position: absolute !important;
  inset: 0 !important;
  width: 100% !important;
  height: 100% !important;
  object-fit: cover !important;
  object-position: center !important;
  border-radius: 50% !important;
  background: transparent !important;
}

html[data-ox-nav="sidebar"] .solo-top-menu {
  color: #fdf2f8;
}

/* ── Sidebar drawer ── */
html[data-ox-nav="sidebar"] .solo-shell:not(.solo-shell-tv) .solo-dock-surface {
  background: #1c1628;
  border-right: 1px solid #3d3154;
  padding: 1.1rem 0.9rem 1.25rem;
}

html[data-ox-nav="sidebar"] .solo-dock-brand-desktop {
  margin-bottom: 1.35rem;
  padding: 0.1rem 0.25rem;
}

html[data-ox-nav="sidebar"] .solo-dock-brand-mark {
  width: min(10rem, 100%);
  mix-blend-mode: screen;
  filter: var(--ox-brand-filter);
}

html[data-ox-nav="sidebar"] .solo-shell:not(.solo-shell-tv) .solo-dock-item {
  color: #d8c4e0;
  border-radius: 0.75rem;
}

html[data-ox-nav="sidebar"] .solo-shell:not(.solo-shell-tv) .solo-dock-item.is-active {
  background: rgb(249 168 212 / 0.18) !important;
  color: #fdf2f8 !important;
}

@media (hover: hover) {
  html[data-ox-nav="sidebar"] .solo-shell:not(.solo-shell-tv) .solo-dock-item:hover,
  html[data-ox-nav="sidebar"] .solo-shell:not(.solo-shell-tv) .solo-dock-item:focus-visible {
    background: rgb(249 168 212 / 0.12) !important;
    color: #fdf2f8;
  }

  html[data-ox-nav="sidebar"] .solo-shell:not(.solo-shell-tv) .solo-dock-item.is-active:hover,
  html[data-ox-nav="sidebar"] .solo-shell:not(.solo-shell-tv) .solo-dock-item.is-active:focus-visible {
    background: rgb(249 168 212 / 0.22) !important;
  }

  html[data-ox-nav="sidebar"] .solo-shell:not(.solo-shell-tv) .solo-dock-item:hover::before,
  html[data-ox-nav="sidebar"] .solo-shell:not(.solo-shell-tv) .solo-dock-item:focus-visible::before {
    background: rgb(249 168 212 / 0.1);
    box-shadow: inset 3px 0 0 #f9a8d4;
  }

  html[data-ox-nav="sidebar"] .solo-shell:not(.solo-shell-tv) .solo-dock-item:hover .solo-dock-icon,
  html[data-ox-nav="sidebar"] .solo-shell:not(.solo-shell-tv) .solo-dock-item:focus-visible .solo-dock-icon {
    filter: drop-shadow(0 0 10px rgb(249 168 212 / 0.55));
    color: #f9a8d4;
  }

  html[data-ox-nav="sidebar"] .solo-shell:not(.solo-shell-tv) .solo-dock-item:hover .solo-dock-label,
  html[data-ox-nav="sidebar"] .solo-shell:not(.solo-shell-tv) .solo-dock-item:focus-visible .solo-dock-label {
    color: #fbcfe8;
  }
}

html[data-ox-nav="sidebar"] .solo-dock-divider {
  background: #3d3154;
}

/* ── Streaming on TV: float bottom-right (not inside sidebar drawer) ── */
html[data-ox-nav="sidebar"] .solo-cast-chip-float {
  position: fixed !important;
  right: 1.15rem !important;
  bottom: 1.15rem !important;
  left: auto !important;
  top: auto !important;
  z-index: 48 !important;
  max-width: min(15.5rem, calc(100vw - 2rem));
  border-radius: 999px;
  border-color: rgb(249 168 212 / 0.35);
  background: rgb(28 22 40 / 0.88);
  box-shadow:
    0 14px 36px rgb(0 0 0 / 0.45),
    0 0 0 1px rgb(249 168 212 / 0.12);
}

html[data-ox-nav="sidebar"] .solo-cast-chip-float:hover,
html[data-ox-nav="sidebar"] .solo-cast-chip-float:focus-visible {
  border-color: rgb(249 168 212 / 0.55);
  background: rgb(36 28 52 / 0.94);
}

/* ── Hero ── */
.solo-hero-fade {
  background:
    linear-gradient(90deg, rgba(20, 16, 28, 0.94) 0%, rgba(20, 16, 28, 0.45) 44%, transparent 74%),
    linear-gradient(0deg, #14101c 0%, transparent 58%);
}

.solo-hero-bg.is-active {
  opacity: 0.84;
}

.solo-hero-content {
  max-width: 36rem;
  padding-bottom: 2.8rem;
}

.solo-hero-overview {
  color: rgb(253 242 248 / 0.82);
  font-size: 0.92rem;
  -webkit-line-clamp: 4;
}

.solo-hero-kicker .solo-hero-tag:first-child {
  color: #86efac;
  font-weight: 800;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.solo-hero-dot {
  width: 1.15rem;
  height: 0.16rem;
  border-radius: 999px;
  background: rgba(253, 242, 248, 0.28);
}

.solo-hero-dot.is-active {
  width: 1.9rem;
  background: #f9a8d4;
}

.solo-hero-dots {
  left: 1rem;
  right: auto;
  bottom: 1.15rem;
}

/* ── Buttons ── */
/* ── Buttons (squircle, not pills) ── */
.solo-btn-primary,
.solo-btn-secondary,
.solo-btn-icon,
.cyber-btn {
  border-radius: var(--ox-btn-radius) !important;
}

.solo-btn-primary {
  background: #e8e8e8;
  color: #141414;
  border: 0;
  box-shadow: none;
  font-weight: 700;
  padding: 0.72rem 1.25rem;
}

.solo-btn-primary:hover:not(:disabled) {
  background: #f2f2f2;
  box-shadow: none;
  transform: none;
}

.solo-btn-secondary {
  background: #1a1a1b;
  border: 0;
  color: #e8e8e8;
  backdrop-filter: none;
}

.solo-btn-secondary:hover:not(:disabled) {
  background: #262628;
  border: 0;
  transform: none;
}

/* Light squircle icons (bookmark / share) */
.solo-hero-actions .solo-btn-icon,
.solo-title-actions .solo-btn-icon {
  background: #e8e8e8 !important;
  border: 0 !important;
  color: #1a1a1b !important;
  border-radius: var(--ox-btn-radius) !important;
}

.solo-hero-actions .solo-btn-icon:hover:not(:disabled),
.solo-title-actions .solo-btn-icon:hover:not(:disabled) {
  background: #f2f2f2 !important;
  color: #000 !important;
}

/* Dark squircle icons (trailer / cast / play-tv) */
.solo-hero-actions [data-oxide="play-tv"],
.solo-hero-actions [data-oxide="trailer"],
.solo-title-actions [data-oxide="play-tv"],
.solo-title-actions [data-oxide="trailer"] {
  background: #1a1a1b !important;
  color: #e8e8e8 !important;
}

.solo-hero-actions [data-oxide="play-tv"]:hover:not(:disabled),
.solo-hero-actions [data-oxide="trailer"]:hover:not(:disabled),
.solo-title-actions [data-oxide="play-tv"]:hover:not(:disabled),
.solo-title-actions [data-oxide="trailer"]:hover:not(:disabled) {
  background: #262628 !important;
  color: #fff !important;
}

/* ── Rails / posters ── */
.solo-row-title {
  display: inline-flex;
  align-items: center;
  gap: 0.55rem;
  font-weight: 700;
  letter-spacing: 0.01em;
}

.solo-row-title::before {
  content: "";
  display: inline-block;
  width: 0.18rem;
  height: 1em;
  border-radius: 999px;
  background: var(--ox-accent);
  flex-shrink: 0;
}

.solo-poster,
.solo-poster-frame {
  border-radius: var(--ox-poster-radius);
  box-shadow: 0 10px 28px rgb(20 16 28 / 0.45);
}

.solo-chip {
  border-radius: 999px;
  background: #241c34;
  border-color: #3d3154;
}

.solo-chip.is-active {
  background: rgb(249 168 212 / 0.28);
  border-color: transparent;
  color: #fdf2f8;
}

/* ── Title page ── */
.solo-title-overlay.solo-title-page,
.solo-title-overlay.solo-title-page .solo-title-panel,
.solo-title-overlay.solo-title-page .solo-title-hero,
.solo-title-overlay.solo-title-page .solo-title-body-rest {
  background: #14101c !important;
  border: 0 !important;
  box-shadow: none !important;
}

.solo-title-overlay.solo-title-page .solo-title-hero {
  min-height: 0;
  justify-content: flex-start;
}

.solo-title-overlay.solo-title-page .solo-title-hero .solo-title-bg {
  opacity: 0.62;
  object-position: center top;
  min-height: clamp(18rem, 42vh, 28rem);
}

.solo-title-overlay.solo-title-page .solo-title-hero .solo-title-fade {
  background:
    linear-gradient(
      90deg,
      rgb(20 16 28 / 0.9) 0%,
      rgb(20 16 28 / 0.55) 44%,
      rgb(20 16 28 / 0.18) 72%,
      transparent 100%
    ),
    linear-gradient(
      180deg,
      rgb(20 16 28 / 0.12) 0%,
      rgb(20 16 28 / 0.48) 42%,
      rgb(20 16 28 / 0.92) 80%,
      #14101c 100%
    );
}

.solo-title-overlay.solo-title-page .solo-title-poster {
  border-radius: 0.4rem !important;
  box-shadow: 0 14px 36px rgb(0 0 0 / 0.45);
}

.solo-title-overlay.solo-title-page .solo-title-main,
.solo-title-overlay.solo-title-page .solo-title-copy {
  align-items: flex-start !important;
  justify-content: flex-start !important;
}

.solo-title-badge {
  background: #f9a8d4;
  color: #14101c;
  border-radius: 0.45rem;
  text-transform: uppercase;
}

.solo-title-badge.is-muted {
  background: rgb(253 242 248 / 0.16);
  color: #fdf2f8;
}

.solo-title-original {
  color: #d8c4e0;
  font-size: 0.9rem;
}

.solo-title-overlay.solo-title-page .solo-title-heading {
  margin-top: 0.15rem;
  font-size: clamp(1.9rem, 4.4vw, 2.9rem);
  font-weight: 800;
  letter-spacing: -0.025em;
  color: #fdf2f8;
}

.solo-title-genre {
  background: #1a1426;
  border-color: #3d3154;
  color: #fdf2f8;
  border-radius: 0.45rem;
}

.solo-title-overview-hero {
  color: rgb(253 242 248 / 0.9);
  max-width: 40rem;
}

.solo-title-overlay.solo-title-page .solo-title-actions .solo-btn-primary {
  background: #e8e8e8;
  color: #141414;
  border-radius: var(--ox-btn-radius) !important;
  padding: 0.78rem 1.35rem;
  gap: 0.45rem;
  box-shadow: none;
}

.solo-title-overlay.solo-title-page .solo-title-actions .solo-btn-icon {
  margin: 0;
  border-radius: var(--ox-btn-radius) !important;
}

.solo-title-close,
.solo-title-bookmark-btn {
  border-radius: var(--ox-btn-radius) !important;
  background: #1a1a1b !important;
  border-color: transparent !important;
  box-shadow: none !important;
}

.solo-title-tab {
  color: #d8c4e0;
  background: #241c34;
  border-radius: var(--ox-btn-radius);
}

.solo-title-tab.is-active {
  background: #fdf2f8;
  color: #14101c;
}

.solo-title-overlay.solo-title-page .solo-series-picker-embedded .solo-series-episode-still {
  border-color: #3d3154;
  background: #1c1628;
}

.solo-title-overlay.solo-title-page .solo-series-picker-embedded .solo-series-episode-overview {
  color: #d8c4e0;
}

.solo-title-recs .solo-row-title {
  display: inline-flex;
  align-items: center;
  gap: 0.55rem;
}

.solo-title-recs .solo-row-title::before {
  content: "";
  display: inline-block;
  width: 0.18rem;
  height: 1em;
  border-radius: 999px;
  background: var(--ox-accent);
}

.solo-series-season {
  border-radius: 999px;
  background: #241c34;
}

.solo-series-season.is-active,
.solo-title-page .solo-series-season.is-active {
  background: rgb(249 168 212 / 0.22);
  color: #fdf2f8;
  box-shadow: inset 0 0 0 1px rgb(249 168 212 / 0.45);
}

/* ── Player ── */
.solo-watch-bar,
.solo-watch-controls {
  background: #1c1628;
  border-color: #3d3154;
}

.solo-player {
  border: 0;
  background: #14101c;
}

.player-seek {
  --seek-fill: var(--ox-accent);
  --seek-rest: rgb(253 242 248 / 0.18);
}

.player-seek-track {
  box-shadow: none;
  height: 3px;
}

.player-seek-input::-webkit-slider-thumb {
  width: 12px;
  height: 12px;
  margin-top: -4.5px;
  border-color: #fdf2f8;
  background: var(--ox-accent);
  box-shadow: none;
}

.solo-episode {
  border-radius: 0.75rem;
  background: #1a1426;
  border-color: #3d3154;
}

.solo-episode.is-active {
  border-color: var(--ox-accent);
  background: rgb(249 168 212 / 0.12);
  box-shadow: inset 3px 0 0 var(--ox-accent);
}

.solo-watch-chip.is-active,
.solo-release-tag {
  background: rgb(249 168 212 / 0.2);
  border-color: rgb(249 168 212 / 0.4);
  color: var(--ox-accent-soft);
}

/* ── Profile gate (Who’s watching?) — Animex layout, not Default cyber ── */
.oxide-profiles.is-gate .oxide-profiles-ambient-base {
  background:
    radial-gradient(ellipse 65% 45% at 18% 0%, rgb(249 168 212 / 0.22), transparent 55%),
    radial-gradient(ellipse 50% 40% at 88% 100%, rgb(240 171 252 / 0.14), transparent 50%),
    linear-gradient(165deg, #14101c 0%, #1c1628 48%, #100c18 100%);
}

.oxide-profiles.is-gate .oxide-profiles-brand {
  display: flex;
  justify-content: center;
  margin-bottom: 1.15rem;
}

.oxide-profiles.is-gate .oxide-profiles-title {
  margin: 0 0 clamp(2rem, 5vh, 3.25rem);
  font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
  font-size: clamp(1.85rem, 4.2vw, 2.75rem);
  font-weight: 700;
  letter-spacing: 0.01em;
  text-transform: none;
  color: #fdf2f8;
  text-shadow: 0 2px 18px rgb(0 0 0 / 0.55);
}

.oxide-profiles.is-gate .oxide-profiles-avatar {
  border-color: rgb(253 242 248 / 0.72);
  background: #241c34;
}

.oxide-profiles.is-gate .oxide-profiles-avatar.is-add {
  border-color: rgb(253 242 248 / 0.45);
  color: rgb(253 242 248 / 0.78);
}

.oxide-profiles.is-gate .oxide-profiles-card.is-hovered .oxide-profiles-avatar,
.oxide-profiles.is-gate .oxide-profiles-grid > li.is-active .oxide-profiles-avatar {
  border-color: #f9a8d4;
  box-shadow:
    0 0 0 3px #f9a8d4,
    0 0 24px rgb(249 168 212 / 0.4);
}

.oxide-profiles.is-gate .oxide-profiles-edit {
  border-color: rgb(253 242 248 / 0.78);
  background: rgb(20 16 28 / 0.55);
  border-radius: 0.35rem;
  color: #fff;
  font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
  font-size: 0.72rem;
  letter-spacing: 0.12em;
}

.oxide-profiles.is-gate .oxide-profiles-edit:hover {
  border-color: #fdf2f8;
  background: rgb(20 16 28 / 0.75);
  color: #fff;
}

.oxide-profiles.is-gate .oxide-profiles-name {
  font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
  font-size: 1.05rem;
  font-weight: 600;
  letter-spacing: 0.01em;
  text-transform: none;
  color: #fdf2f8;
  text-shadow: 0 1px 10px rgb(0 0 0 / 0.55);
}

/* ── Settings / chrome ── */
.solo-settings-panel,
.cyber-window,
.cyber-window-dark,
.cyber-panel-dark {
  background: #1c1628;
  border-color: #3d3154;
  border-radius: var(--ox-radius);
  box-shadow: none;
}

.cyber-btn {
  border-radius: var(--ox-btn-radius);
}
`;

/** Bundled marketplace themes (Default first). */
export const BUNDLED_THEMES: ThemeManifest[] = [
  DEFAULT_THEME,
  {
    id: "cyan",
    name: "Cyan",
    version: "1.0.0",
    description: "Cool teal accent on deep navy surfaces.",
    author: "oxidesync",
    license: "MIT",
    repository: THEME_CATALOG_URL,
    preview: {
      bg: "#02040a",
      surface: "#070b14",
      accent: "#0891b2",
      text: "#f0f9ff",
    },
    css: CYAN_CSS,
    builtin: true,
    screenshots: [],
  },
  {
    id: "ember",
    name: "Ember",
    version: "1.0.0",
    description: "Warm orange glow for late-night watching.",
    author: "oxidesync",
    license: "MIT",
    repository: THEME_CATALOG_URL,
    preview: {
      bg: "#0a0604",
      surface: "#140c08",
      accent: "#c2410c",
      text: "#fff7ed",
    },
    css: EMBER_CSS,
    builtin: true,
    screenshots: [],
  },
  {
    id: "forest",
    name: "Forest",
    version: "1.0.0",
    description: "Soft emerald accent on moss-dark panels.",
    author: "oxidesync",
    license: "MIT",
    repository: THEME_CATALOG_URL,
    preview: {
      bg: "#030806",
      surface: "#071210",
      accent: "#059669",
      text: "#ecfdf5",
    },
    css: FOREST_CSS,
    builtin: true,
    screenshots: [],
  },
  {
    id: "violet",
    name: "Violet",
    version: "1.0.0",
    description: "Purple neon accents on ink-black chrome.",
    author: "oxidesync",
    license: "MIT",
    repository: THEME_CATALOG_URL,
    preview: {
      bg: "#06040c",
      surface: "#0c0816",
      accent: "#7c3aed",
      text: "#f5f3ff",
    },
    css: VIOLET_CSS,
    builtin: true,
    screenshots: [],
  },
  {
    id: "pastel-anime",
    name: "Pastel Anime",
    version: "1.0.0",
    description:
      "Soft sakura and lilac night chrome with a top search bar, hamburger sidebar drawer, and cozy anime-catalog vibes. Keeps the Oxidesync logo.",
    author: "oxidesync",
    license: "MIT",
    repository: `${THEME_CATALOG_URL}/pastel-anime`,
    preview: {
      bg: "#14101c",
      surface: "#1c1628",
      accent: "#f9a8d4",
      text: "#fdf2f8",
    },
    css: PASTEL_ANIME_CSS,
    builtin: true,
    screenshots: [],
  },
];

const THEME_BY_ID = new Map(BUNDLED_THEMES.map((t) => [t.id, t]));

export function getThemeById(id: string): ThemeManifest | undefined {
  return THEME_BY_ID.get(id);
}

function migrateSharedActiveThemeIdOnce(): string | null {
  try {
    const shared = localStorage.getItem(ACTIVE_THEME_STORAGE_KEY);
    if (!shared) return null;
    for (const key of Object.values(ACTIVE_THEME_STORAGE_KEYS)) {
      if (localStorage.getItem(key) == null) {
        localStorage.setItem(key, shared);
      }
    }
    return shared;
  } catch {
    return null;
  }
}

export function readActiveThemeId(
  surface: ThemeSurface = resolveThemeSurface()
): string {
  if (typeof window === "undefined") return DEFAULT_THEME_ID;
  try {
    const key = ACTIVE_THEME_STORAGE_KEYS[surface];
    const stored = localStorage.getItem(key);
    if (stored) return stored;
    const migrated = migrateSharedActiveThemeIdOnce();
    if (migrated) return localStorage.getItem(key) ?? migrated;
  } catch {
    // ignore
  }
  const css = readStoredUserCss(surface).trim();
  if (!css) return DEFAULT_THEME_ID;
  const match = BUNDLED_THEMES.find(
    (t) => t.id !== DEFAULT_THEME_ID && t.css.trim() === css
  );
  return match?.id ?? CUSTOM_THEME_ID;
}

export function storeActiveThemeId(
  id: string,
  surface: ThemeSurface = resolveThemeSurface()
) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(ACTIVE_THEME_STORAGE_KEYS[surface], id);
    if (surface === resolveThemeSurface()) {
      localStorage.setItem(ACTIVE_THEME_STORAGE_KEY, id);
    }
  } catch {
    // ignore quota / private mode
  }
}

/** Apply a marketplace theme (Default clears overrides) for one surface. */
export function applyMarketplaceTheme(
  theme: ThemeManifest,
  surface: ThemeSurface = resolveThemeSurface()
) {
  saveAndApplyUserCss(theme.css, surface);
  storeActiveThemeId(theme.id, surface);
}

/** Mark editor / uploaded CSS as a custom active theme for one surface. */
export function markCustomThemeActive(
  css: string,
  surface: ThemeSurface = resolveThemeSurface()
) {
  saveAndApplyUserCss(css, surface);
  storeActiveThemeId(
    css.trim() ? CUSTOM_THEME_ID : DEFAULT_THEME_ID,
    surface
  );
}

export function syncActiveThemeFromCss(
  css: string,
  surface: ThemeSurface = resolveThemeSurface()
) {
  const trimmed = css.trim();
  if (!trimmed) {
    storeActiveThemeId(DEFAULT_THEME_ID, surface);
    if (surface === resolveThemeSurface()) applyUserCss("");
    return DEFAULT_THEME_ID;
  }
  const match = BUNDLED_THEMES.find(
    (t) => t.id !== DEFAULT_THEME_ID && t.css.trim() === trimmed
  );
  const id = match?.id ?? CUSTOM_THEME_ID;
  storeActiveThemeId(id, surface);
  return id;
}

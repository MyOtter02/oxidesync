/** App-wide user CSS. Same styling surface as shipping CSS — open source UI. */

export type ThemeSurface = "desktop" | "tv";

/** Legacy shared key (pre desktop/TV split). Migrated into per-surface keys. */
export const USER_STYLE_STORAGE_KEY = "oxidesync_user_css_v1";
export const USER_STYLE_STORAGE_KEYS = {
  desktop: "oxidesync_user_css_desktop_v1",
  tv: "oxidesync_user_css_tv_v1",
} as const;
/** Legacy key from the color-picker theme UI. Migrated once into CSS. */
const LEGACY_THEME_STORAGE_KEY = "oxidesync_theme_v1";
export const USER_STYLE_ELEMENT_ID = "oxide-user-styles";

/** Which theme pack the current session should load (TV vs desktop). */
export function resolveThemeSurface(): ThemeSurface {
  if (typeof window === "undefined") return "desktop";
  if (process.env.NEXT_PUBLIC_DESKTOP === "1") return "desktop";
  if (window.__OXIDE_TV__) return "tv";
  if (document.documentElement.classList.contains("webos-tv")) return "tv";
  try {
    if (sessionStorage.getItem("oxide_tv") === "1") return "tv";
  } catch {
    /* ignore */
  }
  if (/(?:^|[?&])tv=1(?:&|$)/.test(window.location.search)) return "tv";
  return "desktop";
}

export function userCssStorageKey(surface: ThemeSurface = resolveThemeSurface()) {
  return USER_STYLE_STORAGE_KEYS[surface];
}

/** Source links so users edit the same styles the project ships. */
export const STYLE_SOURCE = {
  repo: "https://github.com/WonderWeasel01/oxidesync",
  globalsCss:
    "https://github.com/WonderWeasel01/oxidesync/blob/main/frontend/app/globals.css",
  components:
    "https://github.com/WonderWeasel01/oxidesync/tree/main/frontend/components",
  tailwind:
    "https://github.com/WonderWeasel01/oxidesync/blob/main/frontend/tailwind.config.ts",
  themes:
    "https://github.com/WonderWeasel01/oxidesync/tree/main/themes",
  contribute:
    "https://github.com/WonderWeasel01/oxidesync/blob/main/themes/guides/CONTRIBUTING.md",
} as const;

/**
 * Stable entry points into the UI. Prefer these over fragile nested paths.
 * Anything in globals.css / components is fair game — this is just a map.
 */
export const STYLE_UI_MAP: {
  title: string;
  selectors: string[];
  note?: string;
}[] = [
  {
    title: "Design tokens (colors)",
    selectors: [
      ":root / --ox-bg, --ox-surface, --ox-accent, --ox-text, --ox-border, …",
      "Tailwind: bg-surface, text-accent, border-accent, shadow-cyber-glow",
    ],
    note: "Color tokens restyle every place that already uses them.",
  },
  {
    title: "Layout & sizes",
    selectors: [
      "--ox-radius, --ox-btn-radius, --ox-poster-radius, --ox-card-gap",
      "--ox-hero-min-h, --ox-hero-min-h-md, --ox-card-w, --ox-card-w-md",
      "--ox-title-panel-max, --ox-title-poster-w, --ox-player-radius",
      "--ox-nav-layout: sidebar, --ox-sidebar-w (left navbar)",
    ],
    note: "Change heights, widths, gaps, radii, and bottom-dock vs left sidebar.",
  },
  {
    title: "Top navbar + sidebar drawer",
    selectors: [
      ".solo-topbar, .solo-top-menu, .solo-brand-text, .solo-top-search",
      "html[data-ox-nav=\"sidebar\"] .solo-dock (drawer via hamburger)",
      ".solo-dock-brand-desktop, .solo-dock-primary, .solo-sidebar-scrim",
    ],
    note: 'Set --ox-nav-layout: sidebar for top bar + hamburger drawer.',
  },
  {
    title: "Library (solo)",
    selectors: [
      ".solo-shell, .solo-page, .solo-hero, .solo-hero-fade, .solo-hero-dot",
      ".solo-card, .solo-poster, .solo-row-title, .solo-dock, .solo-topbar",
      ".solo-btn-primary, .solo-btn-secondary, .solo-chip, .solo-search",
    ],
  },
  {
    title: "Modals & title detail",
    selectors: [
      ".solo-title-overlay, .solo-title-panel, .solo-title-hero, .solo-title-fade",
      ".solo-title-poster, .solo-title-heading, .solo-title-kicker, .solo-title-actions",
      ".solo-settings-panel, --ox-modal-overlay, --ox-title-panel-bg",
    ],
    note: "Title modal, full title page, settings chrome.",
  },
  {
    title: "Player & episodes",
    selectors: [
      ".solo-watch-stage, .solo-player, .solo-watch-controls, .player-seek",
      ".solo-episode, .solo-episode.is-active, .solo-watch-chip",
      "--ox-player-radius, --ox-player-controls-radius, --ox-episode-active",
    ],
  },
  {
    title: "Watch party",
    selectors: [
      ".cyber-page-bg, .cyber-window, .cyber-window-dark, .cyber-btn",
      ".cyber-panel-dark, .cyber-input, .solo-party-launcher",
    ],
  },
  {
    title: "data-oxide hooks (hide / restyle)",
    selectors: [
      '[data-oxide="play"]',
      '[data-oxide="share-party"]',
      '[data-oxide="play-tv"]',
      '[data-oxide="trailer"]',
      '[data-oxide="bookmark"]',
      '[data-oxide="settings"]',
      '[data-oxide="party"]',
      '[data-oxide="proxy"]',
      '[data-oxide="info"]',
      '[data-oxide="search"]',
      '[data-oxide="more-info"]',
      '[data-oxide="back-to-room"]',
    ],
    note: "Stable attributes on key controls. Any .solo-* / .cyber-* class is fair game — treat the UI like your own app.",
  },
];

export const USER_STYLE_STARTER = `/*
 * Oxidesync — full UI stylesheet (local override)
 *
 * Treat the app like yours: colors, sizes, modals, player, rails, dock.
 * Same surface as frontend/app/globals.css + any .solo-* / .cyber-* /
 * [data-oxide] selector. !important wins when you need it.
 *
 * Source: https://github.com/WonderWeasel01/oxidesync
 */

:root {
  /* Colors */
  --ox-bg: #000000;
  --ox-surface: #0a0a0a;
  --ox-surface-raised: #121212;
  --ox-surface-overlay: #1a1a1a;
  --ox-panel: #0e0e0e;
  --ox-accent: #ff5f7e;
  --ox-accent-hover: #ff7a93;
  --ox-accent-glow: #ff8fa6;
  --ox-accent-soft: #ffb3c1;
  --ox-accent-bright: #ff4d6d;
  --ox-text: #ffffff;
  --ox-text-muted: #999999;
  --ox-border: #2a2a2a;

  /* Sizes / chrome */
  --ox-radius: 0.375rem;
  --ox-btn-radius: 0.5rem;
  --ox-hero-min-h: clamp(360px, 62vw, 520px);
  --ox-hero-min-h-md: clamp(560px, 78vh, 820px);
  --ox-card-w: clamp(8.5rem, 16vw, 11rem);
  --ox-card-w-md: clamp(9rem, 12vw, 11.5rem);
  --ox-card-gap: 0.65rem;
  --ox-poster-radius: 0.4rem;
  --ox-title-panel-max: 64rem;
  --ox-title-panel-radius: 0.5rem;
  --ox-title-poster-w: 11rem;
  --ox-player-radius: 0.4rem;
  --ox-modal-overlay: rgb(0 0 0 / 0.82);
  --ox-nav-layout: sidebar;
  --ox-sidebar-w: 15.5rem;
  --cyber-blue: var(--ox-accent);
}

/* Examples — uncomment / edit freely
.solo-title-panel { background: #000; border: 0; }
.solo-player { border-radius: 0; }
.solo-btn-primary { background: #fff; color: #000; }
.solo-episode.is-active { border-color: var(--ox-accent); }
[data-oxide="share-party"] { display: none !important; }
*/
`;

export type StyleSnippet = {
  id: string;
  label: string;
  css: string;
};

/** One-click inserts for the styles editor. */
export const STYLE_SNIPPETS: StyleSnippet[] = [
  {
    id: "tokens",
    label: "Colors + sizes",
    css: `:root {
  --ox-bg: #000000;
  --ox-bg-rgb: 0 0 0;
  --ox-surface: #0a0a0a;
  --ox-surface-rgb: 10 10 10;
  --ox-surface-raised: #121212;
  --ox-surface-raised-rgb: 18 18 18;
  --ox-surface-overlay: #1a1a1a;
  --ox-surface-overlay-rgb: 26 26 26;
  --ox-panel: #0e0e0e;
  --ox-panel-rgb: 14 14 14;
  --ox-accent: #ff5f7e;
  --ox-accent-rgb: 255 95 126;
  --ox-accent-hover: #ff7a93;
  --ox-accent-hover-rgb: 255 122 147;
  --ox-accent-glow: #ff8fa6;
  --ox-accent-glow-rgb: 255 143 166;
  --ox-accent-soft: #ffb3c1;
  --ox-accent-soft-rgb: 255 179 193;
  --ox-accent-bright: #ff4d6d;
  --ox-accent-bright-rgb: 255 77 109;
  --ox-text: #ffffff;
  --ox-text-rgb: 255 255 255;
  --ox-text-muted: #999999;
  --ox-text-muted-rgb: 153 153 153;
  --ox-border: #2a2a2a;
  --ox-border-rgb: 42 42 42;
  --ox-radius: 0.375rem;
  --ox-btn-radius: 0.5rem;
  --ox-hero-min-h: clamp(360px, 62vw, 520px);
  --ox-hero-min-h-md: clamp(560px, 78vh, 820px);
  --ox-card-w: clamp(8.5rem, 16vw, 11rem);
  --ox-card-w-md: clamp(9rem, 12vw, 11.5rem);
  --ox-card-gap: 0.65rem;
  --ox-poster-radius: 0.4rem;
  --ox-title-panel-max: 64rem;
  --ox-title-poster-w: 11rem;
  --ox-player-radius: 0.4rem;
  --ox-modal-overlay: rgb(0 0 0 / 0.82);
  --cyber-blue: var(--ox-accent);
}`,
  },
  {
    id: "buttons",
    label: "Buttons",
    css: `.solo-btn-primary {
  background: #fff;
  color: #000;
  border-color: transparent;
  box-shadow: none;
}
.solo-btn-primary:hover:not(:disabled) {
  background: #f2f2f2;
  box-shadow: none;
}
.solo-btn-secondary {
  background: #1a1a1a;
  border-color: #2a2a2a;
}
.cyber-btn {
  border-radius: var(--ox-btn-radius);
}`,
  },
  {
    id: "library",
    label: "Hero + rails",
    css: `.solo-hero-bg.is-active { opacity: 0.88; }
.solo-hero-dot {
  width: 1.15rem;
  height: 0.16rem;
  border-radius: 999px;
}
.solo-hero-dot.is-active { width: 1.9rem; background: #fff; }
.solo-row-title::before {
  content: "";
  display: inline-block;
  width: 0.18rem;
  height: 1em;
  margin-right: 0.55rem;
  background: var(--ox-accent);
  border-radius: 999px;
}
.solo-poster { border-radius: var(--ox-poster-radius); box-shadow: none; }`,
  },
  {
    id: "modals",
    label: "Modals / title",
    css: `.solo-title-overlay { background: var(--ox-modal-overlay); }
.solo-title-panel {
  background: #000;
  border: 0;
  border-radius: var(--ox-title-panel-radius, 0.5rem);
  box-shadow: none;
  max-width: var(--ox-title-panel-max);
}
.solo-title-poster { width: var(--ox-title-poster-w); }
.solo-title-kicker .solo-hero-tag {
  padding: 0.22rem 0.55rem;
  margin: 0 0.4rem 0.35rem 0;
  border-radius: 0.3rem;
  background: var(--ox-accent);
  color: #fff;
  font-size: 0.72rem;
  font-weight: 700;
}
.solo-title-kicker .solo-hero-tag-sep { display: none; }
.solo-settings-panel {
  background: #0a0a0a;
  border-color: #1f1f1f;
  border-radius: var(--ox-radius);
}`,
  },
  {
    id: "player",
    label: "Player + episodes",
    css: `.solo-player {
  border: 0;
  border-radius: var(--ox-player-radius);
  background: #000;
}
.solo-watch-controls {
  background: #0a0a0a;
  border-radius: var(--ox-player-controls-radius, 0.4rem);
}
.player-seek { --seek-fill: var(--ox-accent); }
.solo-episode {
  border-radius: var(--ox-radius);
  background: #0e0e0e;
}
.solo-episode.is-active {
  border-color: var(--ox-accent);
  background: rgb(var(--ox-accent-rgb) / 0.12);
  box-shadow: inset 3px 0 0 var(--ox-accent);
}`,
  },
  {
    id: "sidebar",
    label: "Left sidebar nav",
    css: `:root {
  --ox-nav-layout: sidebar;
  --ox-sidebar-w: 15.5rem;
}
html[data-ox-nav="sidebar"] .solo-dock-surface {
  background: #000;
  border-right: 1px solid #1f1f1f;
}
html[data-ox-nav="sidebar"] .solo-dock-item.is-active {
  background: #1a1a1a;
}`,
  },
  {
    id: "party",
    label: "Watch party",
    css: `.cyber-page-bg {
  background-color: var(--ox-bg);
}
.cyber-window-dark,
.solo-party-launcher .cyber-window-dark {
  border-radius: var(--ox-radius);
  background: #0a0a0a;
}
.cyber-panel-dark {
  background: var(--ox-panel);
}`,
  },
  {
    id: "hide-play",
    label: "Hide Play",
    css: `[data-oxide="play"] { display: none !important; }`,
  },
  {
    id: "hide-share",
    label: "Hide Share party",
    css: `[data-oxide="share-party"] { display: none !important; }`,
  },
  {
    id: "hide-tv",
    label: "Hide Play on TV",
    css: `[data-oxide="play-tv"] { display: none !important; }`,
  },
  {
    id: "hide-chrome",
    label: "Hide top chrome",
    css: `[data-oxide="party"],
[data-oxide="proxy"],
[data-oxide="settings"] {
  display: none !important;
}`,
  },
];

function legacyThemeToCss(raw: string): string | null {
  try {
    const parsed = JSON.parse(raw) as {
      colors?: Record<string, string>;
      radius?: number;
      pill?: number;
    };
    const c = parsed.colors;
    if (!c) return null;
    const lines: string[] = [
      "/* Migrated from previous Theme color picker */",
      ":root {",
    ];
    const map: Record<string, string> = {
      bg: "--ox-bg",
      surface: "--ox-surface",
      surfaceRaised: "--ox-surface-raised",
      surfaceOverlay: "--ox-surface-overlay",
      panel: "--ox-panel",
      accent: "--ox-accent",
      accentHover: "--ox-accent-hover",
      accentGlow: "--ox-accent-glow",
      accentSoft: "--ox-accent-soft",
      accentBright: "--ox-accent-bright",
      text: "--ox-text",
      textMuted: "--ox-text-muted",
      border: "--ox-border",
    };
    for (const [key, cssVar] of Object.entries(map)) {
      if (c[key]) lines.push(`  ${cssVar}: ${c[key]};`);
    }
    if (typeof parsed.radius === "number") {
      lines.push(`  --ox-radius: ${parsed.radius}rem;`);
    }
    if (typeof parsed.pill === "number") {
      const pill = parsed.pill;
      const radius = typeof parsed.radius === "number" ? parsed.radius : 1;
      lines.push(
        pill >= 0.95
          ? `  --ox-btn-radius: 999px;`
          : `  --ox-btn-radius: ${Math.max(0.15, radius * pill)}rem;`
      );
    }
    if (c.accent) lines.push(`  --cyber-blue: ${c.accent};`);
    lines.push("}", "");
    return lines.join("\n");
  } catch {
    return null;
  }
}

function migrateSharedUserCssOnce(): string | null {
  try {
    const shared = localStorage.getItem(USER_STYLE_STORAGE_KEY);
    if (shared != null) {
      for (const key of Object.values(USER_STYLE_STORAGE_KEYS)) {
        if (localStorage.getItem(key) == null) {
          localStorage.setItem(key, shared);
        }
      }
      return shared;
    }

    const legacy = localStorage.getItem(LEGACY_THEME_STORAGE_KEY);
    if (!legacy) return null;
    const migrated = legacyThemeToCss(legacy);
    if (!migrated) return null;
    localStorage.setItem(USER_STYLE_STORAGE_KEY, migrated);
    for (const key of Object.values(USER_STYLE_STORAGE_KEYS)) {
      if (localStorage.getItem(key) == null) {
        localStorage.setItem(key, migrated);
      }
    }
    localStorage.removeItem(LEGACY_THEME_STORAGE_KEY);
    return migrated;
  } catch {
    return null;
  }
}

export function readStoredUserCss(
  surface: ThemeSurface = resolveThemeSurface()
): string {
  if (typeof window === "undefined") return "";
  try {
    const key = userCssStorageKey(surface);
    const existing = localStorage.getItem(key);
    if (existing != null) return existing;

    const migrated = migrateSharedUserCssOnce();
    if (migrated != null) {
      return localStorage.getItem(key) ?? migrated;
    }
    return "";
  } catch {
    return "";
  }
}

export function storeUserCss(
  css: string,
  surface: ThemeSurface = resolveThemeSurface()
) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(userCssStorageKey(surface), css);
    // Keep legacy shared key aligned with the active session surface.
    if (surface === resolveThemeSurface()) {
      localStorage.setItem(USER_STYLE_STORAGE_KEY, css);
    }
  } catch {
    // ignore quota / private mode
  }
}

/** Themes set `--ox-nav-layout: sidebar` to move the dock into a left navbar. */
export function syncNavLayoutFromCss(css: string) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  const wantsSidebar = /--ox-nav-layout\s*:\s*sidebar\b/i.test(css);
  if (wantsSidebar) root.setAttribute("data-ox-nav", "sidebar");
  else root.removeAttribute("data-ox-nav");
}

export function applyUserCss(css: string) {
  if (typeof document === "undefined") return;
  let el = document.getElementById(
    USER_STYLE_ELEMENT_ID
  ) as HTMLStyleElement | null;
  if (!el) {
    el = document.createElement("style");
    el.id = USER_STYLE_ELEMENT_ID;
    document.documentElement.appendChild(el);
  }
  el.textContent = css;
  syncNavLayoutFromCss(css);
  window.dispatchEvent(
    new CustomEvent("oxide-user-css-changed", { detail: { css } })
  );
}

/** Default Oxidesync cobalt — TV launcher fallback when Mac is offline. */
export const DEFAULT_THEME_ACCENT = "#2b50c0";

/** Pull `--ox-accent` (and hover) from user CSS. */
export function extractThemeAccent(css: string): {
  accent: string;
  accentHover: string | null;
} {
  const accentMatch = css.match(/--ox-accent\s*:\s*([^;]+)/i);
  const hoverMatch = css.match(/--ox-accent-hover\s*:\s*([^;]+)/i);
  const accent = (accentMatch?.[1] || "").trim();
  const accentHover = (hoverMatch?.[1] || "").trim();
  const ok = (v: string) => /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(v);
  return {
    accent: ok(accent) ? accent : DEFAULT_THEME_ACCENT,
    accentHover: ok(accentHover) ? accentHover : null,
  };
}

/** Publish desktop theme accent to Mac TV proxy for the OxideSolo launcher. */
export async function pushThemeToProxy(opts?: {
  css?: string;
  themeId?: string | null;
}): Promise<boolean> {
  if (typeof window === "undefined") return false;
  try {
    const { resolveTvProxyOrigin } = await import("@/lib/tvProxyOrigin");
    const origin = await resolveTvProxyOrigin();
    if (!origin) return false;
    const css =
      opts?.css ??
      readStoredUserCss("desktop") ??
      readStoredUserCss() ??
      "";
    const { accent, accentHover } = extractThemeAccent(css);
    const res = await fetch(`${origin}/tv/theme`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        accent,
        accentHover,
        themeId: opts?.themeId ?? null,
      }),
      cache: "no-store",
      keepalive: true,
    });
    return res.ok;
  } catch {
    return false;
  }
}

/** Persist for a surface; inject into the DOM only when that surface is active. */
export function saveAndApplyUserCss(
  css: string,
  surface: ThemeSurface = resolveThemeSurface()
) {
  storeUserCss(css, surface);
  if (surface === resolveThemeSurface()) {
    applyUserCss(css);
  }
  // Desktop theme drives the TV launcher button color.
  if (surface === "desktop" || resolveThemeSurface() === "desktop") {
    void pushThemeToProxy({ css });
  }
}

export function resetUserCss(surface: ThemeSurface = resolveThemeSurface()) {
  saveAndApplyUserCss("", surface);
}

/** Inline boot: inject the desktop or TV theme before first paint. */
export const THEME_BOOT_SCRIPT = `(function(){try{var desk=${JSON.stringify(USER_STYLE_STORAGE_KEYS.desktop)};var tv=${JSON.stringify(USER_STYLE_STORAGE_KEYS.tv)};var shared=${JSON.stringify(USER_STYLE_STORAGE_KEY)};var legacy=${JSON.stringify(LEGACY_THEME_STORAGE_KEY)};var id=${JSON.stringify(USER_STYLE_ELEMENT_ID)};var isTv=!!(window.__OXIDE_TV__||(document.documentElement&&document.documentElement.classList.contains("webos-tv")));try{if(!isTv&&sessionStorage.getItem("oxide_tv")==="1")isTv=true;}catch(e){}if(!isTv&&/(?:^|[?&])tv=1(?:&|$)/.test(location.search))isTv=true;var k=isTv?tv:desk;var css=localStorage.getItem(k);if(css==null){css=localStorage.getItem(shared);if(css==null){var old=localStorage.getItem(legacy);if(old){try{var t=JSON.parse(old);var c=t&&t.colors;if(c){var parts=["/* Migrated from previous Theme color picker */",":root {"];var map={bg:"--ox-bg",surface:"--ox-surface",surfaceRaised:"--ox-surface-raised",surfaceOverlay:"--ox-surface-overlay",panel:"--ox-panel",accent:"--ox-accent",accentHover:"--ox-accent-hover",accentGlow:"--ox-accent-glow",accentSoft:"--ox-accent-soft",accentBright:"--ox-accent-bright",text:"--ox-text",textMuted:"--ox-text-muted",border:"--ox-border"};for(var m in map){if(c[m])parts.push("  "+map[m]+": "+c[m]+";");}if(typeof t.radius==="number")parts.push("  --ox-radius: "+t.radius+"rem;");if(typeof t.pill==="number"){var pill=t.pill;var radius=typeof t.radius==="number"?t.radius:1;parts.push(pill>=0.95?"  --ox-btn-radius: 999px;":"  --ox-btn-radius: "+Math.max(0.15,radius*pill)+"rem;");}if(c.accent)parts.push("  --cyber-blue: "+c.accent+";");parts.push("}");css=parts.join("\\n");localStorage.setItem(shared,css);localStorage.removeItem(legacy);}}catch(e){}}}if(css!=null){try{if(localStorage.getItem(desk)==null)localStorage.setItem(desk,css);if(localStorage.getItem(tv)==null)localStorage.setItem(tv,css);}catch(e){}}}if(!css){document.documentElement.removeAttribute("data-ox-nav");return;}var s=document.getElementById(id);if(!s){s=document.createElement("style");s.id=id;document.documentElement.appendChild(s);}s.textContent=css;if(/--ox-nav-layout\\s*:\\s*sidebar\\b/i.test(css))document.documentElement.setAttribute("data-ox-nav","sidebar");else document.documentElement.removeAttribute("data-ox-nav");}catch(e){}})();`;

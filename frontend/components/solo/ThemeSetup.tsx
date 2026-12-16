"use client";

import { useEffect, useRef, useState } from "react";

import { downloadStylePack, readStylePackFile } from "@/lib/stylePack";
import {
  STYLE_SNIPPETS,
  STYLE_SOURCE,
  STYLE_UI_MAP,
  USER_STYLE_STARTER,
  readStoredUserCss,
  resetUserCss,
  resolveThemeSurface,
  type ThemeSurface,
} from "@/lib/theme";
import {
  BUNDLED_THEMES,
  CUSTOM_THEME_ID,
  DEFAULT_THEME_ID,
  MIN_THEME_SCREENSHOTS,
  THEME_CATALOG_URL,
  THEME_CONTRIBUTE_URL,
  THEME_REGISTRY_URL,
  applyMarketplaceTheme,
  markCustomThemeActive,
  readActiveThemeId,
  storeActiveThemeId,
  themeScreenshotCount,
  type ThemeManifest,
} from "@/lib/themeMarketplace";

function ThemePreviewSwatch({ theme }: { theme: ThemeManifest }) {
  const { bg, surface, accent, text } = theme.preview;
  return (
    <div
      className="solo-theme-card-preview"
      style={{
        background: `linear-gradient(145deg, ${surface} 0%, ${bg} 70%)`,
      }}
      aria-hidden
    >
      <span
        className="solo-theme-card-swatch"
        style={{ background: accent }}
      />
      <span
        className="solo-theme-card-swatch is-text"
        style={{ background: text }}
      />
      <span
        className="solo-theme-card-swatch is-surface"
        style={{ background: surface, borderColor: accent }}
      />
    </div>
  );
}

export function ThemeSetup() {
  const sessionSurface = resolveThemeSurface();
  const [surface, setSurface] = useState<ThemeSurface>("desktop");
  const [css, setCss] = useState("");
  const [dirty, setDirty] = useState(false);
  const [savedFlash, setSavedFlash] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [activeThemeId, setActiveThemeId] = useState(DEFAULT_THEME_ID);
  const [packError, setPackError] = useState<string | null>(null);
  const [packBusy, setPackBusy] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const loadSurface = (next: ThemeSurface) => {
    const stored = readStoredUserCss(next);
    setCss(stored);
    setActiveThemeId(readActiveThemeId(next));
    setDirty(false);
    setSavedFlash(false);
    setPackError(null);
  };

  useEffect(() => {
    loadSurface(surface);
    // Intentionally only on mount / surface change via setSurface handlers.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const switchSurface = (next: ThemeSurface) => {
    if (next === surface) return;
    setSurface(next);
    loadSurface(next);
  };

  const commitCustom = (next: string) => {
    setCss(next);
    markCustomThemeActive(next, surface);
    setActiveThemeId(next.trim() ? CUSTOM_THEME_ID : DEFAULT_THEME_ID);
    setDirty(false);
    setSavedFlash(true);
    window.setTimeout(() => setSavedFlash(false), 1600);
  };

  const selectTheme = (theme: ThemeManifest) => {
    applyMarketplaceTheme(theme, surface);
    setCss(theme.css);
    setActiveThemeId(theme.id);
    setDirty(false);
    setSavedFlash(false);
    setPackError(null);
  };

  const insertSnippet = (snippetCss: string) => {
    const el = textareaRef.current;
    const block = `\n${snippetCss.trim()}\n`;
    if (!el) {
      const next = css ? `${css.trimEnd()}\n${block}` : block.trimStart();
      setCss(next);
      setDirty(true);
      return;
    }
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const next = css.slice(0, start) + block + css.slice(end);
    setCss(next);
    setDirty(true);
    window.requestAnimationFrame(() => {
      el.focus();
      const pos = start + block.length;
      el.setSelectionRange(pos, pos);
    });
  };

  const loadStarter = () => {
    setCss(USER_STYLE_STARTER);
    setDirty(true);
  };

  const handleDownloadZip = () => {
    setPackError(null);
    downloadStylePack(css);
  };

  const handleUploadZip = async (file: File | null) => {
    if (!file) return;
    setPackBusy(true);
    setPackError(null);
    try {
      const next = await readStylePackFile(file);
      commitCustom(next);
      setEditorOpen(true);
    } catch (err) {
      setPackError(
        err instanceof Error ? err.message : "Could not read style pack"
      );
    } finally {
      setPackBusy(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const editingOtherSurface = surface !== sessionSurface;
  const applyLabel = savedFlash
    ? editingOtherSurface
      ? surface === "tv"
        ? "Saved for TV"
        : "Saved for desktop"
      : "Applied"
    : editingOtherSurface
      ? surface === "tv"
        ? "Save for TV"
        : "Save for desktop"
      : "Apply theme";

  return (
    <div className="solo-theme-setup">
      <p className="solo-settings-lead">
        Pick a theme for desktop and TV separately. Themes and custom CSS can
        restyle the whole app: colors, sizes, hero, modals, player, and chrome.
      </p>

      <div className="solo-theme-surface-tabs" role="tablist" aria-label="Theme surface">
        <div className="solo-segment">
          <button
            type="button"
            role="tab"
            aria-selected={surface === "desktop"}
            className={`solo-segment-item${
              surface === "desktop" ? " is-active" : ""
            }`}
            onClick={() => switchSurface("desktop")}
          >
            Desktop
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={surface === "tv"}
            className={`solo-segment-item${surface === "tv" ? " is-active" : ""}`}
            onClick={() => switchSurface("tv")}
          >
            TV
          </button>
        </div>
      </div>

      {editingOtherSurface ? (
        <p className="solo-theme-editor-hint">
          Editing the {surface === "tv" ? "TV" : "desktop"} theme. Changes are
          stored for that surface and apply when you open Oxidesync there.
        </p>
      ) : null}

      <div className="solo-sharing-help">
        <h3 className="solo-sharing-help-title">
          Marketplace · {surface === "tv" ? "TV" : "Desktop"}
        </h3>
        <p className="solo-theme-editor-hint" style={{ marginTop: "0.45rem" }}>
          Default is the shipping look. Marketplace packs and Custom CSS use the
          same selectors as <code>globals.css</code> (tokens, layout sizes,
          modals, player). Community themes need a GitHub PR with at least{" "}
          {MIN_THEME_SCREENSHOTS} screenshots.
        </p>
      </div>

      <div className="solo-theme-contribute">
        <div className="solo-theme-contribute-copy">
          <h3 className="solo-sharing-help-title">Submit a theme</h3>
          <p className="solo-theme-editor-hint" style={{ marginTop: "0.4rem" }}>
            Fork the repo, copy the example pack, attach{" "}
            <strong>at least {MIN_THEME_SCREENSHOTS} screenshots</strong>, open
            a PR. Maintainers accept reviewed themes into the registry.
          </p>
        </div>
        <div className="solo-theme-contribute-actions">
          <a
            href={THEME_CONTRIBUTE_URL}
            target="_blank"
            rel="noreferrer"
            className="solo-btn-primary"
          >
            Contribute guide
          </a>
          <a
            href={THEME_CATALOG_URL}
            target="_blank"
            rel="noreferrer"
            className="solo-btn-secondary"
          >
            Catalog
          </a>
          <a
            href={THEME_REGISTRY_URL}
            target="_blank"
            rel="noreferrer"
            className="solo-btn-secondary"
          >
            Registry
          </a>
        </div>
      </div>

      <ul className="solo-theme-market-list">
        {BUNDLED_THEMES.map((theme) => {
          const isActive = activeThemeId === theme.id && !dirty;
          const shots = theme.screenshots?.filter((s) => s.src?.trim()) ?? [];
          const shotCount = themeScreenshotCount(theme);
          return (
            <li key={theme.id} className="solo-theme-card">
              <ThemePreviewSwatch theme={theme} />
              <div className="solo-theme-card-main">
                <div className="solo-theme-card-head">
                  <h3 className="solo-theme-card-name">{theme.name}</h3>
                  <span className="solo-theme-card-version">
                    v{theme.version}
                  </span>
                  {isActive && (
                    <span className="solo-plugin-badge is-active">Active</span>
                  )}
                </div>
                {theme.author ? (
                  <p className="solo-theme-card-meta">by {theme.author}</p>
                ) : null}
                <p className="solo-theme-card-desc">{theme.description}</p>
                {shots.length > 0 ? (
                  <ul
                    className="solo-theme-shot-row"
                    aria-label={`${theme.name} screenshots`}
                  >
                    {shots.map((shot) => (
                      <li key={shot.src} className="solo-theme-shot">
                        <a
                          href={shot.src}
                          target="_blank"
                          rel="noreferrer"
                          title={shot.caption || theme.name}
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={shot.src} alt={shot.caption || ""} />
                        </a>
                      </li>
                    ))}
                  </ul>
                ) : !theme.builtin && theme.id !== DEFAULT_THEME_ID ? (
                  <p className="solo-theme-card-meta">
                    Needs {MIN_THEME_SCREENSHOTS}+ screenshots ({shotCount}{" "}
                    linked)
                  </p>
                ) : null}
                {theme.repository ? (
                  <a
                    href={theme.repository}
                    target="_blank"
                    rel="noreferrer"
                    className="solo-plugin-source"
                  >
                    View on GitHub
                  </a>
                ) : null}
              </div>
              <div className="solo-theme-card-actions">
                {isActive ? (
                  <button type="button" className="solo-btn-secondary" disabled>
                    In use
                  </button>
                ) : (
                  <button
                    type="button"
                    className="solo-btn-primary"
                    onClick={() => selectTheme(theme)}
                  >
                    Use theme
                  </button>
                )}
              </div>
            </li>
          );
        })}
        {activeThemeId === CUSTOM_THEME_ID && (
          <li className="solo-theme-card">
            <div
              className="solo-theme-card-preview is-custom"
              aria-hidden
            >
              <span className="solo-theme-card-custom-label">CSS</span>
            </div>
            <div className="solo-theme-card-main">
              <div className="solo-theme-card-head">
                <h3 className="solo-theme-card-name">Custom</h3>
                <span className="solo-plugin-badge is-active">Active</span>
              </div>
              <p className="solo-theme-card-desc">
                Your own CSS override (editor or uploaded pack).
              </p>
            </div>
            <div className="solo-theme-card-actions">
              <button type="button" className="solo-btn-secondary" disabled>
                In use
              </button>
            </div>
          </li>
        )}
      </ul>

      <div className="solo-theme-source-links">
        <a
          href={STYLE_SOURCE.themes}
          target="_blank"
          rel="noreferrer"
          className="solo-theme-source-link"
        >
          themes/
        </a>
        <a
          href={STYLE_SOURCE.contribute}
          target="_blank"
          rel="noreferrer"
          className="solo-theme-source-link"
        >
          Contribute
        </a>
        <a
          href={STYLE_SOURCE.globalsCss}
          target="_blank"
          rel="noreferrer"
          className="solo-theme-source-link"
        >
          globals.css
        </a>
        <a
          href={STYLE_SOURCE.components}
          target="_blank"
          rel="noreferrer"
          className="solo-theme-source-link"
        >
          components/
        </a>
        <a
          href={STYLE_SOURCE.tailwind}
          target="_blank"
          rel="noreferrer"
          className="solo-theme-source-link"
        >
          tailwind.config.ts
        </a>
        <a
          href={STYLE_SOURCE.repo}
          target="_blank"
          rel="noreferrer"
          className="solo-theme-source-link"
        >
          GitHub repo
        </a>
      </div>

      <div className="solo-sharing-help">
        <button
          type="button"
          className="solo-theme-map-toggle"
          aria-expanded={editorOpen}
          onClick={() => setEditorOpen((v) => !v)}
        >
          <h3 className="solo-sharing-help-title">
            Custom CSS {dirty ? "· unsaved" : ""}
          </h3>
          <span aria-hidden>{editorOpen ? "▾" : "▸"}</span>
        </button>
        {editorOpen && (
          <div className="solo-theme-editor-block">
            <div className="solo-sharing-help" style={{ marginTop: "0.75rem" }}>
              <button
                type="button"
                className="solo-theme-map-toggle"
                aria-expanded={mapOpen}
                onClick={() => setMapOpen((v) => !v)}
              >
                <h3 className="solo-sharing-help-title">UI map</h3>
                <span aria-hidden>{mapOpen ? "▾" : "▸"}</span>
              </button>
              {mapOpen && (
                <ul className="solo-theme-map">
                  {STYLE_UI_MAP.map((section) => (
                    <li key={section.title} className="solo-theme-map-item">
                      <strong>{section.title}</strong>
                      {section.note && <p>{section.note}</p>}
                      <ul>
                        {section.selectors.map((sel) => (
                          <li key={sel}>
                            <code>{sel}</code>
                          </li>
                        ))}
                      </ul>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="solo-sharing-help" style={{ marginTop: "0.75rem" }}>
              <h3 className="solo-sharing-help-title">Insert snippet</h3>
              <div className="solo-theme-snippets">
                {STYLE_SNIPPETS.map((snippet) => (
                  <button
                    key={snippet.id}
                    type="button"
                    className="solo-theme-snippet"
                    onClick={() => insertSnippet(snippet.css)}
                  >
                    {snippet.label}
                  </button>
                ))}
                <button
                  type="button"
                  className="solo-theme-snippet"
                  onClick={loadStarter}
                >
                  Full starter
                </button>
              </div>
            </div>

            <label className="solo-theme-editor-label" style={{ marginTop: "0.75rem" }}>
              <span className="solo-settings-join-label">Stylesheet</span>
              <textarea
                ref={textareaRef}
                className="solo-theme-editor"
                value={css}
                spellCheck={false}
                placeholder={USER_STYLE_STARTER}
                onChange={(e) => {
                  setCss(e.target.value);
                  setDirty(true);
                }}
                onKeyDown={(e) => {
                  if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                    e.preventDefault();
                    commitCustom(css);
                  }
                  if ((e.metaKey || e.ctrlKey) && e.key === "s") {
                    e.preventDefault();
                    commitCustom(css);
                  }
                }}
              />
            </label>

            <p className="solo-theme-editor-hint">
              Full stylesheet for the {surface === "tv" ? "TV" : "desktop"}{" "}
              surface. Edit tokens, sizes, modals, player, or any{" "}
              <code>.solo-*</code> / <code>[data-oxide]</code> rule. Cmd/Ctrl+S
              or Apply to save.
            </p>

            <div className="solo-settings-lb-actions solo-theme-editor-actions">
              <button
                type="button"
                className="solo-btn-primary"
                onClick={() => commitCustom(css)}
              >
                {applyLabel}
              </button>
              <button
                type="button"
                className="solo-btn-secondary"
                onClick={() => {
                  resetUserCss(surface);
                  storeActiveThemeId(DEFAULT_THEME_ID, surface);
                  setCss("");
                  setActiveThemeId(DEFAULT_THEME_ID);
                  setDirty(false);
                  setSavedFlash(false);
                  setPackError(null);
                }}
              >
                Clear → Default
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="solo-sharing-help">
        <h3 className="solo-sharing-help-title">Share pack (local)</h3>
        <p className="solo-theme-editor-hint" style={{ marginTop: "0.45rem" }}>
          Personal zip (<code>styles.css</code> + <code>pack.json</code>) or
          plain <code>.css</code>. To list a theme in the marketplace, fork and
          open a PR with ≥{MIN_THEME_SCREENSHOTS} screenshots instead.
        </p>
        <div className="solo-theme-editor-actions" style={{ marginTop: "0.65rem" }}>
          <button
            type="button"
            className="solo-btn-secondary"
            onClick={handleDownloadZip}
          >
            Download zip
          </button>
          <button
            type="button"
            className="solo-btn-secondary"
            disabled={packBusy}
            onClick={() => fileInputRef.current?.click()}
          >
            {packBusy ? "Reading…" : "Upload zip"}
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".zip,.css,application/zip,text/css,text/plain"
            className="sr-only"
            aria-label="Upload style pack zip or CSS"
            onChange={(e) => void handleUploadZip(e.target.files?.[0] ?? null)}
          />
        </div>
        {packError && <p className="solo-error mt-2">{packError}</p>}
      </div>
    </div>
  );
}

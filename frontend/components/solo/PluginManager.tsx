"use client";

import { useCallback, useEffect, useState } from "react";

import { AnimePlaybackSettingsModal } from "@/components/solo/AnimePlaybackSettingsModal";
import { WarpSecureNetworkPrompt } from "@/components/solo/WarpSecureNetworkPrompt";
import {
  ALL_REGISTRY_MANIFESTS,
  BUNDLED_REGISTRY,
  fetchOfficialRegistry,
  getActiveStreamPluginId,
  installPlugin,
  isAnimeFocusedManifest,
  listInstalledPlugins,
  listManifestSurfaces,
  restartAppToActivatePlugin,
  isStreamProviderManifest,
  setActiveStreamPlugin,
  setPluginEnabled,
  subscribePluginHost,
  uninstallPlugin,
  type StreamPluginManifest,
} from "@/lib/plugins";
import { openExternal } from "@/lib/openExternal";
import { shouldShowWarpSecurePrompt } from "@/lib/warpSecurePrompt";

function PluginCardHeader({
  manifest,
}: {
  manifest: StreamPluginManifest;
}) {
  const [iconFailed, setIconFailed] = useState(false);
  const [headerFailed, setHeaderFailed] = useState(false);
  const letter = (manifest.name.trim()[0] || "?").toUpperCase();

  return (
    <div className="solo-plugin-card-banner">
      {manifest.headerBg && !headerFailed ? (
        <img
          src={manifest.headerBg}
          alt=""
          className="solo-plugin-header-bg"
          onError={() => setHeaderFailed(true)}
        />
      ) : (
        <span className="solo-plugin-header-bg is-fallback" aria-hidden />
      )}
      {manifest.icon && !iconFailed ? (
        <img
          src={manifest.icon}
          alt=""
          className="solo-plugin-icon"
          width={72}
          height={72}
          onError={() => setIconFailed(true)}
        />
      ) : (
        <span className="solo-plugin-icon is-fallback" aria-hidden>
          {letter}
        </span>
      )}
    </div>
  );
}

/** Quiet extensions list — image, name, description, source link. */
export function PluginManager() {
  // Local registry includes builtins + declarative community plugins.
  const [catalog, setCatalog] = useState<StreamPluginManifest[]>(
    () => ALL_REGISTRY_MANIFESTS
  );
  const [installed, setInstalled] = useState(listInstalledPlugins);
  const [activeId, setActiveId] = useState(getActiveStreamPluginId);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [warpPromptOpen, setWarpPromptOpen] = useState(false);
  const [warpPromptPlugin, setWarpPromptPlugin] = useState<string | null>(
    null
  );
  /** Anime playback settings for whichever anime-focused plugin is open. */
  const [animeSettingsPlugin, setAnimeSettingsPlugin] =
    useState<StreamPluginManifest | null>(null);
  /** Restart confirm deferred until the WARP first-run popup closes. */
  const [pendingRestart, setPendingRestart] = useState<{
    id: string;
    name: string;
  } | null>(null);

  const refreshLocal = useCallback(() => {
    setInstalled(listInstalledPlugins());
    setActiveId(getActiveStreamPluginId());
  }, []);

  const askRestart = useCallback((plugin: { id: string; name: string }) => {
    const ok = window.confirm(
      `${plugin.name} was enabled. Restart the app now so its surfaces can load?`
    );
    if (ok) {
      restartAppToActivatePlugin(plugin.id);
      return;
    }
    setError(
      `${plugin.name} is enabled. Restart the app to activate its surfaces.`
    );
  }, []);

  const maybeOfferWarp = useCallback(
    async (
      manifest: StreamPluginManifest,
      opts?: { afterCloseRestart?: { id: string; name: string } }
    ) => {
      if (!isStreamProviderManifest(manifest)) {
        if (opts?.afterCloseRestart) askRestart(opts.afterCloseRestart);
        return;
      }
      const show = await shouldShowWarpSecurePrompt();
      if (!show) {
        if (opts?.afterCloseRestart) askRestart(opts.afterCloseRestart);
        return;
      }
      setWarpPromptPlugin(manifest.name);
      setPendingRestart(opts?.afterCloseRestart ?? null);
      setWarpPromptOpen(true);
    },
    [askRestart]
  );

  useEffect(() => subscribePluginHost(refreshLocal), [refreshLocal]);

  useEffect(() => {
    let cancelled = false;
    const ctrl = new AbortController();
    setLoading(true);
    void fetchOfficialRegistry(ctrl.signal)
      .then((reg) => {
        if (!cancelled) {
          // Keep every local registry entry even if GitHub main is older.
          const byId = new Map<string, StreamPluginManifest>();
          for (const p of ALL_REGISTRY_MANIFESTS) byId.set(p.id, p);
          for (const p of reg.plugins || []) {
            if (!p?.id) continue;
            const prev = byId.get(p.id);
            byId.set(p.id, prev ? { ...prev, ...p } : p);
          }
          setCatalog([...byId.values()]);
        }
      })
      .catch(() => {
        if (!cancelled) setCatalog(BUNDLED_REGISTRY.plugins);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
      ctrl.abort();
    };
  }, []);

  const stateFor = (id: string) => installed.find((p) => p.id === id);

  const enable = async (manifest: StreamPluginManifest) => {
    setBusyId(manifest.id);
    setError(null);
    try {
      const { needsRestart } = await installPlugin(manifest);
      refreshLocal();
      if (needsRestart) {
        void maybeOfferWarp(manifest, {
          afterCloseRestart: { id: manifest.id, name: manifest.name },
        });
        return;
      }
      // Anime-focused providers stay additive; only general ones become default.
      if (
        isStreamProviderManifest(manifest) &&
        !isAnimeFocusedManifest(manifest)
      ) {
        await setActiveStreamPlugin(manifest.id);
      }
      refreshLocal();
      void maybeOfferWarp(manifest);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not enable");
    } finally {
      setBusyId(null);
    }
  };

  const disable = async (id: string) => {
    setBusyId(id);
    setError(null);
    try {
      await setPluginEnabled(id, false);
      refreshLocal();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not disable");
    } finally {
      setBusyId(null);
    }
  };

  const remove = (id: string) => {
    setBusyId(id);
    setError(null);
    try {
      uninstallPlugin(id);
      refreshLocal();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not remove");
    } finally {
      setBusyId(null);
    }
  };

  const makeActive = async (id: string) => {
    setBusyId(id);
    setError(null);
    try {
      await setActiveStreamPlugin(id);
      refreshLocal();
    } catch (e) {
      const message =
        e instanceof Error ? e.message : "Could not activate";
      setError(message);
      if (/restart|could not be loaded/i.test(message)) {
        const ok = window.confirm(
          `${message}. Restart the app now to finish activation?`
        );
        if (ok) restartAppToActivatePlugin(id);
      }
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="solo-settings-section solo-settings-plugins">
      <WarpSecureNetworkPrompt
        open={warpPromptOpen}
        pluginName={warpPromptPlugin}
        onClose={() => {
          setWarpPromptOpen(false);
          setWarpPromptPlugin(null);
          const restart = pendingRestart;
          setPendingRestart(null);
          if (restart) askRestart(restart);
        }}
      />
      <AnimePlaybackSettingsModal
        open={!!animeSettingsPlugin}
        pluginId={animeSettingsPlugin?.id || ""}
        pluginName={animeSettingsPlugin?.name}
        onClose={() => setAnimeSettingsPlugin(null)}
      />
      <p className="solo-settings-lead">
        Extensions unlock surfaces they declare (Play, TV proxy, watch room,
        intro skip). Enable several stream providers at once — anime-focused
        ones are preferred for anime, and Use picks the default for movies/TV.
        Companion plugins can stay on alongside the active stream provider.
      </p>

      {loading && <p className="solo-muted text-sm">Loading…</p>}
      {error && <p className="solo-error mt-2">{error}</p>}

      <ul className="solo-plugin-list">
        {catalog.map((manifest) => {
          const state = stateFor(manifest.id);
          const enabled = !!state?.enabled;
          const isStream = isStreamProviderManifest(manifest);
          const animeFocused = isAnimeFocusedManifest(manifest);
          const isActive = isStream && !animeFocused && activeId === manifest.id;
          const busy = busyId === manifest.id;
          const sourceUrl =
            manifest.repository || manifest.homepage || "#";
          const surfaces = listManifestSurfaces(manifest.capabilities);

          return (
            <li key={manifest.id} className="solo-plugin-card">
              <PluginCardHeader manifest={manifest} />

              <div className="solo-plugin-card-main">
                <div className="solo-plugin-card-head">
                  <h3 className="solo-plugin-name">{manifest.name}</h3>
                  <span className="solo-plugin-version">v{manifest.version}</span>
                  {isActive && (
                    <span className="solo-plugin-badge is-active">
                      Default
                    </span>
                  )}
                  {animeFocused && enabled && (
                    <span className="solo-plugin-badge is-active">Anime</span>
                  )}
                  {!isStream && enabled && (
                    <span className="solo-plugin-badge is-active">On</span>
                  )}
                </div>

                {manifest.author ? (
                  <p className="solo-plugin-meta">by {manifest.author}</p>
                ) : null}

                {manifest.description ? (
                  <p className="solo-plugin-desc">{manifest.description}</p>
                ) : null}

                {surfaces.length > 0 ? (
                  <ul className="solo-plugin-caps" aria-label="Supported surfaces">
                    {surfaces.map((s) => (
                      <li key={s.id} className="solo-plugin-cap">
                        <span className="solo-plugin-cap-mark" aria-hidden>
                          ✓
                        </span>
                        {s.label}
                      </li>
                    ))}
                  </ul>
                ) : null}

                <button
                  type="button"
                  className="solo-plugin-source"
                  onClick={() => void openExternal(sourceUrl)}
                >
                  <span className="solo-plugin-source-icon" aria-hidden>
                    <svg
                      viewBox="0 0 16 16"
                      width="14"
                      height="14"
                      fill="currentColor"
                    >
                      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82A7.65 7.65 0 0 1 8 3.65c.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8z" />
                    </svg>
                  </span>
                  View on GitHub
                </button>
              </div>

              <div className="solo-plugin-card-actions">
                {!enabled ? (
                  <button
                    type="button"
                    className="solo-btn-primary"
                    disabled={busy}
                    onClick={() => void enable(manifest)}
                  >
                    {busy ? "…" : "Enable"}
                  </button>
                ) : (
                  <>
                    {animeFocused ? (
                      <button
                        type="button"
                        className="solo-btn-secondary"
                        onClick={() => setAnimeSettingsPlugin(manifest)}
                      >
                        Settings
                      </button>
                    ) : null}
                    {isStream && !animeFocused && !isActive && (
                      <button
                        type="button"
                        className="solo-btn-secondary"
                        disabled={busy}
                        onClick={() => void makeActive(manifest.id)}
                      >
                        Use as default
                      </button>
                    )}
                    <button
                      type="button"
                      className="solo-btn-secondary"
                      disabled={busy}
                      onClick={() => void disable(manifest.id)}
                    >
                      Disable
                    </button>
                    {!manifest.builtin && (
                      <button
                        type="button"
                        className="solo-btn-secondary"
                        disabled={busy}
                        onClick={() => remove(manifest.id)}
                      >
                        Remove
                      </button>
                    )}
                  </>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

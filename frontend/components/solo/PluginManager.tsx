"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import { AnimePlaybackSettingsModal } from "@/components/solo/AnimePlaybackSettingsModal";
import { WarpSecureNetworkPrompt } from "@/components/solo/WarpSecureNetworkPrompt";
import {
  ALL_REGISTRY_MANIFESTS,
  BUNDLED_REGISTRY,
  DEFAULT_COMMUNITY_DISCLAIMER,
  compareCommunityScore,
  fetchCommunityDirectory,
  fetchOfficialRegistry,
  fetchPluginManifestFromUrl,
  getActiveStreamPluginId,
  getCommunityInstallCount,
  getCommunityVoteCounts,
  installPlugin,
  isAnimeFocusedManifest,
  listInstalledPlugins,
  listManifestSurfaces,
  restartAppToActivatePlugin,
  isStreamProviderManifest,
  setActiveStreamPlugin,
  setCommunityVote,
  setPluginEnabled,
  subscribeCommunityVotes,
  subscribePluginHost,
  uninstallPlugin,
  type CommunityListing,
  type StreamPluginManifest,
} from "@/lib/plugins";
import { openExternal } from "@/lib/openExternal";
import { shouldShowWarpSecurePrompt } from "@/lib/warpSecurePrompt";

const THIRD_PARTY_CONFIRM =
  "This is third-party code from the plugin author — not reviewed or endorsed by Oxidesync.\n\n" +
  "You install and use it at your own risk. Continue?";

function PluginCommunityVotes({ pluginId }: { pluginId: string }) {
  const [, setTick] = useState(0);
  useEffect(() => subscribeCommunityVotes(() => setTick((n) => n + 1)), []);
  const { up, down, score, mine } = getCommunityVoteCounts(pluginId);
  const installs = getCommunityInstallCount(pluginId);

  return (
    <div
      className="solo-plugin-votes"
      role="group"
      aria-label="Community stats on this device"
    >
      <button
        type="button"
        className={`solo-plugin-vote${mine === "up" ? " is-active is-up" : ""}`}
        aria-pressed={mine === "up"}
        aria-label="Upvote"
        title="Upvote (this device)"
        onClick={() => setCommunityVote(pluginId, "up")}
      >
        <span aria-hidden>▲</span>
        <span className="solo-plugin-vote-count">{up}</span>
      </button>
      <span className="solo-plugin-vote-score" title="Score on this device">
        {score > 0 ? `+${score}` : String(score)}
      </span>
      <button
        type="button"
        className={`solo-plugin-vote${mine === "down" ? " is-active is-down" : ""}`}
        aria-pressed={mine === "down"}
        aria-label="Downvote"
        title="Downvote (this device)"
        onClick={() => setCommunityVote(pluginId, "down")}
      >
        <span aria-hidden>▼</span>
        <span className="solo-plugin-vote-count">{down}</span>
      </button>
      <span
        className="solo-plugin-install-count"
        title="Installs on this device (not a global total)"
      >
        {installs === 1 ? "1 install" : `${installs} installs`}
      </span>
    </div>
  );
}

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

/** Community extensions — authors own their repos; users install at own risk. */
export function PluginManager() {
  const [catalog, setCatalog] = useState<StreamPluginManifest[]>(
    () => ALL_REGISTRY_MANIFESTS
  );
  const [listings, setListings] = useState<CommunityListing[]>([]);
  const [disclaimer, setDisclaimer] = useState(DEFAULT_COMMUNITY_DISCLAIMER);
  const [installed, setInstalled] = useState(listInstalledPlugins);
  const [activeId, setActiveId] = useState(getActiveStreamPluginId);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [manifestUrl, setManifestUrl] = useState("");
  const [voteTick, setVoteTick] = useState(0);
  const [warpPromptOpen, setWarpPromptOpen] = useState(false);
  const [warpPromptPlugin, setWarpPromptPlugin] = useState<string | null>(
    null
  );
  const [animeSettingsPlugin, setAnimeSettingsPlugin] =
    useState<StreamPluginManifest | null>(null);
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
  useEffect(
    () => subscribeCommunityVotes(() => setVoteTick((n) => n + 1)),
    []
  );

  useEffect(() => {
    let cancelled = false;
    const ctrl = new AbortController();
    setLoading(true);
    void Promise.all([
      fetchOfficialRegistry(ctrl.signal),
      fetchCommunityDirectory(ctrl.signal),
    ])
      .then(([reg, dir]) => {
        if (cancelled) return;
        const byId = new Map<string, StreamPluginManifest>();
        for (const p of ALL_REGISTRY_MANIFESTS) byId.set(p.id, p);
        for (const p of reg.plugins || []) {
          if (!p?.id) continue;
          const prev = byId.get(p.id);
          byId.set(p.id, prev ? { ...prev, ...p } : p);
        }
        // Installed community manifests stay visible even if not in directory.
        for (const inst of listInstalledPlugins()) {
          if (inst.manifest?.id) byId.set(inst.manifest.id, inst.manifest);
        }
        setCatalog([...byId.values()]);
        setListings(dir.listings || []);
        setDisclaimer(dir.disclaimer || DEFAULT_COMMUNITY_DISCLAIMER);
      })
      .catch(() => {
        if (!cancelled) {
          setCatalog(BUNDLED_REGISTRY.plugins);
          setDisclaimer(DEFAULT_COMMUNITY_DISCLAIMER);
        }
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

  const confirmThirdParty = (name: string) =>
    window.confirm(
      `${THIRD_PARTY_CONFIRM}\n\nPlugin: ${name}`
    );

  const enable = async (manifest: StreamPluginManifest) => {
    setBusyId(manifest.id);
    setError(null);
    try {
      let full = manifest;
      // Directory stubs lack resolve — fetch the author’s plugin.json first.
      if (!manifest.resolve && manifest.downloadUrl) {
        full = await fetchPluginManifestFromUrl(manifest.downloadUrl);
      }
      if (!full.builtin && !confirmThirdParty(full.name)) {
        return;
      }
      const { needsRestart } = await installPlugin(full);
      setCatalog((prev) => {
        const others = prev.filter((p) => p.id !== full.id);
        return [...others, full];
      });
      refreshLocal();
      if (needsRestart) {
        void maybeOfferWarp(full, {
          afterCloseRestart: { id: full.id, name: full.name },
        });
        return;
      }
      if (
        isStreamProviderManifest(full) &&
        !isAnimeFocusedManifest(full)
      ) {
        await setActiveStreamPlugin(full.id);
      }
      refreshLocal();
      void maybeOfferWarp(full);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not enable");
    } finally {
      setBusyId(null);
    }
  };

  const installFromUrl = async () => {
    const url = manifestUrl.trim();
    if (!url) {
      setError("Paste a raw plugin.json HTTPS URL from the author’s GitHub repo");
      return;
    }
    setBusyId("__url__");
    setError(null);
    try {
      const full = await fetchPluginManifestFromUrl(url);
      if (!confirmThirdParty(full.name)) return;
      await installPlugin(full);
      setCatalog((prev) => {
        const others = prev.filter((p) => p.id !== full.id);
        return [...others, full];
      });
      setManifestUrl("");
      refreshLocal();
      void maybeOfferWarp(full);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not install");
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

  const installedIds = new Set(installed.map((p) => p.id));
  const visibleCatalog = catalog.filter(
    (m) => installedIds.has(m.id) || m.resolve || m.builtin
  );
  const sortedListings = useMemo(
    () =>
      [...listings].sort((a, b) => {
        const byScore = compareCommunityScore(a.id, b.id);
        if (byScore !== 0) return byScore;
        return a.name.localeCompare(b.name);
      }),
    [listings, voteTick]
  );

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

      <div className="solo-plugin-risk-banner" role="note">
        <strong>Third-party extensions</strong>
        <p>{disclaimer}</p>
        <p>
          Oxidesync only defines the plugin API. Authors publish in their own
          repositories. Community links are not an endorsement.
        </p>
      </div>

      <p className="solo-settings-lead">
        Install a declarative plugin from the author’s raw{" "}
        <code>plugin.json</code> URL, or pick a community link below. Enable
        several providers — anime-focused ones are preferred for anime; Use
        picks the default for movies/TV.
      </p>

      <div className="solo-plugin-install-url">
        <label className="solo-plugin-install-label" htmlFor="plugin-manifest-url">
          Install from author URL
        </label>
        <div className="solo-plugin-install-row">
          <input
            id="plugin-manifest-url"
            className="solo-input"
            type="url"
            placeholder="https://raw.githubusercontent.com/author/repo/main/plugin.json"
            value={manifestUrl}
            onChange={(e) => setManifestUrl(e.target.value)}
            disabled={busyId === "__url__"}
          />
          <button
            type="button"
            className="solo-btn-primary"
            disabled={busyId === "__url__"}
            onClick={() => void installFromUrl()}
          >
            {busyId === "__url__" ? "…" : "Install"}
          </button>
        </div>
      </div>

      {listings.length > 0 ? (
        <div className="solo-plugin-community">
          <h3 className="solo-plugin-community-title">Community links</h3>
          <p className="solo-muted text-sm">
            Open directory entries — still third-party, not reviewed by
            Oxidesync. Votes and install counts are saved on this device and
            sort the list; they are not a global ranking or endorsement.
          </p>
          <ul className="solo-plugin-community-list">
            {sortedListings.map((listing) => (
              <li key={listing.id} className="solo-plugin-community-item">
                <div className="solo-plugin-community-main">
                  <PluginCommunityVotes pluginId={listing.id} />
                  <div>
                    <strong>{listing.name}</strong>
                    <span className="solo-plugin-meta"> by {listing.author}</span>
                    {listing.description ? (
                      <p className="solo-plugin-desc">{listing.description}</p>
                    ) : null}
                  </div>
                </div>
                <div className="solo-plugin-card-actions">
                  <button
                    type="button"
                    className="solo-btn-secondary"
                    onClick={() => void openExternal(listing.repository)}
                  >
                    Source
                  </button>
                  <button
                    type="button"
                    className="solo-btn-primary"
                    disabled={busyId === listing.id}
                    onClick={() =>
                      void enable({
                        id: listing.id,
                        name: listing.name,
                        version: "—",
                        description: listing.description || "",
                        author: listing.author,
                        icon: "",
                        headerBg: "",
                        repository: listing.repository,
                        homepage: listing.homepage,
                        license: listing.license,
                        capabilities: [],
                        downloadUrl: listing.manifestUrl,
                        builtin: false,
                      })
                    }
                  >
                    {busyId === listing.id ? "…" : "Install"}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {loading && <p className="solo-muted text-sm">Loading…</p>}
      {error && <p className="solo-error mt-2">{error}</p>}

      {visibleCatalog.length > 0 ? (
        <>
          <h3 className="solo-plugin-community-title">Installed &amp; ready</h3>
          <ul className="solo-plugin-list">
            {visibleCatalog.map((manifest) => {
              const state = stateFor(manifest.id);
              const enabled = !!state?.enabled;
              const isStream = isStreamProviderManifest(manifest);
              const animeFocused = isAnimeFocusedManifest(manifest);
              const isActive =
                isStream && !animeFocused && activeId === manifest.id;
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
                      <span className="solo-plugin-version">
                        v{manifest.version}
                      </span>
                      {isActive && (
                        <span className="solo-plugin-badge is-active">
                          Default
                        </span>
                      )}
                      {animeFocused && enabled && (
                        <span className="solo-plugin-badge is-active">
                          Anime
                        </span>
                      )}
                      {!isStream && enabled && (
                        <span className="solo-plugin-badge is-active">On</span>
                      )}
                      {!manifest.builtin && (
                        <span className="solo-plugin-badge">Third-party</span>
                      )}
                    </div>
                    {!manifest.builtin ? (
                      <PluginCommunityVotes pluginId={manifest.id} />
                    ) : null}

                    {manifest.author ? (
                      <p className="solo-plugin-meta">by {manifest.author}</p>
                    ) : null}

                    {manifest.description ? (
                      <p className="solo-plugin-desc">{manifest.description}</p>
                    ) : null}

                    {surfaces.length > 0 ? (
                      <ul
                        className="solo-plugin-caps"
                        aria-label="Supported surfaces"
                      >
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
                      View source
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
        </>
      ) : (
        !loading && (
          <p className="solo-muted text-sm mt-3">
            No extensions installed yet. Paste an author{" "}
            <code>plugin.json</code> URL above to get started.
          </p>
        )
      )}
    </div>
  );
}

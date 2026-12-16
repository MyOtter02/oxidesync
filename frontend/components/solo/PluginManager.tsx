"use client";

import { useCallback, useEffect, useState } from "react";

import { AnimePlaybackSettingsModal } from "@/components/solo/AnimePlaybackSettingsModal";
import { WarpSecureNetworkPrompt } from "@/components/solo/WarpSecureNetworkPrompt";
import {
  DEFAULT_COMMUNITY_DISCLAIMER,
  fetchCommunityDirectory,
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

/** Card data from community.json until the author’s plugin.json is fetched on Install. */
function listingToCardManifest(
  listing: CommunityListing
): StreamPluginManifest {
  return {
    id: listing.id,
    name: listing.name,
    version: "—",
    description: listing.description || "",
    author: listing.author,
    icon: "",
    headerBg: "",
    homepage: listing.homepage,
    repository: listing.repository,
    license: listing.license,
    capabilities: [],
    builtin: false,
    downloadUrl: listing.manifestUrl,
  };
}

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

type MarketplaceCardProps = {
  manifest: StreamPluginManifest;
  busy: boolean;
  /** Available from community directory — not installed yet. */
  available?: boolean;
  enabled?: boolean;
  isActive?: boolean;
  animeFocused?: boolean;
  isStream?: boolean;
  onInstall?: () => void;
  onEnable?: () => void;
  onDisable?: () => void;
  onRemove?: () => void;
  onMakeActive?: () => void;
  onSettings?: () => void;
};

function MarketplacePluginCard({
  manifest,
  busy,
  available,
  enabled,
  isActive,
  animeFocused,
  isStream,
  onInstall,
  onEnable,
  onDisable,
  onRemove,
  onMakeActive,
  onSettings,
}: MarketplaceCardProps) {
  const sourceUrl = manifest.repository || manifest.homepage || "#";
  const surfaces = listManifestSurfaces(manifest.capabilities);

  return (
    <li className="solo-plugin-card">
      <PluginCardHeader manifest={manifest} />

      <div className="solo-plugin-card-main">
        <div className="solo-plugin-card-head">
          <h3 className="solo-plugin-name">{manifest.name}</h3>
          {manifest.version && manifest.version !== "—" ? (
            <span className="solo-plugin-version">v{manifest.version}</span>
          ) : null}
          {available ? (
            <span className="solo-plugin-badge">Community</span>
          ) : null}
          {isActive && (
            <span className="solo-plugin-badge is-active">Default</span>
          )}
          {animeFocused && enabled && (
            <span className="solo-plugin-badge is-active">Anime</span>
          )}
          {!available && !isStream && enabled && (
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
          View source
        </button>
      </div>

      <div className="solo-plugin-card-actions">
        {available ? (
          <button
            type="button"
            className="solo-btn-primary"
            disabled={busy}
            onClick={() => onInstall?.()}
          >
            {busy ? "…" : "Install"}
          </button>
        ) : !enabled ? (
          <button
            type="button"
            className="solo-btn-primary"
            disabled={busy}
            onClick={() => onEnable?.()}
          >
            {busy ? "…" : "Enable"}
          </button>
        ) : (
          <>
            {animeFocused ? (
              <button
                type="button"
                className="solo-btn-secondary"
                onClick={() => onSettings?.()}
              >
                Settings
              </button>
            ) : null}
            {isStream && !animeFocused && !isActive && (
              <button
                type="button"
                className="solo-btn-secondary"
                disabled={busy}
                onClick={() => onMakeActive?.()}
              >
                Use as default
              </button>
            )}
            <button
              type="button"
              className="solo-btn-secondary"
              disabled={busy}
              onClick={() => onDisable?.()}
            >
              Disable
            </button>
            {!manifest.builtin && (
              <button
                type="button"
                className="solo-btn-secondary"
                disabled={busy}
                onClick={() => onRemove?.()}
              >
                Remove
              </button>
            )}
          </>
        )}
      </div>
    </li>
  );
}

/** Community marketplace — listings from commits to plugins/community.json. */
export function PluginManager() {
  const [installed, setInstalled] = useState(listInstalledPlugins);
  const [activeId, setActiveId] = useState(getActiveStreamPluginId);
  const [listings, setListings] = useState<CommunityListing[]>([]);
  const [disclaimer, setDisclaimer] = useState(DEFAULT_COMMUNITY_DISCLAIMER);
  const [directoryLoading, setDirectoryLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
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

  useEffect(() => {
    const ctrl = new AbortController();
    setDirectoryLoading(true);
    void fetchCommunityDirectory(ctrl.signal)
      .then((dir) => {
        if (ctrl.signal.aborted) return;
        setListings(dir.listings || []);
        setDisclaimer(dir.disclaimer || DEFAULT_COMMUNITY_DISCLAIMER);
      })
      .catch(() => {
        if (ctrl.signal.aborted) return;
        setListings([]);
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setDirectoryLoading(false);
      });
    return () => ctrl.abort();
  }, []);

  const confirmThirdParty = (name: string) =>
    window.confirm(`${THIRD_PARTY_CONFIRM}\n\nPlugin: ${name}`);

  const afterInstall = async (
    full: StreamPluginManifest,
    needsRestart: boolean
  ) => {
    refreshLocal();
    if (needsRestart) {
      void maybeOfferWarp(full, {
        afterCloseRestart: { id: full.id, name: full.name },
      });
      return;
    }
    if (isStreamProviderManifest(full) && !isAnimeFocusedManifest(full)) {
      await setActiveStreamPlugin(full.id);
    }
    refreshLocal();
    void maybeOfferWarp(full);
  };

  const installFromListing = async (listing: CommunityListing) => {
    setBusyId(listing.id);
    setError(null);
    try {
      if (!confirmThirdParty(listing.name)) return;
      const full = await fetchPluginManifestFromUrl(listing.manifestUrl);
      const { needsRestart } = await installPlugin(full);
      await afterInstall(full, needsRestart);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not install");
    } finally {
      setBusyId(null);
    }
  };

  const enable = async (manifest: StreamPluginManifest) => {
    setBusyId(manifest.id);
    setError(null);
    try {
      if (!manifest.builtin && !confirmThirdParty(manifest.name)) return;
      const { needsRestart } = await installPlugin(manifest);
      await afterInstall(manifest, needsRestart);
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
      const message = e instanceof Error ? e.message : "Could not activate";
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
  const marketplaceListings = listings.filter((l) => !installedIds.has(l.id));
  const installedCards = installed
    .map((state) => state.manifest)
    .filter((m): m is StreamPluginManifest => !!m?.id);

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
          Marketplace entries come from{" "}
          <code>plugins/community.json</code> on this project — links only, not
          an endorsement.
        </p>
      </div>

      <p className="solo-settings-lead">
        Browse community plugins merged into the project directory. Install
        pulls the author’s <code>plugin.json</code> at your own risk. Enable
        several providers; anime-focused ones are preferred for anime; Use picks
        the default for movies/TV.
      </p>

      {error && <p className="solo-error mt-2">{error}</p>}

      <div className="solo-plugin-marketplace">
        <h3 className="solo-plugin-community-title">Marketplace</h3>
        {directoryLoading ? (
          <p className="solo-muted text-sm">Loading community directory…</p>
        ) : marketplaceListings.length > 0 ? (
          <ul className="solo-plugin-list">
            {marketplaceListings.map((listing) => (
              <MarketplacePluginCard
                key={listing.id}
                manifest={listingToCardManifest(listing)}
                available
                busy={busyId === listing.id}
                onInstall={() => void installFromListing(listing)}
              />
            ))}
          </ul>
        ) : (
          <p className="solo-muted text-sm">
            No community listings yet. Authors can PR a link into{" "}
            <code>plugins/community.json</code>.
          </p>
        )}
      </div>

      {installedCards.length > 0 ? (
        <>
          <h3 className="solo-plugin-community-title">Installed &amp; ready</h3>
          <ul className="solo-plugin-list">
            {installedCards.map((manifest) => {
              const state = installed.find((p) => p.id === manifest.id);
              const enabled = !!state?.enabled;
              const isStream = isStreamProviderManifest(manifest);
              const animeFocused = isAnimeFocusedManifest(manifest);
              const isActive =
                isStream && !animeFocused && activeId === manifest.id;
              return (
                <MarketplacePluginCard
                  key={manifest.id}
                  manifest={manifest}
                  busy={busyId === manifest.id}
                  enabled={enabled}
                  isActive={isActive}
                  animeFocused={animeFocused}
                  isStream={isStream}
                  onEnable={() => void enable(manifest)}
                  onDisable={() => void disable(manifest.id)}
                  onRemove={() => remove(manifest.id)}
                  onMakeActive={() => void makeActive(manifest.id)}
                  onSettings={() => setAnimeSettingsPlugin(manifest)}
                />
              );
            })}
          </ul>
        </>
      ) : null}
    </div>
  );
}

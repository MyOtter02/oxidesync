export type {
  InstalledPluginState,
  PlayContentKind,
  PlaySource,
  PluginHostSnapshot,
  ResolvePlayOptions,
  ResolveSkipOptions,
  SkipSegment,
  SkipSegmentKind,
  SkipSegments,
  StreamCapability,
  StreamPlugin,
  StreamPluginManifest,
  StreamSeriesPlaying,
  TitleRef,
} from "./types";

export {
  CAPABILITY_ALIASES,
  STREAM_PROVIDER_CAPABILITIES,
  isStreamProviderManifest,
} from "./types";

export {
  inferTitleContentKind,
  isAnimeFocusedManifest,
  manifestCoversContent,
  manifestPlayContent,
  normalizePlayContent,
  rankStreamPluginsForTitle,
  titleLooksAnime,
} from "./contentKind";

export {
  activateBundledPlugin,
  activePluginHasServerChoice,
  activePluginHasSyncPlayer,
  activePluginOwnsEmbedUrl,
  bootPluginHost,
  cycleActivePluginServer,
  findStreamPluginForEmbedUrl,
  formatActivePluginServerLabel,
  getActivePluginPreferredServer,
  getPreferredPlayPluginForTitle,
  getStreamPluginIdForEmbedUrl,
  getStreamPluginPlayerForEmbedUrl,
  listActivePluginServers,
  setActivePluginPreferredServer,
  getActiveStreamPlugin,
  getActiveStreamPluginId,
  getActiveStreamPluginPlayer,
  getBuiltinManifest,
  getPluginHostSnapshot,
  hasBundledModule,
  hasStreamCapability,
  installPlugin,
  isActiveEmbedUrl,
  isBundledModuleLoaded,
  isPluginHostBooted,
  listBundledManifests,
  listEnabledStreamPlugins,
  listInstalledPlugins,
  pluginNeedsRestartToActivate,
  resolveActivePlay,
  resolveActiveSkipSegments,
  restartAppToActivatePlugin,
  setActiveStreamPlugin,
  setPluginEnabled,
  subscribeActivePluginServer,
  subscribePluginHost,
  syncPluginsFromHost,
  uninstallPlugin,
  type EnablePluginResult,
} from "./host";

export {
  PLUGIN_SURFACES,
  canUseIntroSkipSurface,
  canUsePartyShareSurface,
  canUsePlaySurface,
  canUseSeriesNextSurface,
  canUseTvProxySurface,
  hasPluginSurface,
  listManifestSurfaces,
  type PluginSurfaceId,
} from "./surfaces";

export {
  BUNDLED_COMMUNITY_DIRECTORY,
  BUNDLED_REGISTRY,
  BUILTIN_MANIFESTS,
  COMMUNITY_DIRECTORY_URL,
  COMMUNITY_MANIFEST_HOSTS,
  DEFAULT_COMMUNITY_DISCLAIMER,
  fetchCommunityDirectory,
  fetchCommunityListingPreview,
  fetchOfficialRegistry,
  fetchPluginManifestFromUrl,
  isCommunityManifestUrl,
  isOfficialDownloadUrl,
  OFFICIAL_REGISTRY_URL,
  previewFromListing,
  resolveCommunityAssetUrl,
  type CommunityDirectoryFile,
  type CommunityListing,
  type CommunityListingPreview,
  type PluginRegistryFile,
} from "./registry";

export {
  getStreamPluginPlayer,
  hasStreamPluginPlayer,
  registerStreamPluginPlayer,
  type StreamPluginPlayerComponent,
  type StreamPluginPlayerProps,
} from "./players";

export {
  ALL_REGISTRY_MANIFESTS,
  BUNDLED_MODULE_IDS,
  BUNDLED_STREAM_MANIFESTS,
  importBundledPluginModule,
} from "./bundled";
export { createDeclarativePlugin } from "./declarative";
export { tryParseActiveStreamInput } from "./resolveInput";

export {
  clearCommunityVote,
  compareCommunityScore,
  getCommunityInstallCount,
  getCommunityVote,
  getCommunityVoteCounts,
  recordCommunityInstall,
  setCommunityVote,
  subscribeCommunityVotes,
  type CommunityVote,
} from "./communityVotes";

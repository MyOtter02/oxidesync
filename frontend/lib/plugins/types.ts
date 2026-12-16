/**
 * Capabilities a stream / companion plugin declares.
 * Surfaces: play, tv-proxy, party-share, series-next, intro-skip.
 */
export type StreamCapability =
  | "play"
  | "tv-proxy"
  | "series-next"
  | "party-share"
  | "intro-skip";

/** Capability groups used when checking a surface. */
export const CAPABILITY_ALIASES: Record<string, StreamCapability[]> = {
  play: ["play"],
  "tv-proxy": ["tv-proxy"],
  "party-share": ["party-share"],
  "series-next": ["series-next"],
  "intro-skip": ["intro-skip"],
};

/** Caps that make a plugin the active *stream* provider (mutually exclusive). */
export const STREAM_PROVIDER_CAPABILITIES: readonly StreamCapability[] = [
  "play",
  "tv-proxy",
  "party-share",
  "series-next",
];

export function isStreamProviderManifest(manifest: {
  capabilities?: readonly StreamCapability[];
}): boolean {
  return (manifest.capabilities || []).some((c) =>
    STREAM_PROVIDER_CAPABILITIES.includes(c)
  );
}

/** Declared by stream plugins in registry.json — drives multi-provider routing. */
export type PlayContentKind = "anime" | "general";

export interface TitleRef {
  media: "movie" | "tv";
  id: number;
  season?: number;
  episode?: number;
  title?: string;
  /**
   * When set (e.g. from /solo/anime), the host prefers plugins whose
   * `playContent` includes this kind. Inferred from genres when omitted.
   */
  contentKind?: PlayContentKind;
  /** Optional catalog hints for inferring anime vs general. */
  genres?: { id?: number; name: string }[];
  originalLanguage?: string | null;
}

export interface ResolvePlayOptions {
  lastServer?: string | null;
  autoplay?: boolean;
  controlsEnabled?: boolean;
}

export interface PlaySource {
  kind: "embed" | "hls" | "url";
  url: string;
  providerId: string;
  title?: string;
}

/** Registry / store metadata (safe to ship as JSON). */
export interface StreamPluginManifest {
  id: string;
  name: string;
  version: string;
  description: string;
  author: string;
  /** Square logo URL (app public path or HTTPS). Required for Extensions cards. */
  icon: string;
  /** Wide header / banner image URL behind the logo. Required for Extensions cards. */
  headerBg: string;
  homepage?: string;
  /** Source folder / repo page on GitHub. */
  repository?: string;
  license?: string;
  capabilities: StreamCapability[];
  /** Ships inside the app binary (official builds keep this empty for streams). */
  builtin?: boolean;
  /**
   * What this provider is for. Anime-focused plugins can stay enabled
   * alongside a general provider; the host prefers matching `playContent`
   * when resolving play. Default: `["general"]`.
   */
  playContent?: PlayContentKind | PlayContentKind[];
  /**
   * Hosts this plugin may call via `/api/upstream-json` (CORS bypass).
   * Keep provider URLs inside the plugin; the host only allowlists hosts.
   */
  upstreamHosts?: string[];
  /**
   * Declarative embed templates. Placeholders: {id} {season} {episode}.
   * Community path: no custom JS inside Oxidesync.
   */
  resolve?: {
    movie: string;
    tv: string;
  };
  /**
   * Declared permissions for sandboxing (see plugins/guides/08-sandbox.md).
   * Declarative community installs typically use resolve-https + embed-frame.
   */
  permissions?: Array<
    | "resolve-https"
    | "embed-frame"
    | "upstream-json"
    | "intro-skip-api"
    | string
  >;
  /** Author manifest URL or release asset (HTTPS GitHub / raw). */
  downloadUrl?: string;
  checksumSha256?: string;
  /**
   * Intro-skip companion: absolute API base the Mac TV proxy may call
   * (`/tv/intro-skip`). No default host in the core app.
   */
  introSkipApiBase?: string;
  /** Optional nested TV hints (profiles may also set these). */
  tv?: {
    introSkipApiBase?: string;
    /** When true, desktop/TV launch may use mode=relay (Mac capture→WebM). */
    captureRelay?: boolean;
    messageProtocol?: string;
  };
  implementation?: {
    introSkipApiBase?: string;
  };
}

export interface StreamSeriesPlaying {
  seriesId: number;
  season: number;
  episode: number;
  showTitle: string;
}

export type SkipSegmentKind = "intro" | "recap" | "credits" | "preview";

export interface SkipSegment {
  kind: SkipSegmentKind;
  startSec: number;
  endSec: number | null;
}

export interface SkipSegments {
  intro: SkipSegment[];
  recap: SkipSegment[];
  credits: SkipSegment[];
  preview: SkipSegment[];
}

export interface ResolveSkipOptions {
  /** Total video duration in ms (helps intro-skip plugins pick the right release). */
  durationMs?: number;
}

export interface StreamPlugin {
  manifest: StreamPluginManifest;
  resolvePlay(
    title: TitleRef,
    options?: ResolvePlayOptions
  ): Promise<PlaySource | null>;
  /**
   * Parse pasted party input (TMDB id/url, provider embed, etc.) into a playable source.
   * Only called when this plugin is active — keep provider-specific logic here, not in core UI.
   */
  parseInput?(input: string): PlaySource | null | Promise<PlaySource | null>;
  isEmbedUrl?(url: string): boolean;
  getPreferredServer?(): string | null;
  /** Optional explicit set (preferred over cycling when UI offers a picker). */
  setPreferredServer?(server: string | null): void;
  /** Choices for the server / audio picker (null = Auto when applicable). */
  listPreferredServers?(): Array<string | null>;
  cyclePreferredServer?(): string | null;
  subscribePreferredServer?(cb: () => void): () => void;
  formatServerLabel?(server: string | null): string;
  /** Soft next-episode helpers when capability includes series-next. */
  parseSeriesPlaying?(
    embedUrl: string,
    filename?: string | null
  ): StreamSeriesPlaying | null;
  resolveNextEpisode?(
    playing: StreamSeriesPlaying
  ): PlaySource | null | Promise<PlaySource | null>;
  /**
   * Companion / stream plugins with `intro-skip`: community intro & credits marks.
   * Can run while another plugin is the active stream provider.
   */
  resolveSkipSegments?(
    title: TitleRef,
    options?: ResolveSkipOptions
  ): Promise<SkipSegments | null>;
}

export interface InstalledPluginState {
  id: string;
  enabled: boolean;
  /** ISO time when enabled/installed locally. */
  installedAt: string;
  /** Copied manifest for declarative (non-builtin) plugins. */
  manifest?: StreamPluginManifest;
}

export interface PluginHostSnapshot {
  installed: InstalledPluginState[];
  /** Active stream provider id, or null when library-only. */
  activeStreamPluginId: string | null;
}

export type ReleaseAsset = {
  name: string;
  contentType: string;
  size: number;
  downloadUrl: string;
  platform: PlatformHint;
};

export type PlatformHint =
  | "darwin-arm64"
  | "darwin-x64"
  | "darwin"
  | "linux"
  | "windows"
  | "webos"
  | "source"
  | "unknown";

export type NormalizedRelease = {
  tag: string;
  name: string;
  body: string;
  htmlUrl: string;
  publishedAt: string | null;
  prerelease: boolean;
  assets: ReleaseAsset[];
};

type GitHubAsset = {
  name: string;
  content_type: string;
  size: number;
  browser_download_url: string;
};

type GitHubRelease = {
  tag_name: string;
  name: string | null;
  body: string | null;
  html_url: string;
  published_at: string | null;
  prerelease: boolean;
  draft: boolean;
  assets: GitHubAsset[];
};

const DEFAULT_OWNER = "WonderWeasel01";
const DEFAULT_REPO = "oxidesync";

export function repoConfig() {
  return {
    owner: process.env.GITHUB_OWNER || DEFAULT_OWNER,
    repo: process.env.GITHUB_REPO || DEFAULT_REPO,
  };
}

function detectPlatform(filename: string): PlatformHint {
  const n = filename.toLowerCase();
  if (n.includes("webos") || n.endsWith(".ipk")) return "webos";
  if (n.includes("aarch64") || n.includes("arm64") || n.includes("apple-silicon")) {
    if (n.includes("mac") || n.includes("darwin") || n.endsWith(".dmg") || n.endsWith(".app")) {
      return "darwin-arm64";
    }
  }
  if (n.includes("x86_64") || n.includes("x64") || n.includes("intel")) {
    if (n.includes("mac") || n.includes("darwin") || n.endsWith(".dmg")) {
      return "darwin-x64";
    }
  }
  if (n.endsWith(".dmg") || n.includes("macos") || n.includes("darwin")) return "darwin";
  if (n.endsWith(".AppImage") || n.includes("linux") || n.endsWith(".deb") || n.endsWith(".rpm")) {
    return "linux";
  }
  // Check Windows before generic .zip → source (portable windows zips end in .zip).
  if (
    n.endsWith(".msi") ||
    n.endsWith(".exe") ||
    n.includes("windows") ||
    n.includes("win64") ||
    n.includes("win-x64") ||
    n.includes("win32")
  ) {
    return "windows";
  }
  if (n.includes("source") || n.endsWith(".tar.gz") || n.endsWith(".zip")) return "source";
  return "unknown";
}

function normalizeRelease(release: GitHubRelease): NormalizedRelease {
  return {
    tag: release.tag_name,
    name: release.name || release.tag_name,
    body: release.body || "",
    htmlUrl: release.html_url,
    publishedAt: release.published_at,
    prerelease: release.prerelease,
    assets: (release.assets || []).map((asset) => ({
      name: asset.name,
      contentType: asset.content_type,
      size: asset.size,
      downloadUrl: asset.browser_download_url,
      platform: detectPlatform(asset.name),
    })),
  };
}

function stripVersion(input: string): string {
  return input.trim().replace(/^v/i, "");
}

/** Semver-ish compare: 1 = a>b, 0 = equal, -1 = a<b */
export function compareVersions(a: string, b: string): number {
  const pa = stripVersion(a).split(/[.+-]/).map((p) => Number.parseInt(p, 10) || 0);
  const pb = stripVersion(b).split(/[.+-]/).map((p) => Number.parseInt(p, 10) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i += 1) {
    const da = pa[i] ?? 0;
    const db = pb[i] ?? 0;
    if (da > db) return 1;
    if (da < db) return -1;
  }
  return 0;
}

function matchAsset(
  assets: ReleaseAsset[],
  platform?: string | null,
): ReleaseAsset | null {
  if (!assets.length) return null;
  if (!platform) return assets[0] ?? null;

  const p = platform.toLowerCase();
  const exact = assets.find((a) => a.platform === p);
  if (exact) return exact;

  if (p === "darwin" || p === "macos" || p === "mac") {
    return (
      assets.find((a) => a.platform === "darwin-arm64") ||
      assets.find((a) => a.platform === "darwin-x64") ||
      assets.find((a) => a.platform === "darwin") ||
      null
    );
  }

  if (p.startsWith("darwin") || p.startsWith("mac")) {
    return assets.find((a) => a.platform.startsWith("darwin")) || null;
  }

  return assets.find((a) => a.platform.includes(p)) || null;
}

async function githubFetch(path: string): Promise<Response> {
  const headers: HeadersInit = {
    Accept: "application/vnd.github+json",
    "User-Agent": "oxidesync-website",
    "X-GitHub-Api-Version": "2022-11-28",
  };
  if (process.env.GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  }
  return fetch(`https://api.github.com${path}`, {
    headers,
    next: { revalidate: 120 },
  });
}

export async function fetchLatestRelease(
  includePrerelease = false,
): Promise<NormalizedRelease | null> {
  const { owner, repo } = repoConfig();

  if (!includePrerelease) {
    const res = await githubFetch(`/repos/${owner}/${repo}/releases/latest`);
    if (res.status === 404) return null;
    if (!res.ok) {
      throw new Error(`GitHub latest release failed: ${res.status}`);
    }
    const data = (await res.json()) as GitHubRelease;
    if (data.draft) return null;
    return normalizeRelease(data);
  }

  const res = await githubFetch(`/repos/${owner}/${repo}/releases?per_page=10`);
  if (!res.ok) {
    throw new Error(`GitHub releases failed: ${res.status}`);
  }
  const list = (await res.json()) as GitHubRelease[];
  const release = list.find((r) => !r.draft);
  return release ? normalizeRelease(release) : null;
}

export type UpdateCheckResult = {
  updateAvailable: boolean;
  currentVersion: string;
  latestVersion: string | null;
  release: NormalizedRelease | null;
  download: ReleaseAsset | null;
  htmlUrl: string | null;
  message: string;
};

export async function checkForUpdate(options: {
  currentVersion: string;
  platform?: string | null;
  includePrerelease?: boolean;
}): Promise<UpdateCheckResult> {
  const { owner, repo } = repoConfig();
  const releasesUrl = `https://github.com/${owner}/${repo}/releases`;
  const release = await fetchLatestRelease(options.includePrerelease ?? false);

  if (!release) {
    return {
      updateAvailable: false,
      currentVersion: options.currentVersion,
      latestVersion: null,
      release: null,
      download: null,
      htmlUrl: releasesUrl,
      message: "No published GitHub release yet. Build from source or wait for the first tagged release.",
    };
  }

  const newer = compareVersions(release.tag, options.currentVersion) > 0;
  const download = matchAsset(release.assets, options.platform);

  return {
    updateAvailable: newer,
    currentVersion: options.currentVersion,
    latestVersion: release.tag,
    release,
    download,
    htmlUrl: release.htmlUrl,
    message: newer
      ? `Update available: ${release.tag}`
      : `Already on latest (${release.tag})`,
  };
}

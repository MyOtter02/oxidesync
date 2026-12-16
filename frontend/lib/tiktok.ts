const TIKTOK_ID_RE = /^\d{10,25}$/;

export function extractTikTokVideoId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  const withScheme = trimmed.startsWith("http") ? trimmed : `https://${trimmed}`;

  try {
    const url = new URL(withScheme);
    const host = url.hostname.replace(/^www\./i, "").toLowerCase();
    if (!host.includes("tiktok.com")) return null;

    const embedMatch = url.pathname.match(/\/embed\/v\d+\/(\d+)/i);
    if (embedMatch?.[1] && TIKTOK_ID_RE.test(embedMatch[1])) return embedMatch[1];

    const playerMatch = url.pathname.match(/\/player\/v\d+\/(\d+)/i);
    if (playerMatch?.[1] && TIKTOK_ID_RE.test(playerMatch[1])) return playerMatch[1];

    const videoMatch = url.pathname.match(/\/video\/(\d+)/i);
    if (videoMatch?.[1] && TIKTOK_ID_RE.test(videoMatch[1])) return videoMatch[1];
  } catch {
    return null;
  }

  return null;
}

export function tiktokEmbedUrl(videoId: string, autoplay = false): string {
  const params = new URLSearchParams();
  if (autoplay) params.set("autoplay", "1");
  const query = params.toString();
  return `https://www.tiktok.com/embed/v2/${videoId}${query ? `?${query}` : ""}`;
}

/** Canonical embed URL stored in the room. */
export function parseTikTokInput(input: string): string | null {
  const id = extractTikTokVideoId(input);
  if (!id) return null;
  return tiktokEmbedUrl(id);
}

export function isTikTokUrl(input: string): boolean {
  return extractTikTokVideoId(input) !== null;
}

export function normalizeTikTokUrl(input: string): string {
  const id = extractTikTokVideoId(input);
  if (!id) return input;
  return tiktokEmbedUrl(id);
}

export function tiktokTitle(input: string): string {
  const id = extractTikTokVideoId(input);
  return id ? `TikTok ${id}` : "TikTok video";
}

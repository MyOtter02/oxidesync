const VIDEO_ID_RE = /^[a-zA-Z0-9_-]{11}$/;

export function extractYouTubeVideoId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  const short = trimmed.match(/youtu\.be\/([a-zA-Z0-9_-]{11})/i);
  if (short?.[1]) return short[1];

  const withScheme = trimmed.startsWith("http") ? trimmed : `https://${trimmed}`;

  try {
    const url = new URL(withScheme);
    const host = url.hostname.replace(/^www\./i, "").toLowerCase();

    if (host === "youtu.be") {
      const id = url.pathname.slice(1).split("/")[0];
      return VIDEO_ID_RE.test(id) ? id : null;
    }

    if (host === "youtube.com" || host === "m.youtube.com") {
      const fromQuery = url.searchParams.get("v");
      if (fromQuery && VIDEO_ID_RE.test(fromQuery)) return fromQuery;

      const embed = url.pathname.match(/\/embed\/([a-zA-Z0-9_-]{11})/i);
      if (embed?.[1]) return embed[1];

      const shorts = url.pathname.match(/\/shorts\/([a-zA-Z0-9_-]{11})/i);
      if (shorts?.[1]) return shorts[1];

      const live = url.pathname.match(/\/live\/([a-zA-Z0-9_-]{11})/i);
      if (live?.[1]) return live[1];
    }
  } catch {
    return null;
  }

  return null;
}

export function isYouTubeUrl(input: string): boolean {
  return extractYouTubeVideoId(input) !== null;
}

/** Canonical watch URL stored in the room. */
export function parseYouTubeInput(input: string): string | null {
  const id = extractYouTubeVideoId(input);
  if (!id) return null;
  return `https://www.youtube.com/watch?v=${id}`;
}

export function youTubeTitle(input: string): string {
  const id = extractYouTubeVideoId(input);
  return id ? `YouTube ${id}` : "YouTube video";
}

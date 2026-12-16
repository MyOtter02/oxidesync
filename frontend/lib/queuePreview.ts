import { extractYouTubeVideoId } from "@/lib/youtube";

export type QueueSourceKind = "youtube" | "embed" | "hls" | "file" | "video";

export function queueSourceKind(
  url: string | null | undefined,
  isEmbed: boolean,
  isHls: boolean,
  isLocal?: boolean
): QueueSourceKind {
  if (isLocal) return "file";
  if (url) {
    const yt = extractYouTubeVideoId(url);
    if (yt) return "youtube";
  }
  if (isEmbed) return "embed";
  if (isHls) return "hls";
  return "video";
}

export function queueSourceLabel(kind: QueueSourceKind): string {
  switch (kind) {
    case "youtube":
      return "YouTube";
    case "embed":
      return "Embed";
    case "hls":
      return "HLS";
    case "file":
      return "File";
    default:
      return "Video";
  }
}

export function queueThumbnailUrl(
  url: string | null | undefined,
  isEmbed: boolean
): string | null {
  if (!url) return null;
  const ytId = extractYouTubeVideoId(url);
  if (ytId) {
    return `https://img.youtube.com/vi/${ytId}/mqdefault.jpg`;
  }
  if (isEmbed && url.includes("youtube")) {
    const id = extractYouTubeVideoId(url);
    if (id) return `https://img.youtube.com/vi/${id}/mqdefault.jpg`;
  }
  return null;
}

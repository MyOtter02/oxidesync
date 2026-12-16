import type { VideoQualityOption } from "@/types";

const qualitiesKey = (roomId: string) => `video_qualities_${roomId}`;
const pageUrlKey = (roomId: string) => `video_page_url_${roomId}`;

export function loadStoredVideoQualities(roomId: string): VideoQualityOption[] {
  if (typeof sessionStorage === "undefined") return [];
  try {
    const raw = sessionStorage.getItem(qualitiesKey(roomId));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as VideoQualityOption[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function storeVideoQualities(
  roomId: string,
  qualities: VideoQualityOption[]
): void {
  if (typeof sessionStorage === "undefined") return;
  if (qualities.length === 0) {
    sessionStorage.removeItem(qualitiesKey(roomId));
    return;
  }
  sessionStorage.setItem(qualitiesKey(roomId), JSON.stringify(qualities));
}

export function storeVideoPageUrl(roomId: string, pageUrl: string): void {
  if (typeof sessionStorage === "undefined") return;
  const trimmed = pageUrl.trim();
  if (!trimmed) {
    sessionStorage.removeItem(pageUrlKey(roomId));
    return;
  }
  sessionStorage.setItem(pageUrlKey(roomId), trimmed);
}

export function loadVideoPageUrl(roomId: string): string | null {
  if (typeof sessionStorage === "undefined") return null;
  return sessionStorage.getItem(pageUrlKey(roomId));
}

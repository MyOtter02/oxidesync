import { apiUrl } from "@/lib/backend";
import { normalizeServerMessage } from "@/lib/normalizeServerMessage";
import { apiFetch, withNgrokSkip } from "@/lib/ngrok";
import type {
  CreateRoomResponse,
  ResolveCodeResponse,
  ResolveVideoResponse,
  RoomInfoResponse,
  VideoQualityOption,
} from "@/types";

const CHUNK_SIZE = 4 * 1024 * 1024;

export async function createRoom(
  ngrokAuthtoken?: string
): Promise<CreateRoomResponse> {
  const res = await apiFetch("/api/rooms", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      ngrok_authtoken: ngrokAuthtoken?.trim() || null,
    }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: "Could not create room" }));
    throw new Error(normalizeServerMessage(err.error || "Could not create room"));
  }
  return res.json();
}

export async function resolveJoinCode(code: string): Promise<ResolveCodeResponse> {
  const res = await apiFetch(apiUrl(`/join/${encodeURIComponent(code)}`));
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: "Invalid code" }));
    throw new Error(normalizeServerMessage(err.error || "Invalid code"));
  }
  return res.json();
}

export async function getRoomInfo(
  roomId: string,
  code: string
): Promise<RoomInfoResponse> {
  const res = await apiFetch(
    apiUrl(`/rooms/${roomId}?code=${encodeURIComponent(code)}`)
  );
  if (!res.ok) throw new Error("Failed to fetch room info");
  return res.json();
}

export function videoUrl(
  roomId: string,
  code: string,
  qualityId?: string | null
): string {
  const params = new URLSearchParams({ code });
  if (qualityId) params.set("quality_id", qualityId);
  return apiUrl(`/rooms/${roomId}/video?${params}`);
}

export function shareUrl(
  publicUrl: string,
  roomId: string,
  code: string
): string {
  return withNgrokSkip(
    `${publicUrl.replace(/\/$/, "")}/watch/${roomId}?code=${code}`
  );
}

export async function uploadVideo(
  roomId: string,
  code: string,
  file: File,
  onProgress?: (percent: number) => void,
  hostKey?: string
): Promise<{
  success: boolean;
  filename: string;
  queued?: boolean;
  queue_position?: number;
}> {
  const total = file.size;

  for (let offset = 0; offset < total; offset += CHUNK_SIZE) {
    const chunk = file.slice(offset, Math.min(offset + CHUNK_SIZE, total));
    const params = new URLSearchParams({
      code,
      offset: String(offset),
      total: String(total),
      filename: file.name,
    });
    if (hostKey) params.set("host_key", hostKey);

    const res = await apiFetch(
      apiUrl(`/rooms/${roomId}/video/chunk?${params}`),
      {
        method: "POST",
        headers: { "Content-Type": "application/octet-stream" },
        body: chunk,
      }
    );

    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: "Upload failed" }));
      throw new Error(err.error || `Upload failed (${res.status})`);
    }

    const data = await res.json();
    onProgress?.(Math.round(((offset + chunk.size) / total) * 100));

    if (data.complete) {
      return {
        success: true,
        filename: data.filename,
        queued: data.queued,
        queue_position: data.queue_position,
      };
    }
  }

  throw new Error("Upload incomplete");
}

export async function resolveVideoLink(
  roomId: string,
  code: string,
  pageUrl: string,
  signal?: AbortSignal
): Promise<ResolveVideoResponse> {
  const res = await apiFetch(apiUrl(`/rooms/${roomId}/video/resolve`), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ code, page_url: pageUrl }),
    signal,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: "Could not find video" }));
    throw new Error(normalizeServerMessage(err.error || "Could not find video"));
  }
  return res.json();
}

export async function setVideoUrl(
  roomId: string,
  code: string,
  videoUrl: string,
  title: string,
  isHls: boolean,
  isEmbed = false,
  hostKey?: string,
  qualities: VideoQualityOption[] = [],
  addedBy?: string
): Promise<{ success: boolean; filename: string; queued?: boolean; queue_position?: number }> {
  const res = await apiFetch(apiUrl(`/rooms/${roomId}/video/url`), {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      code,
      video_url: videoUrl,
      title,
      is_hls: isHls,
      is_embed: isEmbed,
      host_key: hostKey ?? null,
      qualities,
      added_by: addedBy ?? null,
    }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: "Could not set video" }));
    throw new Error(normalizeServerMessage(err.error || "Could not set video"));
  }
  return res.json();
}

export async function advanceQueue(
  roomId: string,
  code: string,
  hostKey?: string
): Promise<{ success: boolean; advanced: boolean }> {
  const params = new URLSearchParams({ code });
  if (hostKey) params.set("host_key", hostKey);
  const res = await apiFetch(
    apiUrl(`/rooms/${roomId}/queue/next?${params}`),
    { method: "POST" }
  );
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: "Could not play next" }));
    throw new Error(normalizeServerMessage(err.error || "Could not play next"));
  }
  return res.json();
}

export async function removeQueueItem(
  roomId: string,
  itemId: string,
  code: string,
  hostKey?: string
): Promise<{ success: boolean; removed: boolean }> {
  const params = new URLSearchParams({ code });
  if (hostKey) params.set("host_key", hostKey);
  const res = await apiFetch(
    apiUrl(`/rooms/${roomId}/queue/${encodeURIComponent(itemId)}?${params}`),
    { method: "DELETE" }
  );
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: "Could not remove from queue" }));
    throw new Error(
      normalizeServerMessage(err.error || "Could not remove from queue")
    );
  }
  return res.json();
}

export async function closeRoom(
  roomId: string,
  code: string,
  hostKey: string
): Promise<{ success: boolean }> {
  const params = new URLSearchParams({ code, host_key: hostKey });
  const res = await apiFetch(
    apiUrl(`/rooms/${roomId}/close?${params}`),
    { method: "POST" }
  );
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: "Could not close room" }));
    throw new Error(normalizeServerMessage(err.error || "Could not close room"));
  }
  return res.json();
}

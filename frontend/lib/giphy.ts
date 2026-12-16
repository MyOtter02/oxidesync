import { apiUrl } from "@/lib/backend";
import { apiFetch } from "@/lib/ngrok";

const GIPHY_BASE = "https://api.giphy.com/v1/gifs";
const STORAGE_KEY = "giphy_api_key";

export interface GifResult {
  id: string;
  title: string;
  url: string;
  previewUrl: string;
}

type GiphyImageSet = {
  downsized_medium?: { url?: string };
  downsized?: { url?: string };
  fixed_height_small?: { url?: string };
  preview_gif?: { url?: string };
};

type GiphyGif = {
  id: string;
  title?: string;
  images: GiphyImageSet;
};

function canUseLocalStorage(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.localStorage?.getItem === "function"
  );
}

export function getStoredGiphyApiKey(): string {
  if (!canUseLocalStorage()) return "";
  try {
    return window.localStorage.getItem(STORAGE_KEY) ?? "";
  } catch {
    return "";
  }
}

export function storeGiphyApiKey(key: string) {
  if (!canUseLocalStorage()) return;
  try {
    window.localStorage.setItem(STORAGE_KEY, key.trim());
  } catch {
    // Blocked storage
  }
}

export function hasGiphyApiKey(): boolean {
  return getStoredGiphyApiKey().trim().length > 0;
}

function pickGifUrl(images: GiphyImageSet): string | null {
  return (
    images.downsized_medium?.url ??
    images.downsized?.url ??
    images.fixed_height_small?.url ??
    null
  );
}

function pickPreviewUrl(images: GiphyImageSet): string | null {
  return (
    images.preview_gif?.url ??
    images.fixed_height_small?.url ??
    images.downsized?.url ??
    null
  );
}

function mapGif(gif: GiphyGif): GifResult | null {
  const url = pickGifUrl(gif.images);
  const previewUrl = pickPreviewUrl(gif.images);
  if (!url || !previewUrl) return null;
  return {
    id: gif.id,
    title: gif.title || "GIF",
    url,
    previewUrl,
  };
}

async function fetchGifs(path: string, apiKey: string): Promise<GifResult[]> {
  const key = apiKey.trim();
  if (!key) {
    throw new Error("Giphy API key missing");
  }

  const res = await fetch(
    `${GIPHY_BASE}${path}${path.includes("?") ? "&" : "?"}api_key=${encodeURIComponent(key)}`
  );
  if (!res.ok) {
    throw new Error("Could not fetch GIFs");
  }

  const data = (await res.json()) as { data?: GiphyGif[] };
  return (data.data ?? []).map(mapGif).filter((gif): gif is GifResult => gif !== null);
}

export async function fetchTrendingGifs(
  apiKey: string,
  limit = 20
): Promise<GifResult[]> {
  return fetchGifs(`/trending?limit=${limit}&rating=g`, apiKey);
}

export async function searchGifs(
  apiKey: string,
  query: string,
  limit = 20
): Promise<GifResult[]> {
  const q = query.trim();
  if (!q) return fetchTrendingGifs(apiKey, limit);
  return fetchGifs(
    `/search?q=${encodeURIComponent(q)}&limit=${limit}&rating=g&lang=da`,
    apiKey
  );
}

/** Room-shared Giphy: uses the host key on the server (guests need no local key). */
export async function fetchRoomGifs(
  roomId: string,
  code: string,
  query = "",
  limit = 20
): Promise<GifResult[]> {
  const params = new URLSearchParams({
    code,
    limit: String(limit),
  });
  const q = query.trim();
  if (q) params.set("q", q);

  const res = await apiFetch(
    apiUrl(`/rooms/${encodeURIComponent(roomId)}/giphy?${params.toString()}`)
  );
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: "Could not fetch GIFs" }));
    throw new Error(
      typeof err.error === "string" ? err.error : "Could not fetch GIFs"
    );
  }

  const data = (await res.json()) as { data?: GifResult[] };
  return (data.data ?? []).filter(
    (gif) => gif?.id && gif?.url && gif?.previewUrl
  );
}

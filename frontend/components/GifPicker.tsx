"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import {
  fetchRoomGifs,
  fetchTrendingGifs,
  searchGifs,
  type GifResult,
} from "@/lib/giphy";

export interface RoomGifProxy {
  roomId: string;
  code: string;
}

interface GifPickerProps {
  open: boolean;
  /** Host local key — preferred when present (direct Giphy). */
  apiKey?: string;
  /** Shared room proxy for guests without a local key. */
  roomProxy?: RoomGifProxy | null;
  onClose: () => void;
  onSelect: (url: string) => void;
}

export function GifPicker({
  open,
  apiKey = "",
  roomProxy = null,
  onClose,
  onSelect,
}: GifPickerProps) {
  const [query, setQuery] = useState("");
  const [gifs, setGifs] = useState<GifResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const proxyKey = roomProxy
    ? `${roomProxy.roomId}:${roomProxy.code}`
    : "";
  const proxyRef = useRef(roomProxy);
  proxyRef.current = roomProxy;

  const loadGifs = useCallback(async (searchQuery: string) => {
    const localKey = apiKey.trim();
    const proxy = proxyRef.current;
    const useProxy = Boolean(proxy?.roomId && proxy?.code);

    if (!localKey && !useProxy) {
      setError("GIF library is not available");
      setGifs([]);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      let results: GifResult[];
      if (localKey) {
        results = searchQuery.trim()
          ? await searchGifs(localKey, searchQuery)
          : await fetchTrendingGifs(localKey);
      } else {
        results = await fetchRoomGifs(
          proxy!.roomId,
          proxy!.code,
          searchQuery
        );
      }
      setGifs(results);
    } catch {
      setError(
        localKey
          ? "Could not fetch GIFs — check your API key"
          : "Could not fetch GIFs — host may have closed sharing"
      );
      setGifs([]);
    } finally {
      setLoading(false);
    }
  }, [apiKey]);

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => {
      void loadGifs(query);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [open, query, loadGifs, proxyKey]);

  if (!open) return null;

  return (
    <div className="border-b border-surface-overlay bg-surface-overlay p-3">
      <div className="mb-2 flex gap-2">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search GIFs..."
          className="flex-1 rounded-lg bg-surface-raised px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-accent"
        />
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg px-3 py-2 text-sm text-gray-400 hover:text-white"
          aria-label="Close GIF library"
        >
          Close
        </button>
      </div>

      {loading ? (
        <p className="py-4 text-center text-sm text-gray-500">Fetching GIFs...</p>
      ) : error ? (
        <p className="py-4 text-center text-sm text-red-400">{error}</p>
      ) : gifs.length === 0 ? (
        <p className="py-4 text-center text-sm text-gray-500">No GIFs found</p>
      ) : (
        <div className="grid max-h-48 grid-cols-3 gap-2 overflow-y-auto sm:grid-cols-4">
          {gifs.map((gif) => (
            <button
              key={gif.id}
              type="button"
              title={gif.title}
              onClick={() => {
                onSelect(gif.url);
                onClose();
              }}
              className="overflow-hidden rounded-lg bg-surface-raised ring-1 ring-transparent hover:ring-accent"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={gif.previewUrl}
                alt={gif.title}
                className="aspect-square w-full object-cover"
                loading="lazy"
              />
            </button>
          ))}
        </div>
      )}

      <p className="mt-2 text-center text-[10px] text-gray-600">Powered by GIPHY</p>
    </div>
  );
}

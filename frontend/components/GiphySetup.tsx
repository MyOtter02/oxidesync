"use client";

import { useState } from "react";

import { openExternal } from "@/lib/openExternal";
import { getStoredGiphyApiKey, storeGiphyApiKey } from "@/lib/giphy";

const GIPHY_API_KEY_URL = "https://developers.giphy.com/dashboard/";

function canUseLocalStorage(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.localStorage?.getItem === "function"
  );
}

export function getStoredGiphyKey(): string {
  if (!canUseLocalStorage()) return "";
  return getStoredGiphyApiKey();
}

interface GiphySetupProps {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  compact?: boolean;
}

export function GiphySetup({
  value,
  onChange,
  disabled,
  compact = false,
}: GiphySetupProps) {
  const [showKey, setShowKey] = useState(false);

  const handleChange = (next: string) => {
    if (next.trim()) storeGiphyApiKey(next);
    onChange(next);
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData("text").trim();
    if (!pasted) return;
    e.preventDefault();
    handleChange(pasted);
  };

  const handleOpenLink = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    void openExternal(GIPHY_API_KEY_URL);
  };

  return (
    <div
      className={
        compact
          ? "space-y-2 rounded-lg bg-surface-overlay p-3"
          : "space-y-2 rounded-xl bg-surface-overlay p-4"
      }
    >
      <div className="flex items-center justify-between gap-2">
        <label
          htmlFor="giphy-api-key"
          className="text-sm font-medium text-gray-300"
        >
          Giphy API key
        </label>
        <button
          type="button"
          onClick={handleOpenLink}
          className="shrink-0 text-xs text-accent hover:underline"
        >
          Get key →
        </button>
      </div>
      <div className="relative">
        <input
          id="giphy-api-key"
          type={showKey ? "text" : "password"}
          value={value}
          onChange={(e) => handleChange(e.target.value)}
          onPaste={handlePaste}
          placeholder="Your Giphy API key"
          disabled={disabled}
          autoComplete="off"
          spellCheck={false}
          className="w-full rounded-lg bg-surface-raised px-3 py-2.5 pr-20 font-mono text-sm outline-none focus:ring-2 focus:ring-accent disabled:opacity-50"
        />
        <button
          type="button"
          onClick={() => setShowKey((v) => !v)}
          className="absolute right-2 top-1/2 -translate-y-1/2 rounded px-2 py-1 text-xs text-gray-400 hover:text-gray-200"
        >
          {showKey ? "Hide" : "Show"}
        </button>
      </div>
      <p className="text-xs text-gray-500">
        Free key at{" "}
        <button
          type="button"
          onClick={handleOpenLink}
          className="text-gray-400 hover:text-gray-300 hover:underline"
        >
          developers.giphy.com
        </button>
        . Kept on your device; while sharing it is used by the room server only
        (never shown to guests) and cleared when you turn sharing off.
      </p>
    </div>
  );
}

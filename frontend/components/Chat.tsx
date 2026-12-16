"use client";

import { useEffect, useRef, useState } from "react";

import { ChatMessageBody } from "@/components/ChatMessageBody";
import { GifPicker, type RoomGifProxy } from "@/components/GifPicker";
import { getStoredGiphyApiKey } from "@/lib/giphy";
import type { ChatMessage } from "@/types";

interface ChatProps {
  messages: ChatMessage[];
  onSend: (message: string) => void;
  disabled?: boolean;
  gifLibraryEnabled?: boolean;
  roomGifProxy?: RoomGifProxy | null;
  className?: string;
}

export function Chat({
  messages,
  onSend,
  disabled,
  gifLibraryEnabled = false,
  roomGifProxy = null,
  className,
}: ChatProps) {
  const [input, setInput] = useState("");
  const [gifOpen, setGifOpen] = useState(false);
  const [localApiKey, setLocalApiKey] = useState("");
  const messagesRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setLocalApiKey(getStoredGiphyApiKey());
  }, [gifLibraryEnabled, gifOpen]);

  useEffect(() => {
    const el = messagesRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [messages]);

  useEffect(() => {
    if (!gifLibraryEnabled) setGifOpen(false);
  }, [gifLibraryEnabled]);

  const canUseGifs =
    gifLibraryEnabled &&
    (Boolean(localApiKey.trim()) || Boolean(roomGifProxy?.roomId));

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed) return;
    onSend(trimmed);
    setInput("");
    setGifOpen(false);
  };

  const handleGifSelect = (url: string) => {
    if (disabled) return;
    onSend(url);
    setGifOpen(false);
  };

  return (
    <div
      className={`flex h-full min-h-0 flex-col overflow-hidden cyber-panel-dark ${className ?? ""}`}
    >
      <div className="cyber-panel-header">
        <h3 className="font-display text-[10px] font-bold uppercase tracking-[0.2em] text-accent-glow">
          Chat
        </h3>
      </div>

      <div ref={messagesRef} className="flex-1 space-y-3 overflow-y-auto p-4">
        {messages.length === 0 && (
          <p className="text-center text-sm text-gray-500">No messages yet</p>
        )}
        {messages.map((msg, i) =>
          msg.system ? (
            <div
              key={`${msg.timestamp}-${i}`}
              className="py-1 text-center text-xs italic text-gray-500"
            >
              {msg.message}
            </div>
          ) : (
            <div key={`${msg.timestamp}-${i}`} className="text-sm">
              <span className="font-medium text-accent">{msg.username}</span>
              <span className="ml-2 text-xs text-gray-500">
                {new Date(msg.timestamp).toLocaleTimeString()}
              </span>
              <ChatMessageBody message={msg.message} />
            </div>
          )
        )}
      </div>

      {gifLibraryEnabled && (
        <GifPicker
          open={gifOpen}
          apiKey={localApiKey}
          roomProxy={localApiKey.trim() ? null : roomGifProxy}
          onClose={() => setGifOpen(false)}
          onSelect={handleGifSelect}
        />
      )}

      <form onSubmit={handleSubmit} className="border-t border-surface-overlay p-3">
        <div className="flex gap-2">
          {gifLibraryEnabled && (
            <button
              type="button"
              onClick={() => setGifOpen((open) => !open)}
              disabled={disabled || !canUseGifs}
              title="GIF library"
              aria-label="Open GIF library"
              aria-expanded={gifOpen}
              className={`shrink-0 border border-accent/30 px-3 py-2 font-display text-[10px] font-bold uppercase tracking-wider transition-colors ${
                gifOpen
                  ? "bg-accent text-white"
                  : "bg-surface-overlay text-gray-300 hover:border-accent/60 hover:text-white"
              } disabled:opacity-40`}
            >
              GIF
            </button>
          )}
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={disabled}
            placeholder="Write a message..."
            maxLength={500}
            className="flex-1 cyber-input-dark px-3 py-2 text-sm placeholder-gray-500 outline-none"
          />
          <button
            type="submit"
            disabled={disabled || !input.trim()}
            className="border-2 border-accent/40 bg-accent px-4 py-2 font-display text-[10px] font-bold uppercase tracking-wider text-white hover:bg-accent-hover disabled:opacity-40"
          >
            Send
          </button>
        </div>
      </form>
    </div>
  );
}

"use client";

import { useEffect, useRef, useState } from "react";

import type { ChatMessage } from "@/types";

import { ChatMessageBody } from "@/components/ChatMessageBody";

interface ToastItem {
  id: string;
  message: ChatMessage;
  exiting: boolean;
}

interface FullscreenChatToastsProps {
  messages: ChatMessage[];
  enabled: boolean;
}

const VISIBLE_MS = 5000;
const FADE_MS = 300;
const MAX_VISIBLE = 4;

export function FullscreenChatToasts({ messages, enabled }: FullscreenChatToastsProps) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const seenCountRef = useRef(0);
  const wasEnabledRef = useRef(false);
  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  useEffect(() => {
    if (enabled && !wasEnabledRef.current) {
      seenCountRef.current = messages.length;
    }
    wasEnabledRef.current = enabled;

    if (!enabled) {
      setToasts([]);
      for (const timer of timersRef.current.values()) clearTimeout(timer);
      timersRef.current.clear();
    }
  }, [enabled, messages.length]);

  useEffect(() => {
    return () => {
      for (const timer of timersRef.current.values()) clearTimeout(timer);
      timersRef.current.clear();
    };
  }, []);

  useEffect(() => {
    if (!enabled || messages.length <= seenCountRef.current) return;

    const incoming = messages.slice(seenCountRef.current);
    seenCountRef.current = messages.length;

    for (const message of incoming) {
      const id = `${message.timestamp}-${message.username}-${Math.random().toString(36).slice(2, 8)}`;

      setToasts((prev) => [...prev, { id, message, exiting: false }].slice(-MAX_VISIBLE));

      const fadeTimer = setTimeout(() => {
        setToasts((prev) =>
          prev.map((toast) => (toast.id === id ? { ...toast, exiting: true } : toast))
        );
      }, VISIBLE_MS);

      const removeTimer = setTimeout(() => {
        setToasts((prev) => prev.filter((toast) => toast.id !== id));
        timersRef.current.delete(id);
      }, VISIBLE_MS + FADE_MS);

      timersRef.current.set(id, removeTimer);
      timersRef.current.set(`${id}-fade`, fadeTimer);
    }
  }, [messages, enabled]);

  if (!enabled || toasts.length === 0) return null;

  return (
    <div className="pointer-events-none absolute left-3 top-3 z-[15] flex w-[min(85vw,20rem)] flex-col gap-2 sm:left-4 sm:top-4">
      {toasts.map(({ id, message, exiting }) => (
        <div
          key={id}
          className={`rounded-lg border border-white/10 bg-black/80 px-3 py-2 shadow-lg backdrop-blur-sm transition-all duration-300 ${
            exiting ? "translate-x-[-8px] opacity-0" : "translate-x-0 opacity-100"
          }`}
        >
          {message.system ? (
            <p className="text-xs italic text-gray-300">{message.message}</p>
          ) : (
            <>
              <p className="text-xs font-semibold text-accent">{message.username}</p>
              <ChatMessageBody
                message={message.message}
                className="mt-0.5 text-sm leading-snug text-white"
                gifClassName="mt-1 max-h-24 max-w-full rounded-md object-contain"
              />
            </>
          )}
        </div>
      ))}
    </div>
  );
}

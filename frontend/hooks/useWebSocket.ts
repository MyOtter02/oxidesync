"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { buildWebSocketUrl, parseServerMessage, sendMessage } from "@/lib/websocket";
import type { ClientMessage, ServerMessage } from "@/types";

interface UseWebSocketOptions {
  roomId: string;
  code: string;
  enabled?: boolean;
  onMessage?: (message: ServerMessage) => void;
  onOpen?: () => void;
}

export function useWebSocket({
  roomId,
  code,
  enabled = true,
  onMessage,
  onOpen,
}: UseWebSocketOptions) {
  const wsRef = useRef<WebSocket | null>(null);
  const onMessageRef = useRef(onMessage);
  const onOpenRef = useRef(onOpen);
  const [connected, setConnected] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);

  onMessageRef.current = onMessage;
  onOpenRef.current = onOpen;

  const send = useCallback((message: ClientMessage) => {
    sendMessage(wsRef.current, message);
  }, []);

  useEffect(() => {
    if (!enabled || !roomId || !code) return;

    let cancelled = false;
    let reconnectTimer: ReturnType<typeof setTimeout>;

    const connect = () => {
      if (cancelled) return;

      const url = buildWebSocketUrl(roomId, code);
      const ws = new WebSocket(url);
      wsRef.current = ws;

      ws.onopen = () => {
        setConnected(true);
        setReconnecting(false);
        onOpenRef.current?.();
      };

      ws.onmessage = (event) => {
        const msg = parseServerMessage(event.data as string);
        if (msg) onMessageRef.current?.(msg);
      };

      ws.onclose = () => {
        setConnected(false);
        if (!cancelled) {
          setReconnecting(true);
          reconnectTimer = setTimeout(connect, 2000);
        }
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    connect();

    return () => {
      cancelled = true;
      clearTimeout(reconnectTimer);
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [roomId, code, enabled]);

  return { connected, reconnecting, send };
}

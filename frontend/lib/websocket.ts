import { isLocalHostname } from "@/lib/backend";
import { isNgrokHost, NGROK_SKIP_PARAM, NGROK_SKIP_VALUE } from "@/lib/ngrok";
import type { ClientMessage, ServerMessage } from "@/types";

export function buildWebSocketUrl(roomId: string, code: string): string {
  if (typeof window === "undefined") return "";

  const onLocal =
    typeof window !== "undefined" &&
    isLocalHostname(window.location.hostname);

  const explicit = process.env.NEXT_PUBLIC_WS_URL;
  if (explicit && onLocal) {
    const base = explicit.replace(/\/$/, "");
    return `${base}/ws/rooms/${roomId}?code=${encodeURIComponent(code)}`;
  }

  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  const host = window.location.host;
  const params = new URLSearchParams({ code });
  if (isNgrokHost(window.location.hostname)) {
    params.set(NGROK_SKIP_PARAM, NGROK_SKIP_VALUE);
  }
  return `${protocol}//${host}/ws/rooms/${roomId}?${params}`;
}

export function parseServerMessage(data: string): ServerMessage | null {
  try {
    return JSON.parse(data) as ServerMessage;
  } catch {
    return null;
  }
}

export function sendMessage(
  ws: WebSocket | null,
  message: ClientMessage
): void {
  if (ws?.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(message));
  }
}

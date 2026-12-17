import { buildEmbedControlPayloads } from "@/lib/embedProgress";

export type EmbedCommand = "play" | "pause" | "seek" | "skip";

/** Drive an embed without letting the user click inside it (ad-safe). */
export function sendEmbedCommand(
  iframe: HTMLIFrameElement | null,
  command: EmbedCommand,
  args: unknown[] = [],
  originHint?: string
) {
  if (!iframe?.contentWindow) return;

  const arg = typeof args[0] === "number" ? args[0] : undefined;
  const payloads = buildEmbedControlPayloads(command, arg);

  for (const payload of payloads) {
    try {
      iframe.contentWindow.postMessage(payload, "*");
    } catch {
      /* ignore */
    }
  }

  if (originHint) {
    try {
      iframe.contentWindow.postMessage(
        { type: "oxidesync:command", command, ...(arg != null ? { time: arg, delta: arg } : {}) },
        originHint
      );
    } catch {
      /* ignore */
    }
  }
}

/** Ensure common autoplay query flags for generic embeds. */
export function withAutoplay(url: string): string {
  try {
    const u = new URL(url);
    u.searchParams.set("autoplay", "1");
    u.searchParams.set("autoPlay", "true");
    return u.toString();
  } catch {
    return url;
  }
}

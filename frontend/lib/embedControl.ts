export type EmbedCommand = "play" | "pause" | "seek";

/** Drive an embed without letting the user click inside it (ad-safe). */
export function sendEmbedCommand(
  iframe: HTMLIFrameElement | null,
  command: EmbedCommand,
  args: unknown[] = [],
  originHint?: string
) {
  if (!iframe?.contentWindow) return;

  // Best-effort messages used by various HTML5 / stream embed players.
  const payloads: unknown[] = [
    { type: "stream:command", command, args },
    { method: command, value: args[0] },
    {
      event: "command",
      func: command === "seek" ? "seekTo" : `${command}Video`,
      args,
    },
    { name: command, data: args[0] },
    command,
  ];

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
        { type: "stream:command", command, args },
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

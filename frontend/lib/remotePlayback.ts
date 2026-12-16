/**
 * Browser cast routes: AirPlay (WebKit/Tauri) + Chromecast (Chrome Remote Playback /
 * Presentation API / Cast CAF when available).
 *
 * Iframe embeds cannot cast like YouTube — only a real <video> with a fetchable
 * media URL (mp4 / native HLS) works. MSE/hls.js blocks AirPlay; prefer native HLS
 * on WebKit.
 */

export type RemotePlaybackState =
  | "unsupported"
  | "unavailable"
  | "available"
  | "connecting"
  | "connected";

type VideoEl = HTMLVideoElement;

type WebKitVideo = VideoEl & {
  webkitShowPlaybackTargetPicker?: () => void;
  webkitCurrentPlaybackTargetIsWireless?: boolean;
};

type RemoteApi = {
  watchAvailability: (
    cb: (available: boolean) => void
  ) => Promise<number>;
  cancelWatchAvailability: (id: number) => Promise<void>;
  prompt: () => Promise<void>;
  state: "connecting" | "connected" | "disconnected";
  addEventListener: (type: string, listener: () => void) => void;
  removeEventListener: (type: string, listener: () => void) => void;
};

function getRemote(video: VideoEl | null | undefined): RemoteApi | null {
  if (!video) return null;
  const remote = (video as VideoEl & { remote?: RemoteApi }).remote;
  return remote ?? null;
}

export function supportsWebKitAirPlay(video?: VideoEl | null): boolean {
  if (typeof window === "undefined") return false;
  // Safari exposes this; Tauri WKWebView often does not — still has the picker.
  if ("WebKitPlaybackTargetAvailabilityEvent" in window) return true;
  const fromEl = video as WebKitVideo | null | undefined;
  if (typeof fromEl?.webkitShowPlaybackTargetPicker === "function") return true;
  const proto = HTMLVideoElement?.prototype as WebKitVideo | undefined;
  if (typeof proto?.webkitShowPlaybackTargetPicker === "function") return true;
  // Desktop Oxidesync is WKWebView on macOS — treat as AirPlay-capable.
  if ("__TAURI_INTERNALS__" in window) return true;
  if (/AppleWebKit/i.test(navigator.userAgent) && !/Chrome|Chromium|Edg\//i.test(navigator.userAgent)) {
    return true;
  }
  return false;
}

export function supportsRemotePlaybackApi(video?: VideoEl | null): boolean {
  const remote = getRemote(video ?? null);
  return Boolean(remote && typeof remote.prompt === "function");
}

export function supportsPresentationCast(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof (window as unknown as { PresentationRequest?: unknown })
      .PresentationRequest === "function"
  );
}

/** True when any cast route exists on this runtime (button may still wait for devices). */
export function canAttemptRemotePlayback(video?: VideoEl | null): boolean {
  return (
    supportsWebKitAirPlay(video) ||
    supportsRemotePlaybackApi(video) ||
    supportsPresentationCast()
  );
}

export function isWirelessPlayback(video: VideoEl | null | undefined): boolean {
  if (!video) return false;
  const wk = video as WebKitVideo;
  if (wk.webkitCurrentPlaybackTargetIsWireless) return true;
  const remote = getRemote(video);
  return remote?.state === "connected" || remote?.state === "connecting";
}

export function readRemoteState(video: VideoEl | null | undefined): RemotePlaybackState {
  if (!video || !canAttemptRemotePlayback(video)) return "unsupported";
  const remote = getRemote(video);
  if (remote?.state === "connected") return "connected";
  if (remote?.state === "connecting") return "connecting";
  const wk = video as WebKitVideo;
  if (wk.webkitCurrentPlaybackTargetIsWireless) return "connected";
  return "unavailable";
}

/** Rewrite loopback hosts so Chromecast (on the LAN) can fetch the stream. */
export function toLanReachableMediaUrl(
  url: string,
  lanOrigin?: string | null
): string {
  const raw = url.trim();
  if (!raw) return raw;
  try {
    const abs = new URL(raw, typeof window !== "undefined" ? window.location.href : undefined);
    const loopback =
      abs.hostname === "127.0.0.1" ||
      abs.hostname === "localhost" ||
      abs.hostname === "[::1]";
    if (!loopback || !lanOrigin) return abs.toString();
    const lan = new URL(lanOrigin);
    abs.protocol = lan.protocol;
    abs.hostname = lan.hostname;
    if (lan.port) abs.port = lan.port;
    return abs.toString();
  } catch {
    return raw;
  }
}

/**
 * Open the system cast picker (AirPlay / Chromecast / remote playback).
 * Must run from a user gesture.
 */
export async function promptRemotePlayback(
  video: VideoEl,
  mediaUrl?: string | null,
  lanOrigin?: string | null
): Promise<void> {
  const raw = (mediaUrl || video.currentSrc || video.src || "").trim();
  const url = toLanReachableMediaUrl(raw, lanOrigin);
  if (url && !video.currentSrc && !video.src) {
    try {
      video.src = url;
    } catch {
      /* ignore */
    }
  }

  // Prefer WebKit AirPlay picker in Tauri / Safari — most reliable on Mac.
  const wk = video as WebKitVideo;
  const showPicker =
    typeof wk.webkitShowPlaybackTargetPicker === "function"
      ? wk.webkitShowPlaybackTargetPicker.bind(wk)
      : typeof (HTMLVideoElement.prototype as WebKitVideo)
            .webkitShowPlaybackTargetPicker === "function"
        ? (
            HTMLVideoElement.prototype as WebKitVideo
          ).webkitShowPlaybackTargetPicker!.bind(video)
        : null;
  if (showPicker) {
    showPicker();
    return;
  }

  const remote = getRemote(video);
  if (remote && typeof remote.prompt === "function") {
    await remote.prompt();
    return;
  }
  if (url && supportsPresentationCast()) {
    type PresentationRequestCtor = new (urls: string[]) => {
      start: () => Promise<unknown>;
    };
    const PresentationRequestCtor = (
      window as unknown as { PresentationRequest: PresentationRequestCtor }
    ).PresentationRequest;
    const request = new PresentationRequestCtor([url]);
    await request.start();
    return;
  }

  throw new Error(
    "Cast is not available in this window. AirPlay works in the Mac app; Chromecast works in Chrome when the stream URL is reachable on your Wi‑Fi."
  );
}

export type AvailabilityHandle = {
  stop: () => void;
};

/**
 * Watch whether a remote device is available. Calls `onChange(true)` when casting
 * is possible. Always shows the button on WebKit if the AirPlay API exists
 * (availability events can be flaky in WKWebView).
 */
export function watchRemoteAvailability(
  video: VideoEl,
  onChange: (available: boolean) => void
): AvailabilityHandle {
  let stopped = false;
  let callbackId: number | null = null;
  const remote = getRemote(video);

  const safe = (available: boolean) => {
    if (!stopped) onChange(available);
  };

  // Optimistic: WebKit can cast even before the first availability event.
  if (supportsWebKitAirPlay(video)) safe(true);

  if (remote && typeof remote.watchAvailability === "function") {
    void remote
      .watchAvailability((available) => safe(available))
      .then((id) => {
        callbackId = id;
      })
      .catch(() => {
        // Some agents cannot watch continuously — keep optimistic WebKit, else show.
        if (!supportsWebKitAirPlay(video)) safe(true);
      });
  }

  const onWebKitAvail = (event: Event) => {
    const availability = (event as Event & { availability?: string })
      .availability;
    if (availability === "available") safe(true);
    if (availability === "not-available") safe(false);
  };

  if (supportsWebKitAirPlay(video)) {
    video.addEventListener(
      "webkitplaybacktargetavailabilitychanged",
      onWebKitAvail
    );
  }

  return {
    stop: () => {
      stopped = true;
      if (supportsWebKitAirPlay(video)) {
        video.removeEventListener(
          "webkitplaybacktargetavailabilitychanged",
          onWebKitAvail
        );
      }
      if (remote && callbackId != null) {
        void remote.cancelWatchAvailability(callbackId).catch(() => undefined);
      }
    },
  };
}

export interface EmbedPlayerHandle {
  play: () => void;
  pause: () => void;
  seek: (time: number) => void;
  setVolume: (volume: number) => void;
  setMuted: (muted: boolean) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  getVolume: () => number;
  getMuted: () => boolean;
  isReady: () => boolean;
  isPlaying?: () => boolean;
  setPlaybackEventsSuppressed?: (suppressed: boolean) => void;
  /** Load embed at time; optional bootstrap play forces YouTube to buffer before sync. */
  prepareAtTime?: (time: number, playing: boolean, bootstrap?: boolean) => void;
  /** After user gesture — load YouTube at host time (more reliable than seek). */
  syncAfterUserGesture?: (time: number, playing: boolean) => void;
}

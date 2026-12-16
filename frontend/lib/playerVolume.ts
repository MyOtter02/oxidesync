import { getBrowserStorage } from "@/lib/browserStorage";

const STORAGE_KEY = "watchparty_player_volume";
const LEGACY_KEY = "watchparty_volume";

export interface PlayerVolumeState {
  volume: number;
  muted: boolean;
}

function clampVolume(value: number): number {
  return Math.max(0, Math.min(1, value));
}

export function loadPlayerVolume(): PlayerVolumeState {
  const storage = getBrowserStorage();
  if (!storage) {
    return { volume: 1, muted: false };
  }

  const json = storage.getItem(STORAGE_KEY);
  if (json) {
    try {
      const parsed = JSON.parse(json) as Partial<PlayerVolumeState>;
      if (typeof parsed.volume === "number") {
        return {
          volume: clampVolume(parsed.volume),
          muted: !!parsed.muted,
        };
      }
    } catch {
      /* fall through */
    }
  }

  const legacy = storage.getItem(LEGACY_KEY);
  if (legacy) {
    const volume = parseFloat(legacy);
    if (Number.isFinite(volume)) {
      return { volume: clampVolume(volume), muted: false };
    }
  }

  return { volume: 1, muted: false };
}

export function savePlayerVolume(volume: number, muted: boolean) {
  const storage = getBrowserStorage();
  if (!storage) return;
  storage.setItem(
    STORAGE_KEY,
    JSON.stringify({ volume: clampVolume(volume), muted })
  );
}

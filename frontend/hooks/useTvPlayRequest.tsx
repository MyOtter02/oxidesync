"use client";

import { useCallback, useRef, useState } from "react";

import { SoloTvTargetPicker } from "@/components/solo/SoloTvTargetPicker";
import type { CatalogMediaType } from "@/lib/catalog";
import {
  resolvePlayTvTarget,
  setPreferredTvId,
  type HomeTv,
} from "@/lib/homeTvs";
import {
  isPlayOnTvError,
  playOnTv,
  PlayOnTvError,
  type PlayOnTvMeta,
  type PlayOnTvResult,
} from "@/lib/tvPlay";

type PendingPlay = {
  media: CatalogMediaType;
  id: number;
  season: number;
  episode: number;
  resumeSeconds?: number;
  meta?: PlayOnTvMeta;
  resolve: (value: PlayOnTvResult) => void;
  reject: (reason?: unknown) => void;
};

/**
 * Play on TV. One paired TV sends immediately; several always open a picker
 * (home TV list is device-wide and shared by every profile).
 */
export function useTvPlayRequest() {
  const [pickerDevices, setPickerDevices] = useState<HomeTv[]>([]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const pendingRef = useRef<PendingPlay | null>(null);
  const onTargetChosenRef = useRef<(() => void) | undefined>(undefined);

  const closePicker = useCallback(() => {
    const pending = pendingRef.current;
    pendingRef.current = null;
    onTargetChosenRef.current = undefined;
    setPickerOpen(false);
    setPickerDevices([]);
    if (pending) {
      pending.reject(new PlayOnTvError("Cancelled", "play_failed"));
    }
  }, []);

  const runPlay = useCallback(
    async (
      media: CatalogMediaType,
      id: number,
      season: number,
      episode: number,
      resumeSeconds: number | undefined,
      meta: PlayOnTvMeta | undefined,
      deviceId: string
    ) =>
      playOnTv(media, id, season, episode, resumeSeconds, {
        ...meta,
        device: deviceId,
      }),
    []
  );

  const requestPlay = useCallback(
    async (
      media: CatalogMediaType,
      id: number,
      season = 1,
      episode = 1,
      resumeSeconds?: number,
      meta?: PlayOnTvMeta,
      options?: { onTargetChosen?: () => void }
    ): Promise<PlayOnTvResult> => {
      onTargetChosenRef.current = options?.onTargetChosen;
      const target = await resolvePlayTvTarget(meta?.device);
      if (target.kind === "none") {
        onTargetChosenRef.current = undefined;
        const lower = target.message.toLowerCase();
        const issue =
          lower.includes("no tv") || lower.includes("paired")
            ? "not_paired"
            : lower.includes("offline")
              ? "tv_off"
              : "play_failed";
        throw new PlayOnTvError(target.message, issue);
      }
      if (target.kind === "device") {
        onTargetChosenRef.current?.();
        onTargetChosenRef.current = undefined;
        return runPlay(
          media,
          id,
          season,
          episode,
          resumeSeconds,
          meta,
          target.device.id
        );
      }

      return new Promise<PlayOnTvResult>((resolve, reject) => {
        pendingRef.current = {
          media,
          id,
          season,
          episode,
          resumeSeconds,
          meta,
          resolve,
          reject,
        };
        setPickerDevices(target.devices);
        setPickerOpen(true);
      });
    },
    [runPlay]
  );

  const onSelectDevice = useCallback(
    (deviceId: string) => {
      const pending = pendingRef.current;
      pendingRef.current = null;
      // Close the picker immediately so it never sits over a still-playing desktop player.
      setPickerOpen(false);
      setPickerDevices([]);
      if (!pending) return;
      // Remember choice device-wide so every profile sees the same My TV.
      setPreferredTvId(deviceId);
      onTargetChosenRef.current?.();
      onTargetChosenRef.current = undefined;
      void runPlay(
        pending.media,
        pending.id,
        pending.season,
        pending.episode,
        pending.resumeSeconds,
        pending.meta,
        deviceId
      )
        .then(pending.resolve)
        .catch(pending.reject);
    },
    [runPlay]
  );

  const picker = (
    <SoloTvTargetPicker
      open={pickerOpen}
      devices={pickerDevices}
      onClose={closePicker}
      onSelect={onSelectDevice}
    />
  );

  return { requestPlay, picker, isPlayOnTvError };
}

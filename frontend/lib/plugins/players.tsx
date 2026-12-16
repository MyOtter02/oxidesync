"use client";

import type { ForwardRefExoticComponent, RefAttributes } from "react";

import type { EmbedPlayerHandle } from "@/lib/embedPlayer";

/** Props every sync-capable stream plugin player must accept. */
export interface StreamPluginPlayerProps {
  embedUrl: string;
  lastServer?: string | null;
  volume: number;
  muted: boolean;
  mutePlaybackEvents?: boolean;
  interactive?: boolean;
  autoplay?: boolean;
  onPlay: () => void;
  onPause: () => void;
  onSeeked: () => void;
  onTimeUpdate?: (currentTime: number, duration: number) => void;
  onEnded?: () => void;
  onError?: (error: string) => void;
  /** Fired when the embed reports which stream source / file it picked. */
  onSourceUsed?: (info: {
    source?: string;
    sourceId?: string;
  }) => void;
}

export type StreamPluginPlayerComponent = ForwardRefExoticComponent<
  StreamPluginPlayerProps & RefAttributes<EmbedPlayerHandle>
>;

const players = new Map<string, StreamPluginPlayerComponent>();

/** Builtin plugins register a custom sync player here (optional). */
export function registerStreamPluginPlayer(
  pluginId: string,
  component: StreamPluginPlayerComponent
): void {
  players.set(pluginId, component);
}

export function getStreamPluginPlayer(
  pluginId: string | null | undefined
): StreamPluginPlayerComponent | null {
  if (!pluginId) return null;
  return players.get(pluginId) ?? null;
}

export function hasStreamPluginPlayer(pluginId: string | null | undefined): boolean {
  return !!getStreamPluginPlayer(pluginId);
}

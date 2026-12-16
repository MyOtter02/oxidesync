"use client";

import { useEffect, useState } from "react";

import {
  bootPluginHost,
  canUsePartyShareSurface,
  canUsePlaySurface,
  canUseTvProxySurface,
  getActiveStreamPlugin,
  getActiveStreamPluginId,
  getPluginHostSnapshot,
  hasPluginSurface,
  hasStreamCapability,
  subscribePluginHost,
  type PluginHostSnapshot,
  type PluginSurfaceId,
  type StreamCapability,
  type StreamPlugin,
} from "@/lib/plugins";

export function usePluginHost(): PluginHostSnapshot {
  const [snap, setSnap] = useState<PluginHostSnapshot>(() =>
    typeof window === "undefined"
      ? { installed: [], activeStreamPluginId: null }
      : getPluginHostSnapshot()
  );

  useEffect(() => {
    const sync = () => setSnap(getPluginHostSnapshot());
    sync();
    return subscribePluginHost(sync);
  }, []);

  return snap;
}

export function useActiveStreamPlugin(): StreamPlugin | null {
  const [plugin, setPlugin] = useState<StreamPlugin | null>(null);

  useEffect(() => {
    const sync = () => setPlugin(getActiveStreamPlugin());
    sync();
    void bootPluginHost().then(sync);
    return subscribePluginHost(sync);
  }, []);

  return plugin;
}

export function useStreamCapability(cap: StreamCapability): boolean {
  const [ok, setOk] = useState(false);

  useEffect(() => {
    const sync = () => setOk(hasStreamCapability(cap));
    sync();
    void bootPluginHost().then(sync);
    return subscribePluginHost(sync);
  }, [cap]);

  return ok;
}

export function useHasStreamPlayback(): boolean {
  return useStreamCapability("play");
}

export function usePluginSurface(surfaceId: PluginSurfaceId): boolean {
  const [ok, setOk] = useState(false);

  useEffect(() => {
    const sync = () => setOk(hasPluginSurface(surfaceId));
    sync();
    void bootPluginHost().then(sync);
    return subscribePluginHost(sync);
  }, [surfaceId]);

  return ok;
}

export function usePlaySurface(): boolean {
  const [ok, setOk] = useState(false);
  useEffect(() => {
    const sync = () => setOk(canUsePlaySurface());
    sync();
    void bootPluginHost().then(sync);
    return subscribePluginHost(sync);
  }, []);
  return ok;
}

export function useTvProxySurface(): boolean {
  const [ok, setOk] = useState(false);
  useEffect(() => {
    const sync = () => setOk(canUseTvProxySurface());
    sync();
    void bootPluginHost().then(sync);
    return subscribePluginHost(sync);
  }, []);
  return ok;
}

export function usePartyShareSurface(): boolean {
  const [ok, setOk] = useState(false);
  useEffect(() => {
    const sync = () => setOk(canUsePartyShareSurface());
    sync();
    void bootPluginHost().then(sync);
    return subscribePluginHost(sync);
  }, []);
  return ok;
}

export function useActiveStreamPluginId(): string | null {
  const [id, setId] = useState<string | null>(null);

  useEffect(() => {
    const sync = () => setId(getActiveStreamPluginId());
    sync();
    return subscribePluginHost(sync);
  }, []);

  return id;
}

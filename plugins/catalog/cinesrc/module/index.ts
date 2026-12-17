"use client";

import type { StreamPlugin, StreamPluginManifest } from "@/lib/plugins/types";
import { registerStreamPluginPlayer } from "@/lib/plugins/players";

import {
  embedFromTmdb,
  embedTitle,
  isEmbedUrl,
  parseInput as parseHostInput,
} from "./embed";
import { CineSrcPlayer } from "./Player";
import {
  cyclePreferredServer,
  getPreferredServer,
  listPreferredServers,
  serverLabel,
  setPreferredServer,
  subscribeServer,
} from "./servers";

export const PLUGIN_ID = "cinesrc";

registerStreamPluginPlayer(PLUGIN_ID, CineSrcPlayer);

export const manifest: StreamPluginManifest = {
  id: PLUGIN_ID,
  name: "CineSrc",
  version: "1.0.0",
  description:
    "Community plugin: optional CineSrc embeds for Play, TV proxy, and watch-room catalog.",
  author: "MyOtter02",
  icon: "/plugins/cinesrc.png",
  headerBg: "/plugins/cinesrc-header.png",
  homepage: "https://cinesrc.st",
  repository:
    "https://github.com/MyOtter02/oxidesync/tree/main/plugins/catalog/cinesrc",
  license: "MIT",
  capabilities: ["play", "tv-proxy", "party-share", "series-next"],
  builtin: true,
};

export const plugin: StreamPlugin = {
  manifest,
  async resolvePlay(title, options) {
    const url = embedFromTmdb(
      title.media,
      title.id,
      title.season ?? 1,
      title.episode ?? 1,
      {
        lastServer: options?.lastServer ?? getPreferredServer(),
        prioritizeLastServer: true,
        autoplay: options?.autoplay,
        controlsEnabled: options?.controlsEnabled,
      }
    );
    return {
      kind: "embed",
      url,
      providerId: PLUGIN_ID,
      title: title.title || embedTitle(url),
    };
  },
  parseInput(input) {
    const url = parseHostInput(input);
    if (!url) return null;
    return {
      kind: "embed",
      url,
      providerId: PLUGIN_ID,
      title: embedTitle(url),
    };
  },
  isEmbedUrl,
  getPreferredServer,
  setPreferredServer,
  listPreferredServers,
  cyclePreferredServer,
  subscribePreferredServer: subscribeServer,
  formatServerLabel: serverLabel,
  parseSeriesPlaying(embedUrl, filename) {
    if (!isEmbedUrl(embedUrl)) return null;
    const tvMatch = embedUrl.match(/\/embed\/tv\/(\d+)/i);
    if (!tvMatch) return null;
    const seriesId = Number(tvMatch[1]);
    if (!Number.isFinite(seriesId) || seriesId <= 0) return null;

    let season = 1;
    let episode = 1;
    try {
      const parsed = new URL(embedUrl);
      const s = Number(
        parsed.searchParams.get("s") || parsed.searchParams.get("season") || "1"
      );
      const e = Number(
        parsed.searchParams.get("e") ||
          parsed.searchParams.get("episode") ||
          "1"
      );
      if (Number.isFinite(s) && s > 0) season = Math.floor(s);
      if (Number.isFinite(e) && e > 0) episode = Math.floor(e);
    } catch {
      /* keep defaults */
    }

    const fromLabel = filename?.match(/S(\d+)\s*E(\d+)/i);
    if (fromLabel) {
      const ls = Number(fromLabel[1]);
      const le = Number(fromLabel[2]);
      if (Number.isFinite(ls) && ls > 0) season = Math.floor(ls);
      if (Number.isFinite(le) && le > 0) episode = Math.floor(le);
    }

    const showTitle =
      (filename || "")
        .replace(/\s*[·•\-–—]\s*S\d+\s*E\d+\s*$/i, "")
        .replace(/\s+S\d+\s*E\d+\s*$/i, "")
        .trim() || `Series ${seriesId}`;

    return { seriesId, season, episode, showTitle };
  },
  resolveNextEpisode(playing) {
    const url = embedFromTmdb(
      "tv",
      playing.seriesId,
      playing.season,
      playing.episode,
      {
        autoplay: false,
        controlsEnabled: false,
      }
    );
    return {
      kind: "embed",
      url,
      providerId: PLUGIN_ID,
      title: `${playing.showTitle} · S${playing.season}E${playing.episode}`,
    };
  },
};

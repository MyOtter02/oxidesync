import { getStoredNgrokToken } from "@/components/NgrokSetup";
import { createRoom, setVideoUrl, shareUrl as buildShareUrl } from "@/lib/api";
import type { CatalogMediaType } from "@/lib/catalog";
import {
  getActiveStreamPlugin,
  hasStreamCapability,
} from "@/lib/plugins";
import type { CreateRoomResponse } from "@/types";

export class PartyNeedsNgrokError extends Error {
  constructor() {
    super("Add your ngrok authtoken to share a party");
    this.name = "PartyNeedsNgrokError";
  }
}

export class PartyNeedsStreamPluginError extends Error {
  constructor() {
    super("Catalog sharing is not available");
    this.name = "PartyNeedsStreamPluginError";
  }
}

export interface StartTitlePartyInput {
  media: CatalogMediaType;
  id: number;
  title: string;
  season?: number;
  episode?: number;
  /** Optional override; defaults to the stored ngrok authtoken. */
  ngrokToken?: string;
  /** Display name for queue / chat attribution. */
  username?: string;
}

export interface TitlePartyRoom {
  roomId: string;
  joinCode: string;
  hostKey: string;
  shareUrl: string | null;
  publicUrl: string | null;
  tunnelError: string | null;
  titleLabel: string;
}

/** Create a sync party for this catalog title (does not navigate). */
export async function startTitleParty(
  input: StartTitlePartyInput
): Promise<TitlePartyRoom> {
  if (!hasStreamCapability("party-share")) {
    throw new PartyNeedsStreamPluginError();
  }
  const plugin = getActiveStreamPlugin();
  if (!plugin) throw new PartyNeedsStreamPluginError();

  const token = (input.ngrokToken ?? getStoredNgrokToken()).trim();
  if (!token) throw new PartyNeedsNgrokError();

  const season = input.season ?? 1;
  const episode = input.episode ?? 1;
  const source = await plugin.resolvePlay(
    {
      media: input.media,
      id: input.id,
      season,
      episode,
      title: input.title,
    },
    {
      lastServer: plugin.getPreferredServer?.() ?? null,
      autoplay: false,
      controlsEnabled: false,
    }
  );
  if (!source?.url) {
    throw new Error("Could not resolve this title");
  }

  const room: CreateRoomResponse = await createRoom(token);
  sessionStorage.setItem(`host_key_${room.room_id}`, room.host_key);
  if (room.share_url) {
    sessionStorage.setItem(`share_url_${room.room_id}`, room.share_url);
  }
  if (room.tunnel_error) {
    sessionStorage.setItem(`tunnel_error_${room.room_id}`, room.tunnel_error);
  }

  const epLabel =
    input.media === "tv" ? ` · S${season}E${episode}` : "";
  const titleLabel = `${input.title}${epLabel}`;
  await setVideoUrl(
    room.room_id,
    room.join_code,
    source.url,
    titleLabel,
    false,
    true,
    room.host_key,
    [],
    input.username?.trim() || undefined
  );

  const shareUrl =
    room.share_url ||
    (room.public_url
      ? buildShareUrl(room.public_url, room.room_id, room.join_code)
      : null);

  return {
    roomId: room.room_id,
    joinCode: room.join_code,
    hostKey: room.host_key,
    shareUrl,
    publicUrl: room.public_url,
    tunnelError: room.tunnel_error,
    titleLabel,
  };
}

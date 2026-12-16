import { setVideoUrl } from "@/lib/api";
import type { CatalogMediaType } from "@/lib/catalog";
import {
  getPreferredPlayPluginForTitle,
  hasStreamCapability,
  resolveActivePlay,
  type PlayContentKind,
} from "@/lib/plugins";
import {
  getPartyPickSession,
  type PartyPickSession,
} from "@/lib/partyRoomSession";
import { storePartyPlayMeta } from "@/lib/partyPlayMeta";

export interface AddTitleToPartyQueueInput {
  media: CatalogMediaType;
  id: number;
  title: string;
  season?: number;
  episode?: number;
  contentKind?: PlayContentKind;
  genres?: { id?: number; name: string }[];
  originalLanguage?: string | null;
  session?: PartyPickSession | null;
}

export interface AddTitleToPartyQueueResult {
  queued: boolean;
  queuePosition?: number;
  filename: string;
}

/** Add (or start) a catalog title in the active party room. */
export async function addTitleToPartyQueue(
  input: AddTitleToPartyQueueInput
): Promise<AddTitleToPartyQueueResult> {
  if (!hasStreamCapability("party-share")) {
    throw new Error("Catalog sharing is not available");
  }

  const session = input.session ?? getPartyPickSession();
  if (!session) throw new Error("No active party room");

  const season = input.season ?? 1;
  const episode = input.episode ?? 1;
  const titleRef = {
    media: input.media,
    id: input.id,
    season,
    episode,
    title: input.title,
    contentKind: input.contentKind,
    genres: input.genres,
    originalLanguage: input.originalLanguage,
  };
  const preferred = getPreferredPlayPluginForTitle(titleRef);
  const source = await resolveActivePlay(titleRef, {
    lastServer: preferred?.getPreferredServer?.() ?? null,
    autoplay: false,
    controlsEnabled: false,
  });
  if (!source?.url) {
    throw new Error("Could not resolve this title");
  }

  const epLabel = input.media === "tv" ? ` · S${season}E${episode}` : "";
  const label = `${input.title}${epLabel}`;

  const result = await setVideoUrl(
    session.roomId,
    session.code,
    source.url,
    label,
    false,
    true,
    session.hostKey,
    [],
    session.username
  );

  storePartyPlayMeta(session.roomId, {
    media: input.media,
    id: input.id,
    season,
    episode,
    contentKind: input.contentKind,
    title: input.title,
    providerId: source.providerId,
  });

  return {
    queued: Boolean(result.queued),
    queuePosition: result.queue_position,
    filename: result.filename || label,
  };
}

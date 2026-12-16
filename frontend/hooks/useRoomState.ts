"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { getRoomInfo, shareUrl as buildShareUrl } from "@/lib/api";
import { withNgrokSkip } from "@/lib/ngrok";
import {
  loadStoredVideoQualities,
  storeVideoQualities,
} from "@/lib/videoQualities";
import { formatRoomMembersMessage } from "@/lib/chat";
import { normalizeServerMessage } from "@/lib/normalizeServerMessage";
import type { ChatMessage, QueueItem, RoomMember, ServerMessage, VideoQualityOption } from "@/types";

interface UseRoomStateOptions {
  roomId: string;
  code: string;
}

export function useRoomState({ roomId, code }: UseRoomStateOptions) {
  const [clientId, setClientId] = useState<string | null>(null);
  const [isHost, setIsHost] = useState(false);
  const [memberCount, setMemberCount] = useState(0);
  const [members, setMembers] = useState<RoomMember[]>([]);
  const [wasKicked, setWasKicked] = useState(false);
  const [wasRoomClosed, setWasRoomClosed] = useState(false);
  const [hasVideo, setHasVideo] = useState(false);
  const [videoFilename, setVideoFilename] = useState<string | null>(null);
  const [videoIsHls, setVideoIsHls] = useState(false);
  const [videoHlsUrl, setVideoHlsUrl] = useState<string | null>(null);
  const [videoIsEmbed, setVideoIsEmbed] = useState(false);
  const [videoEmbedUrl, setVideoEmbedUrl] = useState<string | null>(null);
  const [videoQualities, setVideoQualitiesState] = useState<VideoQualityOption[]>(
    () => loadStoredVideoQualities(roomId)
  );

  const setVideoQualities = useCallback(
    (qualities: VideoQualityOption[]) => {
      setVideoQualitiesState(qualities);
      storeVideoQualities(roomId, qualities);
    },
    [roomId]
  );
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [joined, setJoined] = useState(false);
  const [guestControlsEnabled, setGuestControlsEnabled] = useState(true);
  const [fullscreenChatToasts, setFullscreenChatToasts] = useState(true);
  const [guestVideoControlEnabled, setGuestVideoControlEnabled] = useState(false);
  const [fileUploadEnabled, setFileUploadEnabled] = useState(false);
  const [gifLibraryEnabled, setGifLibraryEnabled] = useState(false);
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const myUsernameRef = useRef<string | null>(null);
  const joinedRef = useRef(false);
  const hasVideoRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [shareUrl, setShareUrl] = useState<string | null>(() => {
    if (typeof sessionStorage === "undefined") return null;
    const stored = sessionStorage.getItem(`share_url_${roomId}`);
    return stored ? withNgrokSkip(stored) : null;
  });

  useEffect(() => {
    joinedRef.current = false;
    hasVideoRef.current = false;
  }, [roomId, code]);

  hasVideoRef.current = hasVideo;

  useEffect(() => {
    getRoomInfo(roomId, code)
      .then((info) => {
        const keepLocalVideo = joinedRef.current && hasVideoRef.current;
        if (!keepLocalVideo) {
          setHasVideo(info.has_video);
          setVideoFilename(info.video_filename);
          setVideoIsHls(info.video_is_hls);
          setVideoHlsUrl(info.video_hls_url);
          setVideoIsEmbed(info.video_is_embed);
          setVideoEmbedUrl(info.video_embed_url);
          setVideoQualitiesState((prev) => {
            const fromApi = info.video_qualities ?? [];
            if (fromApi.length > 0) {
              storeVideoQualities(roomId, fromApi);
              return fromApi;
            }
            if (prev.length > 0) return prev;
            return loadStoredVideoQualities(roomId);
          });
        }
        setMemberCount(info.member_count);
        setQueue(info.queue ?? []);
        // Avoid stale REST data overwriting live WebSocket room settings.
        if (!joinedRef.current) {
          setGuestControlsEnabled(info.guest_controls_enabled);
          setFullscreenChatToasts(info.fullscreen_chat_toasts_enabled);
          setGuestVideoControlEnabled(info.guest_video_control_enabled);
          setFileUploadEnabled(info.file_upload_enabled ?? false);
          setGifLibraryEnabled(info.gif_library_enabled ?? false);
        }
        if (info.public_url) {
          setShareUrl(buildShareUrl(info.public_url, roomId, code));
        }
      })
      .catch((e: Error) => setError(normalizeServerMessage(e.message)));
  }, [roomId, code]);

  const applyVideoFromServer = useCallback(
    (
      filename: string,
      isHls: boolean,
      hlsUrl: string | null,
      isEmbed: boolean,
      embedUrl: string | null,
      qualities: VideoQualityOption[]
    ) => {
      setHasVideo(true);
      setVideoFilename(filename);
      setVideoIsHls(isHls);
      setVideoHlsUrl(hlsUrl);
      setVideoIsEmbed(isEmbed);
      setVideoEmbedUrl(embedUrl);
      setVideoQualitiesState((prev) => {
        if (qualities.length > 0) {
          storeVideoQualities(roomId, qualities);
          return qualities;
        }
        return prev;
      });
    },
    [roomId]
  );

  const handleServerMessage = useCallback(
    (msg: ServerMessage) => {
      switch (msg.type) {
        case "joined":
          joinedRef.current = true;
          setClientId(msg.client_id);
          myUsernameRef.current = msg.username;
          setIsHost(msg.is_host);
          setMemberCount(msg.member_count);
          setMembers(Array.isArray(msg.members) ? msg.members : []);
          setGuestControlsEnabled(msg.guest_controls_enabled);
          setFullscreenChatToasts(msg.fullscreen_chat_toasts_enabled);
          setGuestVideoControlEnabled(msg.guest_video_control_enabled);
          setFileUploadEnabled(msg.file_upload_enabled ?? false);
          setGifLibraryEnabled(msg.gif_library_enabled ?? false);
          setJoined(true);
          setChatMessages((prev) => [
            ...prev,
            {
              username: "Watch Party",
              message: formatRoomMembersMessage(
                Array.isArray(msg.members) ? msg.members : []
              ),
              timestamp: new Date().toISOString(),
              system: true,
            },
          ]);
          break;
        case "member_count":
          setMemberCount(msg.count);
          break;
        case "members":
          setMembers(msg.members);
          setMemberCount(msg.members.length);
          break;
        case "kicked":
          setWasKicked(true);
          setError(normalizeServerMessage(msg.message));
          break;
        case "room_closed":
          setWasRoomClosed(true);
          setError(normalizeServerMessage(msg.message));
          break;
        case "room_settings":
          setGuestControlsEnabled(msg.guest_controls_enabled);
          setFullscreenChatToasts(msg.fullscreen_chat_toasts_enabled);
          setGuestVideoControlEnabled(msg.guest_video_control_enabled);
          setFileUploadEnabled(msg.file_upload_enabled ?? false);
          setGifLibraryEnabled(msg.gif_library_enabled ?? false);
          break;
        case "chat": {
          const me = myUsernameRef.current;
          const normalizedMessage = normalizeServerMessage(msg.message);
          if (
            msg.system &&
            me &&
            (normalizedMessage === `${me} joined` ||
              normalizedMessage === `${me} left the room`)
          ) {
            break;
          }
          setChatMessages((prev) => [
            ...prev,
            {
              username: msg.username,
              message: normalizedMessage,
              timestamp: msg.timestamp,
              system: msg.system,
            },
          ]);
          break;
        }
        case "error":
          setError(normalizeServerMessage(msg.message));
          break;
        case "video_changed":
          applyVideoFromServer(
            msg.filename,
            msg.is_hls,
            msg.hls_url,
            msg.is_embed,
            msg.embed_url,
            msg.qualities
          );
          break;
        case "queue_updated":
          setQueue(msg.queue);
          break;
      }
    },
    [applyVideoFromServer]
  );

  const addChatMessage = useCallback((msg: ChatMessage) => {
    setChatMessages((prev) => [...prev, msg]);
  }, []);

  return {
    clientId,
    isHost,
    memberCount,
    members,
    wasKicked,
    wasRoomClosed,
    hasVideo,
    videoFilename,
    setHasVideo,
    setVideoFilename,
    setVideoIsHls,
    setVideoHlsUrl,
    setVideoIsEmbed,
    setVideoEmbedUrl,
    videoIsHls,
    videoHlsUrl,
    videoIsEmbed,
    videoEmbedUrl,
    videoQualities,
    setVideoQualities,
    chatMessages,
    joined,
    guestControlsEnabled,
    setGuestControlsEnabled,
    fullscreenChatToasts,
    setFullscreenChatToasts,
    guestVideoControlEnabled,
    setGuestVideoControlEnabled,
    fileUploadEnabled,
    setFileUploadEnabled,
    gifLibraryEnabled,
    setGifLibraryEnabled,
    queue,
    setQueue,
    error,
    shareUrl,
    handleServerMessage,
    applyVideoFromServer,
    addChatMessage,
  };
}

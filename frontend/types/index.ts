/** WebSocket protocol — client → server */
export type ClientMessage =
  | {
      type: "join";
      code: string;
      host_key?: string;
      username: string;
      device_id?: string;
    }
  | { type: "play"; time: number }
  | { type: "pause"; time: number }
  | { type: "seek"; time: number }
  | { type: "state"; time: number; playing: boolean }
  | { type: "chat"; message: string }
  | {
      type: "update_settings";
      host_key: string;
      guest_controls_enabled: boolean;
      fullscreen_chat_toasts_enabled: boolean;
      guest_video_control_enabled: boolean;
      file_upload_enabled: boolean;
      gif_library_enabled: boolean;
      giphy_api_key?: string;
    }
  | { type: "kick"; host_key: string; client_id: string }
  | { type: "sync_report"; drift_ms: number };

/** WebSocket protocol — server → client */
export type ServerMessage =
  | {
      type: "joined";
      client_id: string;
      username: string;
      is_host: boolean;
      room_id: string;
      playback: PlaybackState;
      member_count: number;
      members: RoomMember[];
      guest_controls_enabled: boolean;
      fullscreen_chat_toasts_enabled: boolean;
      guest_video_control_enabled: boolean;
      file_upload_enabled: boolean;
      gif_library_enabled: boolean;
    }
  | { type: "play"; time: number }
  | { type: "pause"; time: number }
  | { type: "seek"; time: number }
  | { type: "state"; time: number; playing: boolean }
  | {
      type: "chat";
      username: string;
      message: string;
      timestamp: string;
      system?: boolean;
    }
  | { type: "member_count"; count: number }
  | { type: "members"; members: RoomMember[] }
  | { type: "kicked"; message: string }
  | { type: "room_closed"; message: string }
  | {
      type: "room_settings";
      guest_controls_enabled: boolean;
      fullscreen_chat_toasts_enabled: boolean;
      guest_video_control_enabled: boolean;
      file_upload_enabled: boolean;
      gif_library_enabled: boolean;
    }
  | { type: "error"; message: string }
  | {
      type: "video_changed";
      filename: string;
      is_hls: boolean;
      hls_url: string | null;
      is_embed: boolean;
      embed_url: string | null;
      qualities: VideoQualityOption[];
      playback: PlaybackState;
    }
  | { type: "queue_updated"; queue: QueueItem[] };

export interface PlaybackState {
  time: number;
  playing: boolean;
}

export interface RoomMember {
  client_id: string;
  username: string;
  is_host: boolean;
  /** Guest-reported sync drift in milliseconds. */
  sync_drift_ms?: number | null;
}

export interface ChatMessage {
  username: string;
  message: string;
  timestamp: string;
  system?: boolean;
}

export interface CreateRoomResponse {
  room_id: string;
  join_code: string;
  host_key: string;
  public_url: string | null;
  share_url: string | null;
  tunnel_error: string | null;
}

export interface ResolveCodeResponse {
  room_id: string;
  join_code: string;
  public_url: string | null;
}

export interface VideoQualityOption {
  id: string;
  label: string;
  url: string;
  is_hls: boolean;
}

export interface QueueItem {
  id: string;
  title: string;
  video_remote_url?: string | null;
  is_hls: boolean;
  is_embed: boolean;
  qualities: VideoQualityOption[];
  added_by: string | null;
}

export interface RoomInfoResponse {
  room_id: string;
  join_code: string;
  public_url: string | null;
  has_video: boolean;
  video_filename: string | null;
  video_is_hls: boolean;
  video_hls_url: string | null;
  video_is_embed: boolean;
  video_embed_url: string | null;
  video_qualities: VideoQualityOption[];
  member_count: number;
  guest_controls_enabled: boolean;
  fullscreen_chat_toasts_enabled: boolean;
  guest_video_control_enabled: boolean;
  file_upload_enabled: boolean;
  gif_library_enabled: boolean;
  queue: QueueItem[];
}

export interface ResolveVideoResponse {
  video_url: string;
  title: string;
  is_hls: boolean;
  is_embed: boolean;
  source: string;
  qualities: VideoQualityOption[];
}

export interface RoomSession {
  roomId: string;
  code: string;
  hostKey?: string;
}

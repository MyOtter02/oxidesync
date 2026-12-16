use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

/// Playback state shared across all room members.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PlaybackState {
    pub time: f64,
    pub playing: bool,
}

impl Default for PlaybackState {
    fn default() -> Self {
        Self {
            time: 0.0,
            playing: false,
        }
    }
}

/// In-memory room representation.
#[derive(Debug, Clone)]
#[allow(dead_code)]
pub struct Room {
    pub id: Uuid,
    pub join_code: String,
    pub host_key: String,
    pub video_path: Option<String>,
    pub video_filename: Option<String>,
    pub video_remote_url: Option<String>,
    pub video_is_hls: bool,
    pub video_is_embed: bool,
    pub video_qualities: Vec<VideoQualityOption>,
    pub public_url: Option<String>,
    pub ngrok_authtoken: Option<String>,
    pub playback: PlaybackState,
    pub playback_updated_at: DateTime<Utc>,
    pub guest_controls_enabled: bool,
    pub fullscreen_chat_toasts_enabled: bool,
    pub guest_video_control_enabled: bool,
    pub file_upload_enabled: bool,
    pub gif_library_enabled: bool,
    /// Host Giphy key kept server-side only (never broadcast to guests).
    pub giphy_api_key: Option<String>,
    pub queue: Vec<QueueItem>,
    pub created_at: DateTime<Utc>,
}

impl Room {
    /// Room playback with elapsed time applied while playing.
    pub fn effective_playback(&self) -> PlaybackState {
        if !self.playback.playing {
            return self.playback.clone();
        }

        let elapsed = (Utc::now() - self.playback_updated_at)
            .num_milliseconds()
            .max(0) as f64
            / 1000.0;

        PlaybackState {
            time: self.playback.time + elapsed,
            playing: true,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct QueueItem {
    pub id: String,
    pub title: String,
    pub video_path: Option<String>,
    pub video_remote_url: Option<String>,
    pub is_hls: bool,
    pub is_embed: bool,
    pub qualities: Vec<VideoQualityOption>,
    pub added_by: Option<String>,
}

/// Connected client metadata.
#[derive(Debug, Clone)]
#[allow(dead_code)]
pub struct Client {
    pub id: Uuid,
    pub username: String,
    pub is_host: bool,
    pub device_id: Option<String>,
    pub peer_ip: Option<String>,
    /// Milliseconds behind/ahead of host playback (from guest sync_report).
    pub sync_drift_ms: Option<i32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RoomMember {
    pub client_id: String,
    pub username: String,
    pub is_host: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub sync_drift_ms: Option<i32>,
}

// --- WebSocket protocol ---

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum ClientMessage {
    Join {
        code: String,
        host_key: Option<String>,
        username: String,
        #[serde(default)]
        device_id: Option<String>,
    },
    Play {
        time: f64,
    },
    Pause {
        time: f64,
    },
    Seek {
        time: f64,
    },
    /// Periodic position sync while playing.
    State {
        time: f64,
        playing: bool,
    },
    Chat {
        message: String,
    },
    UpdateSettings {
        host_key: String,
        guest_controls_enabled: bool,
        fullscreen_chat_toasts_enabled: bool,
        guest_video_control_enabled: bool,
        file_upload_enabled: bool,
        gif_library_enabled: bool,
        /// When sharing GIFs, host sends their key once; never returned to clients.
        #[serde(default)]
        giphy_api_key: Option<String>,
    },
    Kick {
        host_key: String,
        client_id: String,
    },
    /// Guest reports local sync drift (milliseconds) for host dashboard.
    SyncReport {
        drift_ms: i32,
    },
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum ServerMessage {
    Joined {
        client_id: String,
        username: String,
        is_host: bool,
        room_id: String,
        playback: PlaybackState,
        member_count: usize,
        members: Vec<RoomMember>,
        guest_controls_enabled: bool,
        fullscreen_chat_toasts_enabled: bool,
        guest_video_control_enabled: bool,
        file_upload_enabled: bool,
        gif_library_enabled: bool,
    },
    Play {
        time: f64,
    },
    Pause {
        time: f64,
    },
    Seek {
        time: f64,
    },
    /// Periodic authoritative state broadcast from host (every 3s).
    State {
        time: f64,
        playing: bool,
    },
    Chat {
        username: String,
        message: String,
        timestamp: String,
        #[serde(skip_serializing_if = "Option::is_none")]
        system: Option<bool>,
    },
    MemberCount {
        count: usize,
    },
    Members {
        members: Vec<RoomMember>,
    },
    Kicked {
        message: String,
    },
    RoomClosed {
        message: String,
    },
    RoomSettings {
        guest_controls_enabled: bool,
        fullscreen_chat_toasts_enabled: bool,
        guest_video_control_enabled: bool,
        file_upload_enabled: bool,
        gif_library_enabled: bool,
    },
    Error {
        message: String,
    },
    VideoChanged {
        filename: String,
        is_hls: bool,
        hls_url: Option<String>,
        is_embed: bool,
        embed_url: Option<String>,
        qualities: Vec<VideoQualityOption>,
        playback: PlaybackState,
    },
    QueueUpdated {
        queue: Vec<QueueItem>,
    },
}

// --- REST API ---

#[derive(Debug, Deserialize)]
pub struct CreateRoomRequest {
    pub ngrok_authtoken: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct CreateRoomResponse {
    pub room_id: String,
    pub join_code: String,
    pub host_key: String,
    pub public_url: Option<String>,
    pub share_url: Option<String>,
    pub tunnel_error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VideoQualityOption {
    pub id: String,
    pub label: String,
    pub url: String,
    pub is_hls: bool,
}

#[derive(Debug, Serialize)]
pub struct RoomInfoResponse {
    pub room_id: String,
    pub join_code: String,
    pub public_url: Option<String>,
    pub has_video: bool,
    pub video_filename: Option<String>,
    pub video_is_hls: bool,
    pub video_hls_url: Option<String>,
    pub video_is_embed: bool,
    pub video_embed_url: Option<String>,
    pub video_qualities: Vec<VideoQualityOption>,
    pub member_count: usize,
    pub guest_controls_enabled: bool,
    pub fullscreen_chat_toasts_enabled: bool,
    pub guest_video_control_enabled: bool,
    pub file_upload_enabled: bool,
    pub gif_library_enabled: bool,
    pub queue: Vec<QueueItem>,
}

#[derive(Debug, Serialize)]
pub struct ResolveVideoResponse {
    pub video_url: String,
    pub title: String,
    pub is_hls: bool,
    pub is_embed: bool,
    pub source: String,
    pub qualities: Vec<VideoQualityOption>,
}

#[derive(Debug, Serialize)]
pub struct ResolveCodeResponse {
    pub room_id: String,
    pub join_code: String,
    pub public_url: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct ErrorResponse {
    pub error: String,
}

#[cfg(test)]
mod message_format_tests {
    use super::{ClientMessage, ServerMessage};

    #[test]
    fn client_update_settings_snake_type() {
        let json = r#"{"type":"update_settings","host_key":"k","guest_controls_enabled":true,"fullscreen_chat_toasts_enabled":true,"guest_video_control_enabled":true,"file_upload_enabled":false,"gif_library_enabled":false}"#;
        assert!(serde_json::from_str::<ClientMessage>(json).is_ok());
    }

    #[test]
    fn client_sync_report_snake_type() {
        let json = r#"{"type":"sync_report","drift_ms":420}"#;
        assert!(serde_json::from_str::<ClientMessage>(json).is_ok());
    }
}

use axum::{
    extract::{Path, Query, State},
    http::StatusCode,
    response::IntoResponse,
    Json,
};
use chrono::Utc;
use serde::Deserialize;
use std::time::Duration;
use uuid::Uuid;

use crate::auth::{generate_join_code, generate_secure_token, normalize_join_code, secure_compare};
use crate::cleanup;
use crate::models::{
    CreateRoomRequest, CreateRoomResponse, ErrorResponse, PlaybackState, ResolveCodeResponse,
    Room, RoomInfoResponse,
};
use crate::ngrok_skip;
use crate::state::AppState;
use crate::tunnel;

#[derive(Debug, Deserialize)]
pub struct CodeQuery {
    pub code: String,
    pub quality_id: Option<String>,
}

fn share_url(public_url: &str, room_id: Uuid, join_code: &str) -> String {
    ngrok_skip::share_url_with_skip(
        public_url,
        &format!("/watch/{room_id}"),
        &format!("code={join_code}"),
    )
}

/// POST /api/rooms — create a new watch room + ngrok tunnel.
pub async fn create_room(
    State(state): State<AppState>,
    body: Option<Json<CreateRoomRequest>>,
) -> impl IntoResponse {
    let room_id = Uuid::new_v4();
    let host_key = generate_secure_token();
    let ngrok_token = body.and_then(|Json(b)| b.ngrok_authtoken);

    let join_code = loop {
        let code = generate_join_code();
        if !state.codes.contains_key(&code) {
            break code;
        }
    };

    let tunnel_disabled = std::env::var("TUNNEL_DISABLE").is_ok();
    let mut tunnel_error = None;

    let public_url = if tunnel_disabled {
        std::env::var("BASE_URL").ok()
    } else {
        match tokio::time::timeout(
            Duration::from_secs(8),
            tunnel::start_shared(&state, ngrok_token.clone()),
        )
        .await
        {
            Ok(Ok(url)) => Some(url),
            Ok(Err(e)) => {
                tracing::warn!("Tunnel not started: {e}");
                tunnel_error = Some(e);
                None
            }
            Err(_) => {
                // Don't block room creation UI on tunnel startup.
                tunnel_error = Some("The tunnel is still starting — try again in a moment".into());
                let state = state.clone();
                let token = ngrok_token.clone();
                tokio::spawn(async move {
                    let _ = tunnel::start_shared(&state, token).await;
                });
                None
            }
        }
    };

    let room = Room {
        id: room_id,
        join_code: join_code.clone(),
        host_key: host_key.clone(),
        video_path: None,
        video_filename: None,
        video_remote_url: None,
        video_is_hls: false,
        video_is_embed: false,
        video_qualities: Vec::new(),
        public_url: public_url.clone(),
        ngrok_authtoken: ngrok_token.clone(),
        playback: PlaybackState::default(),
        playback_updated_at: Utc::now(),
        guest_controls_enabled: true,
        fullscreen_chat_toasts_enabled: true,
        guest_video_control_enabled: false,
        file_upload_enabled: false,
        gif_library_enabled: false,
        giphy_api_key: None,
        queue: Vec::new(),
        created_at: Utc::now(),
    };

    state.rooms.insert(room_id, room);
    state.register_code(&join_code, room_id);
    state.get_or_create_channel(room_id);

    let share = public_url
        .as_ref()
        .map(|u| share_url(u, room_id, &join_code));

    Json(CreateRoomResponse {
        room_id: room_id.to_string(),
        join_code,
        host_key,
        public_url,
        share_url: share,
        tunnel_error,
    })
}

/// GET /api/join/:code — resolve a 6-character code to a room.
pub async fn resolve_code(
    State(state): State<AppState>,
    Path(code): Path<String>,
) -> impl IntoResponse {
    let code = normalize_join_code(&code);
    if code.len() != 6 {
        return (
            StatusCode::BAD_REQUEST,
            Json(ErrorResponse {
                error: "Code must be 6 characters".into(),
            }),
        )
            .into_response();
    }

    let room_id = match state.codes.get(&code) {
        Some(id) => *id,
        None => {
            return (
                StatusCode::NOT_FOUND,
                Json(ErrorResponse {
                    error: "Invalid code — room does not exist".into(),
                }),
            )
                .into_response();
        }
    };

    let public_url = state
        .rooms
        .get(&room_id)
        .and_then(|r| r.public_url.clone());

    Json(ResolveCodeResponse {
        room_id: room_id.to_string(),
        join_code: code,
        public_url,
    })
    .into_response()
}

/// GET /api/rooms/:id — public room metadata (requires code).
pub async fn get_room(
    State(state): State<AppState>,
    Path(room_id): Path<Uuid>,
    Query(query): Query<CodeQuery>,
) -> impl IntoResponse {
    let room = match state.rooms.get(&room_id) {
        Some(r) => r,
        None => {
            return (
                StatusCode::NOT_FOUND,
                Json(ErrorResponse {
                    error: "Room not found".into(),
                }),
            )
                .into_response();
        }
    };

    if !validate_room_access(&state, room_id, &query.code) {
        return (
            StatusCode::FORBIDDEN,
            Json(ErrorResponse {
                error: "Invalid code".into(),
            }),
        )
            .into_response();
    }

    let member_count = state
        .channels
        .get(&room_id)
        .map(|c| c.member_count())
        .unwrap_or(0);

    let public_url = room.public_url.clone();

    Json(RoomInfoResponse {
        room_id: room_id.to_string(),
        join_code: room.join_code.clone(),
        public_url,
        has_video: room.video_path.is_some() || room.video_remote_url.is_some(),
        video_filename: room.video_filename.clone(),
        video_is_hls: room.video_is_hls,
        video_hls_url: if room.video_is_hls {
            room.video_remote_url.clone()
        } else {
            None
        },
        video_is_embed: room.video_is_embed,
        video_embed_url: if room.video_is_embed {
            room.video_remote_url.clone()
        } else {
            None
        },
        video_qualities: room.video_qualities.clone(),
        member_count,
        guest_controls_enabled: room.guest_controls_enabled,
        fullscreen_chat_toasts_enabled: room.fullscreen_chat_toasts_enabled,
        guest_video_control_enabled: room.guest_video_control_enabled,
        file_upload_enabled: room.file_upload_enabled,
        gif_library_enabled: room.gif_library_enabled,
        queue: room.queue.clone(),
    })
    .into_response()
}

/// Validate room access by ID + join code.
pub fn validate_room_access(state: &AppState, room_id: Uuid, code: &str) -> bool {
    let code = normalize_join_code(code);
    state
        .rooms
        .get(&room_id)
        .map(|r| secure_compare(&r.join_code, &code))
        .unwrap_or(false)
}

/// Whether this client may change the room video (upload / set URL).
pub fn can_change_video(state: &AppState, room_id: Uuid, host_key: Option<&str>) -> bool {
    let Some(room) = state.rooms.get(&room_id) else {
        return false;
    };
    if room.guest_video_control_enabled {
        return true;
    }
    host_key
        .map(|key| secure_compare(&room.host_key, key))
        .unwrap_or(false)
}

/// Validate host privileges.
pub fn validate_host_key(state: &AppState, room_id: Uuid, host_key: &str) -> bool {
    state
        .rooms
        .get(&room_id)
        .map(|r| secure_compare(&r.host_key, host_key))
        .unwrap_or(false)
}

#[derive(Debug, Deserialize)]
pub struct CloseRoomQuery {
    pub code: String,
    pub host_key: String,
}

/// POST /api/rooms/:id/close — host closes the room for everyone.
pub async fn close_room(
    State(state): State<AppState>,
    Path(room_id): Path<Uuid>,
    Query(query): Query<CloseRoomQuery>,
) -> impl IntoResponse {
    if !validate_room_access(&state, room_id, &query.code) {
        return (
            StatusCode::FORBIDDEN,
            Json(ErrorResponse {
                error: "Invalid code".into(),
            }),
        )
            .into_response();
    }

    if !validate_host_key(&state, room_id, &query.host_key) {
        return (
            StatusCode::FORBIDDEN,
            Json(ErrorResponse {
                error: "Only the host can close the room".into(),
            }),
        )
            .into_response();
    }

    if state.rooms.contains_key(&room_id) {
        let channel = state.get_or_create_channel(room_id);
        channel.broadcast(crate::models::ServerMessage::RoomClosed {
            message: "The room was closed by the host".into(),
        });
        cleanup::cleanup_room(&state, room_id).await;
    }

    Json(serde_json::json!({ "success": true })).into_response()
}

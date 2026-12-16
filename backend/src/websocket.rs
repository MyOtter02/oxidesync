use std::net::SocketAddr;

use axum::{
    extract::{
        connect_info::ConnectInfo,
        ws::{Message, WebSocket},
        Path, Query, State, WebSocketUpgrade,
    },
    response::IntoResponse,
};
use chrono::Utc;
use futures::{SinkExt, StreamExt};
use serde::Deserialize;
use tokio::sync::mpsc;
use uuid::Uuid;

use crate::cleanup::{
    cancel_scheduled_cleanup, schedule_host_leave_close, schedule_room_cleanup,
};
use crate::models::{Client, ClientMessage, PlaybackState, ServerMessage};
use crate::rooms::{validate_host_key, validate_room_access};
use crate::state::AppState;

#[derive(Debug, Deserialize)]
pub struct WsQuery {
    pub code: String,
}

/// GET /ws/rooms/:id — WebSocket endpoint for real-time sync and chat.
pub async fn ws_handler(
    ws: WebSocketUpgrade,
    State(state): State<AppState>,
    Path(room_id): Path<Uuid>,
    Query(query): Query<WsQuery>,
    ConnectInfo(peer_addr): ConnectInfo<SocketAddr>,
) -> impl IntoResponse {
    if !validate_room_access(&state, room_id, &query.code) {
        return axum::http::StatusCode::FORBIDDEN.into_response();
    }

    ws.on_upgrade(move |socket| handle_socket(socket, state, room_id, peer_addr))
}

async fn handle_socket(socket: WebSocket, state: AppState, room_id: Uuid, peer_addr: SocketAddr) {
    let peer_ip = peer_addr.ip().to_string();
    let (mut sender, mut receiver) = socket.split();
    let client_id = Uuid::new_v4();
    let channel = state.get_or_create_channel(room_id);

    let mut rx = channel.sender.subscribe();
    let (direct_tx, mut direct_rx) = mpsc::channel::<ServerMessage>(16);
    let (kick_tx, mut kick_rx) = mpsc::channel::<()>(1);

    let mut joined = false;
    let mut kicked = false;
    let mut is_host = false;
    let mut username = String::new();

    // Forward broadcast + direct messages to this client
    let send_task = tokio::spawn(async move {
        loop {
            tokio::select! {
                Ok(msg) = rx.recv() => {
                    if let Ok(json) = serde_json::to_string(&msg) {
                        if sender.send(Message::Text(json.into())).await.is_err() {
                            break;
                        }
                    }
                }
                Some(msg) = direct_rx.recv() => {
                    if let Ok(json) = serde_json::to_string(&msg) {
                        if sender.send(Message::Text(json.into())).await.is_err() {
                            break;
                        }
                    }
                }
                else => break,
            }
        }
    });

    loop {
        tokio::select! {
            kick = kick_rx.recv(), if joined => {
                if kick.is_some() {
                    kicked = true;
                    let _ = direct_tx
                        .send(ServerMessage::Kicked {
                            message: "You were removed from the room by the host.".into(),
                        })
                        .await;
                }
                break;
            }
            msg = receiver.next() => {
                let text = match msg {
                    Some(Ok(Message::Text(t))) => t.to_string(),
                    Some(Ok(Message::Close(_))) | None => break,
                    Some(Err(_)) => break,
                    Some(Ok(Message::Ping(_))) | Some(Ok(Message::Pong(_))) | Some(Ok(Message::Binary(_))) => continue,
                };

                if !handle_client_message(
                    &text,
                    &state,
                    room_id,
                    client_id,
                    &channel,
                    &direct_tx,
                    &mut joined,
                    &mut is_host,
                    &mut username,
                    &kick_tx,
                    &peer_ip,
                )
                .await
                {
                    break;
                }
            }
        }
    }

    channel.kick_notify.remove(&client_id);

    if joined && !kicked {
        channel.broadcast(ServerMessage::Chat {
            username: "Watch Party".into(),
            message: format!("{username} left the room"),
            timestamp: Utc::now().to_rfc3339(),
            system: Some(true),
        });
    }

    // Host left: revoke shared Giphy, then end the room for everyone
    // after a short grace (cancelled if the host rejoins).
    if joined && is_host {
        let mut revoked = false;
        if let Some(mut room) = state.rooms.get_mut(&room_id) {
            if room.gif_library_enabled || room.giphy_api_key.is_some() {
                room.gif_library_enabled = false;
                room.giphy_api_key = None;
                revoked = true;
            }
            if revoked {
                let guest_controls_enabled = room.guest_controls_enabled;
                let fullscreen_chat_toasts_enabled = room.fullscreen_chat_toasts_enabled;
                let guest_video_control_enabled = room.guest_video_control_enabled;
                let file_upload_enabled = room.file_upload_enabled;
                drop(room);
                channel.broadcast(ServerMessage::RoomSettings {
                    guest_controls_enabled,
                    fullscreen_chat_toasts_enabled,
                    guest_video_control_enabled,
                    file_upload_enabled,
                    gif_library_enabled: false,
                });
                channel.broadcast(ServerMessage::Chat {
                    username: "Watch Party".into(),
                    message: "Shared GIF library closed".into(),
                    timestamp: Utc::now().to_rfc3339(),
                    system: Some(true),
                });
            }
        }
    }

    channel.clients.remove(&client_id);
    channel.broadcast_members();

    if joined && is_host && !kicked {
        schedule_host_leave_close(&state, room_id);
    } else if channel.member_count() == 0 {
        schedule_room_cleanup(&state, room_id);
    }

    send_task.abort();
}

async fn handle_client_message(
    text: &str,
    state: &AppState,
    room_id: Uuid,
    client_id: Uuid,
    channel: &crate::state::RoomChannel,
    direct_tx: &mpsc::Sender<ServerMessage>,
    joined: &mut bool,
    is_host: &mut bool,
    username: &mut String,
    kick_tx: &mpsc::Sender<()>,
    peer_ip: &str,
) -> bool {
    let parsed: ClientMessage = match serde_json::from_str(text) {
        Ok(m) => m,
        Err(_) => {
            let _ = direct_tx
                .send(ServerMessage::Error {
                    message: "Invalid message format".into(),
                })
                .await;
            return true;
        }
    };

    match parsed {
        ClientMessage::Join {
            code,
            host_key,
            username: name,
            device_id,
        } => {
            if !validate_room_access(state, room_id, &code) {
                return false;
            }
            if *joined {
                return true;
            }

            let Some(clean_name) = sanitize_username(&name) else {
                let _ = direct_tx
                    .send(ServerMessage::Error {
                        message: "Enter a name to join".into(),
                    })
                    .await;
                return true;
            };
            *username = clean_name;
            let device_id = device_id
                .map(|id| id.trim().to_string())
                .filter(|id| !id.is_empty() && id.len() <= 64);

            if channel.is_banned(username, device_id.as_deref(), Some(peer_ip)) {
                let _ = direct_tx
                    .send(ServerMessage::Kicked {
                        message: "You have been banned from this room and cannot join again."
                            .into(),
                    })
                    .await;
                return false;
            }

            *is_host = host_key
                .as_deref()
                .map(|k| validate_host_key(state, room_id, k))
                .unwrap_or(false);

            cancel_scheduled_cleanup(state, room_id);

            channel.clients.insert(
                client_id,
                Client {
                    id: client_id,
                    username: username.clone(),
                    is_host: *is_host,
                    device_id: device_id.clone(),
                    peer_ip: Some(peer_ip.to_string()),
                    sync_drift_ms: None,
                },
            );
            channel.kick_notify.insert(client_id, kick_tx.clone());

            let members = channel.members_list();

            let (
                playback,
                guest_controls_enabled,
                fullscreen_chat_toasts_enabled,
                guest_video_control_enabled,
                file_upload_enabled,
                gif_library_enabled,
            ) = state
                .rooms
                .get(&room_id)
                .map(|r| {
                    (
                        r.effective_playback(),
                        r.guest_controls_enabled,
                        r.fullscreen_chat_toasts_enabled,
                        r.guest_video_control_enabled,
                        r.file_upload_enabled,
                        r.gif_library_enabled,
                    )
                })
                .unwrap_or((PlaybackState::default(), true, true, false, false, false));

            let _ = direct_tx
                .send(ServerMessage::Joined {
                    client_id: client_id.to_string(),
                    username: username.clone(),
                    is_host: *is_host,
                    room_id: room_id.to_string(),
                    playback,
                    member_count: channel.member_count(),
                    members: members.clone(),
                    guest_controls_enabled,
                    fullscreen_chat_toasts_enabled,
                    guest_video_control_enabled,
                    file_upload_enabled,
                    gif_library_enabled,
                })
                .await;

            if members.len() > 1 {
                channel.broadcast(ServerMessage::Chat {
                    username: "Watch Party".into(),
                    message: format!("{username} joined"),
                    timestamp: Utc::now().to_rfc3339(),
                    system: Some(true),
                });
            }

            channel.broadcast_members();
            *joined = true;
        }

        ClientMessage::Play { time } => {
            if !*joined || !can_control_playback(state, room_id, *is_host) {
                return true;
            }

            let playback = PlaybackState {
                time,
                playing: true,
            };
            state.update_playback(room_id, playback);
            channel.broadcast(ServerMessage::Play { time });
        }

        ClientMessage::Pause { time } => {
            if !*joined || !can_control_playback(state, room_id, *is_host) {
                return true;
            }

            let playback = PlaybackState {
                time,
                playing: false,
            };
            state.update_playback(room_id, playback);
            channel.broadcast(ServerMessage::Pause { time });
        }

        ClientMessage::Seek { time } => {
            if !*joined || !can_control_playback(state, room_id, *is_host) {
                return true;
            }

            let playing = state
                .rooms
                .get(&room_id)
                .map(|r| r.playback.playing)
                .unwrap_or(false);

            state.update_playback(room_id, PlaybackState { time, playing });
            channel.broadcast(ServerMessage::Seek { time });
        }

        ClientMessage::State { time, playing } => {
            if !*joined || !can_control_playback(state, room_id, *is_host) {
                return true;
            }

            state.update_playback(room_id, PlaybackState { time, playing });
            channel.broadcast(ServerMessage::State { time, playing });
        }

        ClientMessage::UpdateSettings {
            host_key,
            guest_controls_enabled,
            fullscreen_chat_toasts_enabled,
            guest_video_control_enabled,
            file_upload_enabled,
            gif_library_enabled,
            giphy_api_key,
        } => {
            if !*joined || !validate_host_key(state, room_id, &host_key) {
                return true;
            }

            let effective_gif = if let Some(mut room) = state.rooms.get_mut(&room_id) {
                room.guest_controls_enabled = guest_controls_enabled;
                room.fullscreen_chat_toasts_enabled = fullscreen_chat_toasts_enabled;
                room.guest_video_control_enabled = guest_video_control_enabled;
                room.file_upload_enabled = file_upload_enabled;

                if !gif_library_enabled {
                    // Toggle off: guests immediately lose shared GIF access.
                    room.giphy_api_key = None;
                    room.gif_library_enabled = false;
                } else {
                    if let Some(key) = giphy_api_key
                        .as_ref()
                        .map(|k| k.trim().to_string())
                        .filter(|k| !k.is_empty())
                    {
                        room.giphy_api_key = Some(key);
                    }
                    // Only share when a host key is registered on the room.
                    room.gif_library_enabled = room.giphy_api_key.is_some();
                }
                room.gif_library_enabled
            } else {
                false
            };

            channel.broadcast(ServerMessage::RoomSettings {
                guest_controls_enabled,
                fullscreen_chat_toasts_enabled,
                guest_video_control_enabled,
                file_upload_enabled,
                gif_library_enabled: effective_gif,
            });
        }

        ClientMessage::Kick {
            host_key,
            client_id: target_id_str,
        } => {
            if !*joined || !validate_host_key(state, room_id, &host_key) {
                return true;
            }

            let Ok(target_id) = Uuid::parse_str(&target_id_str) else {
                return true;
            };

            if target_id == client_id {
                return true;
            }

            let kicked = channel
                .clients
                .get(&target_id)
                .filter(|entry| !entry.is_host)
                .map(|entry| {
                    (
                        entry.username.clone(),
                        entry.device_id.clone(),
                        entry.peer_ip.clone(),
                    )
                });

            let Some((kicked_name, kicked_device_id, kicked_peer_ip)) = kicked else {
                return true;
            };

            channel.ban_user(
                &kicked_name,
                kicked_device_id.as_deref(),
                kicked_peer_ip.as_deref(),
            );

            if let Some(kick) = channel.kick_notify.get(&target_id) {
                let _ = kick.send(()).await;
            }

            channel.clients.remove(&target_id);
            channel.kick_notify.remove(&target_id);

            channel.broadcast(ServerMessage::Chat {
                username: "Watch Party".into(),
                message: format!("{kicked_name} was removed by the host"),
                timestamp: Utc::now().to_rfc3339(),
                system: Some(true),
            });
            channel.broadcast_members();
        }

        ClientMessage::Chat { message } => {
            if !*joined {
                return true;
            }

            let msg = message.trim();
            if msg.is_empty() || msg.len() > 500 {
                return true;
            }

            channel.broadcast(ServerMessage::Chat {
                username: username.clone(),
                message: msg.to_string(),
                timestamp: Utc::now().to_rfc3339(),
                system: None,
            });
        }

        ClientMessage::SyncReport { drift_ms } => {
            if !*joined || *is_host {
                return true;
            }

            if let Some(mut client) = channel.clients.get_mut(&client_id) {
                client.sync_drift_ms = Some(drift_ms);
            }
            channel.broadcast_members();
        }
    }

    true
}

fn can_control_playback(state: &AppState, room_id: Uuid, is_host: bool) -> bool {
    if is_host {
        return true;
    }
    state
        .rooms
        .get(&room_id)
        .map(|room| room.guest_controls_enabled)
        .unwrap_or(true)
}

fn sanitize_username(name: &str) -> Option<String> {
    let trimmed = name.trim();
    if trimmed.is_empty() {
        None
    } else {
        Some(trimmed.chars().take(32).collect())
    }
}

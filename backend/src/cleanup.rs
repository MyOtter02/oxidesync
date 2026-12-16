use std::time::Duration;
use uuid::Uuid;

use crate::state::AppState;
use crate::tunnel;

fn cleanup_grace_secs() -> u64 {
    std::env::var("ROOM_CLEANUP_GRACE_SECS")
        .ok()
        .and_then(|v| v.parse().ok())
        .unwrap_or(180)
}

fn host_leave_grace_secs() -> u64 {
    std::env::var("HOST_LEAVE_GRACE_SECS")
        .ok()
        .and_then(|v| v.parse().ok())
        .unwrap_or(20)
}

/// Schedule room cleanup after a grace period (survives brief disconnects/refreshes).
pub fn schedule_room_cleanup(state: &AppState, room_id: Uuid) {
    let token = state.bump_cleanup_token(room_id);
    let state = state.clone();

    tokio::spawn(async move {
        tokio::time::sleep(Duration::from_secs(cleanup_grace_secs())).await;

        if state.cleanup_tokens.get(&room_id).map(|t| *t) != Some(token) {
            return;
        }

        let members = state
            .channels
            .get(&room_id)
            .map(|c| c.member_count())
            .unwrap_or(0);

        if members == 0 && state.rooms.contains_key(&room_id) {
            cleanup_room(&state, room_id).await;
        }
    });
}

/// When the host disconnects, close the room for everyone after a short grace
/// (so a quick refresh can rejoin without ending the party).
pub fn schedule_host_leave_close(state: &AppState, room_id: Uuid) {
    let token = state.bump_cleanup_token(room_id);
    let state = state.clone();

    tokio::spawn(async move {
        tokio::time::sleep(Duration::from_secs(host_leave_grace_secs())).await;

        if state.cleanup_tokens.get(&room_id).map(|t| *t) != Some(token) {
            return;
        }

        if !state.rooms.contains_key(&room_id) {
            return;
        }

        let has_host = state
            .channels
            .get(&room_id)
            .map(|c| c.clients.iter().any(|entry| entry.is_host))
            .unwrap_or(false);

        if has_host {
            return;
        }

        let channel = state.get_or_create_channel(room_id);
        channel.broadcast(crate::models::ServerMessage::RoomClosed {
            message: "The room was closed because the host left".into(),
        });
        cleanup_room(&state, room_id).await;
    });
}

/// Cancel pending cleanup because someone joined again.
pub fn cancel_scheduled_cleanup(state: &AppState, room_id: Uuid) {
    state.bump_cleanup_token(room_id);
}

/// Remove room and delete local video. Stops ngrok when no rooms remain.
pub async fn cleanup_room(state: &AppState, room_id: Uuid) {
    let snapshot = state.rooms.get(&room_id).map(|r| {
        (
            r.join_code.clone(),
            r.video_path.clone(),
        )
    });

    let Some((join_code, local_path)) = snapshot else {
        state.cleanup_tokens.remove(&room_id);
        return;
    };

    if let Some(path) = local_path {
        if let Err(e) = tokio::fs::remove_file(&path).await {
            tracing::warn!("Failed to delete local video {path}: {e}");
        }
    }

    state.rooms.remove(&room_id);
    state.channels.remove(&room_id);
    state.codes.remove(&join_code);
    state.cleanup_tokens.remove(&room_id);

    tracing::info!("Room {room_id} cleaned up (code={join_code})");

    if state.rooms.is_empty() {
        tunnel::stop_shared(state).await;
    }
}

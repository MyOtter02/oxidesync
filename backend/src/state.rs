use std::sync::{Arc, Mutex as StdMutex};

use dashmap::DashMap;
use tokio::sync::{broadcast, Mutex};
use uuid::Uuid;

use crate::models::{Client, PlaybackState, Room, RoomMember, ServerMessage};

/// Per-room broadcast channel for WebSocket fan-out.
#[derive(Clone)]
pub struct RoomChannel {
    pub sender: broadcast::Sender<ServerMessage>,
    pub clients: Arc<DashMap<Uuid, Client>>,
    pub kick_notify: Arc<DashMap<Uuid, tokio::sync::mpsc::Sender<()>>>,
    banned_usernames: Arc<DashMap<String, ()>>,
    banned_device_ids: Arc<DashMap<String, ()>>,
    banned_ips: Arc<DashMap<String, ()>>,
}

impl RoomChannel {
    pub fn new() -> Self {
        let (sender, _) = broadcast::channel(256);
        Self {
            sender,
            clients: Arc::new(DashMap::new()),
            kick_notify: Arc::new(DashMap::new()),
            banned_usernames: Arc::new(DashMap::new()),
            banned_device_ids: Arc::new(DashMap::new()),
            banned_ips: Arc::new(DashMap::new()),
        }
    }

    fn ban_key(username: &str) -> String {
        username.trim().to_lowercase()
    }

    pub fn ban_user(
        &self,
        username: &str,
        device_id: Option<&str>,
        peer_ip: Option<&str>,
    ) {
        self.banned_usernames
            .insert(Self::ban_key(username), ());

        if let Some(id) = device_id.map(str::trim).filter(|s| !s.is_empty()) {
            self.banned_device_ids.insert(id.to_string(), ());
        }

        if let Some(ip) = peer_ip.filter(|ip| !is_local_ip(ip)) {
            self.banned_ips.insert(ip.to_string(), ());
        }
    }

    pub fn is_banned(
        &self,
        username: &str,
        device_id: Option<&str>,
        peer_ip: Option<&str>,
    ) -> bool {
        if self.banned_usernames.contains_key(&Self::ban_key(username)) {
            return true;
        }

        if let Some(id) = device_id.map(str::trim).filter(|s| !s.is_empty()) {
            if self.banned_device_ids.contains_key(id) {
                return true;
            }
        }

        if let Some(ip) = peer_ip.filter(|ip| !is_local_ip(ip)) {
            if self.banned_ips.contains_key(ip) {
                return true;
            }
        }

        false
    }

    pub fn members_list(&self) -> Vec<RoomMember> {
        self.clients
            .iter()
            .map(|entry| RoomMember {
                client_id: entry.key().to_string(),
                username: entry.value().username.clone(),
                is_host: entry.value().is_host,
                sync_drift_ms: entry.value().sync_drift_ms,
            })
            .collect()
    }

    pub fn broadcast_members(&self) {
        self.broadcast(ServerMessage::Members {
            members: self.members_list(),
        });
        self.broadcast_member_count();
    }

    pub fn member_count(&self) -> usize {
        self.clients.len()
    }

    pub fn broadcast(&self, msg: ServerMessage) {
        let _ = self.sender.send(msg);
    }

    pub fn broadcast_member_count(&self) {
        self.broadcast(ServerMessage::MemberCount {
            count: self.member_count(),
        });
    }
}

fn is_local_ip(ip: &str) -> bool {
    ip == "127.0.0.1"
        || ip == "::1"
        || ip == "0.0.0.0"
        || ip.starts_with("127.")
        || ip == "unknown"
}

/// Shared application state held behind an `Arc`.
#[derive(Clone)]
pub struct AppState {
    pub rooms: Arc<DashMap<Uuid, Room>>,
    pub channels: Arc<DashMap<Uuid, RoomChannel>>,
    pub codes: Arc<DashMap<String, Uuid>>,
    pub shared_tunnel: Arc<Mutex<Option<crate::tunnel::ActiveTunnel>>>,
    pub tunnel_start_lock: Arc<Mutex<()>>,
    pub ngrok_authtoken: Arc<StdMutex<Option<String>>>,
    /// Bumped on join/disconnect to cancel scheduled room cleanup.
    pub cleanup_tokens: Arc<DashMap<Uuid, u64>>,
    #[allow(dead_code)]
    pub base_url: String,
}

impl AppState {
    pub fn new(base_url: String) -> Self {
        Self {
            rooms: Arc::new(DashMap::new()),
            channels: Arc::new(DashMap::new()),
            codes: Arc::new(DashMap::new()),
            shared_tunnel: Arc::new(Mutex::new(None)),
            tunnel_start_lock: Arc::new(Mutex::new(())),
            ngrok_authtoken: Arc::new(StdMutex::new(None)),
            cleanup_tokens: Arc::new(DashMap::new()),
            base_url,
        }
    }

    pub fn register_code(&self, code: &str, room_id: Uuid) {
        self.codes.insert(code.to_string(), room_id);
    }

    pub fn get_or_create_channel(&self, room_id: Uuid) -> RoomChannel {
        self.channels
            .entry(room_id)
            .or_insert_with(RoomChannel::new)
            .clone()
    }

    pub fn update_playback(&self, room_id: Uuid, playback: PlaybackState) {
        if let Some(mut room) = self.rooms.get_mut(&room_id) {
            room.playback = playback;
            room.playback_updated_at = chrono::Utc::now();
        }
    }

    /// Invalidate any pending delayed cleanup for this room.
    pub fn bump_cleanup_token(&self, room_id: Uuid) -> u64 {
        let mut entry = self.cleanup_tokens.entry(room_id).or_insert(0);
        *entry += 1;
        *entry
    }
}

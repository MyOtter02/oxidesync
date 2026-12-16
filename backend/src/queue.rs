use uuid::Uuid;

use crate::models::{PlaybackState, QueueItem, Room, VideoQualityOption};
use crate::state::AppState;

/// Soft next episode for an empty queue when a stream TV embed is playing.
/// Works for any `…/embed/tv/{id}` URL; keeps the same host/path base.
pub fn next_series_episode_item(room: &Room) -> Option<QueueItem> {
    if !room.video_is_embed {
        return None;
    }
    let url = room.video_remote_url.as_deref()?;
    if !url.to_ascii_lowercase().contains("/embed/tv/") {
        return None;
    }

    let parsed = url::Url::parse(url).ok()?;
    let series_id = {
        let path = parsed.path();
        let marker = "/embed/tv/";
        let start = path.find(marker)? + marker.len();
        let rest = &path[start..];
        let end = rest
            .find(|c: char| !c.is_ascii_digit())
            .unwrap_or(rest.len());
        let id = &rest[..end];
        if id.is_empty() {
            return None;
        }
        id.to_string()
    };

    let mut season: u32 = 1;
    let mut episode: u32 = 1;
    if let Some(s) = parsed
        .query_pairs()
        .find(|(k, _)| k == "s" || k == "season")
        .and_then(|(_, v)| v.parse().ok())
    {
        if s > 0 {
            season = s;
        }
    }
    if let Some(e) = parsed
        .query_pairs()
        .find(|(k, _)| k == "e" || k == "episode")
        .and_then(|(_, v)| v.parse().ok())
    {
        if e > 0 {
            episode = e;
        }
    }

    let filename = room.video_filename.as_deref().unwrap_or("");
    if let Some(caps) = regex_lite_se(filename) {
        season = caps.0;
        episode = caps.1;
    }

    let next_season = season;
    let next_episode = episode.saturating_add(1);

    let show_title = strip_episode_label(filename);
    let title = if show_title.is_empty() {
        format!("Series {series_id} · S{next_season}E{next_episode}")
    } else {
        format!("{show_title} · S{next_season}E{next_episode}")
    };

    let mut next_url = parsed;
    next_url.set_path(&format!("/embed/tv/{series_id}"));
    next_url.set_query(None);
    next_url
        .query_pairs_mut()
        .append_pair("s", &next_season.to_string())
        .append_pair("e", &next_episode.to_string())
        .append_pair("autoplay", "false")
        .append_pair("controls", "false")
        .append_pair("autonext", "false");

    Some(queue_item_from_remote(
        title,
        next_url.to_string(),
        false,
        true,
        Vec::new(),
        None,
    ))
}

fn regex_lite_se(label: &str) -> Option<(u32, u32)> {
    // Match S12E3 / s1e02 anywhere in the label.
    let upper = label.to_ascii_uppercase();
    let u = upper.as_bytes();
    let mut i = 0;
    while i + 3 < u.len() {
        if u[i] == b'S' {
            let mut j = i + 1;
            let mut season: u32 = 0;
            let mut saw_s = false;
            while j < u.len() && u[j].is_ascii_digit() {
                saw_s = true;
                season = season
                    .saturating_mul(10)
                    .saturating_add((u[j] - b'0') as u32);
                j += 1;
            }
            if saw_s && j < u.len() && u[j] == b'E' {
                j += 1;
                let mut episode: u32 = 0;
                let mut saw_e = false;
                while j < u.len() && u[j].is_ascii_digit() {
                    saw_e = true;
                    episode = episode
                        .saturating_mul(10)
                        .saturating_add((u[j] - b'0') as u32);
                    j += 1;
                }
                if saw_e && season > 0 && episode > 0 {
                    return Some((season, episode));
                }
            }
        }
        i += 1;
    }
    None
}

fn strip_episode_label(label: &str) -> String {
    let trimmed = label.trim();
    if trimmed.is_empty() {
        return String::new();
    }
    // Strip trailing " · S1E2" / " - S1E2" / " S1E2"
    let upper = trimmed.to_ascii_uppercase();
    if let Some(idx) = upper.rfind('S') {
        let tail = &upper[idx..];
        let ok = tail.starts_with('S')
            && tail.chars().nth(1).is_some_and(|c| c.is_ascii_digit())
            && tail.contains('E');
        if ok {
            let mut base = trimmed[..idx].trim_end();
            base = base.trim_end_matches(['·', '•', '-', ' ']);
            return base.trim().to_string();
        }
    }
    trimmed.to_string()
}

pub fn room_has_video(room: &Room) -> bool {
    room.video_path.is_some() || room.video_remote_url.is_some()
}

pub fn queue_item_from_remote(
    title: String,
    video_url: String,
    is_hls: bool,
    is_embed: bool,
    qualities: Vec<VideoQualityOption>,
    added_by: Option<String>,
) -> QueueItem {
    QueueItem {
        id: Uuid::new_v4().to_string(),
        title,
        video_path: None,
        video_remote_url: Some(video_url),
        is_hls,
        is_embed,
        qualities,
        added_by,
    }
}

pub fn queue_item_from_local(path: String, title: String, added_by: Option<String>) -> QueueItem {
    QueueItem {
        id: Uuid::new_v4().to_string(),
        title,
        video_path: Some(path),
        video_remote_url: None,
        is_hls: false,
        is_embed: false,
        qualities: Vec::new(),
        added_by,
    }
}

fn clear_remote_video(room: &mut Room) {
    room.video_remote_url = None;
    room.video_is_hls = false;
    room.video_is_embed = false;
    room.video_qualities.clear();
}

fn clear_local_video(room: &mut Room) {
    room.video_path = None;
}

pub fn apply_queue_item(room: &mut Room, item: &QueueItem) {
    clear_local_video(room);
    clear_remote_video(room);

    if let Some(path) = &item.video_path {
        room.video_path = Some(path.clone());
    } else if let Some(url) = &item.video_remote_url {
        room.video_remote_url = Some(url.clone());
        room.video_is_hls = item.is_hls && !item.is_embed;
        room.video_is_embed = item.is_embed;
        room.video_qualities = item.qualities.clone();
    }

    room.video_filename = Some(item.title.clone());
    room.playback = PlaybackState {
        time: 0.0,
        playing: true,
    };
    room.playback_updated_at = chrono::Utc::now();
}

pub fn broadcast_queue(state: &AppState, room_id: Uuid) {
    let channel = state.get_or_create_channel(room_id);
    let queue = state
        .rooms
        .get(&room_id)
        .map(|r| r.queue.clone())
        .unwrap_or_default();
    channel.broadcast(crate::models::ServerMessage::QueueUpdated { queue });
}

pub fn broadcast_video_changed(state: &AppState, room_id: Uuid) {
    let Some(room) = state.rooms.get(&room_id) else {
        return;
    };

    let channel = state.get_or_create_channel(room_id);
    channel.broadcast(crate::models::ServerMessage::VideoChanged {
        filename: room.video_filename.clone().unwrap_or_default(),
        is_hls: room.video_is_hls,
        hls_url: if room.video_is_hls {
            room.video_remote_url.clone()
        } else {
            None
        },
        is_embed: room.video_is_embed,
        embed_url: if room.video_is_embed {
            room.video_remote_url.clone()
        } else {
            None
        },
        qualities: room.video_qualities.clone(),
        playback: room.playback.clone(),
    });
}

pub fn broadcast_queue_and_video(state: &AppState, room_id: Uuid) {
    broadcast_video_changed(state, room_id);
    broadcast_queue(state, room_id);
}

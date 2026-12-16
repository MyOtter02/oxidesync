use std::path::PathBuf;

use axum::{
    body::{Body, Bytes},
    extract::{Path, Query, State},
    http::{header, HeaderMap, HeaderValue, StatusCode},
    response::{IntoResponse, Response},
    Json,
};
use mime_guess::from_path;
use serde::Deserialize;
use tokio::{
    fs::File,
    io::{AsyncReadExt, AsyncSeekExt, AsyncWriteExt},
};
use tokio_util::io::ReaderStream;
use uuid::Uuid;

use futures::StreamExt;

use crate::models::{ErrorResponse, ResolveVideoResponse, VideoQualityOption};
use crate::queue::{
    apply_queue_item, broadcast_queue, broadcast_queue_and_video, next_series_episode_item,
    queue_item_from_local, queue_item_from_remote, room_has_video,
};
use crate::resolver;
use crate::rooms::{can_change_video, validate_room_access, CodeQuery};
use crate::state::AppState;

fn clear_remote_video(room: &mut crate::models::Room) {
    room.video_remote_url = None;
    room.video_is_hls = false;
    room.video_is_embed = false;
    room.video_qualities.clear();
}

fn clear_local_video(room: &mut crate::models::Room) {
    room.video_path = None;
}

fn file_upload_enabled(state: &AppState, room_id: Uuid) -> bool {
    state
        .rooms
        .get(&room_id)
        .map(|r| r.file_upload_enabled)
        .unwrap_or(false)
}

/// POST /api/rooms/:id/video — host uploads a local video file reference.
/// Accepts multipart form with `file` field; stores path in memory.
#[derive(Debug, Deserialize)]
pub struct VideoPermissionQuery {
    pub code: String,
    pub host_key: Option<String>,
}

pub async fn upload_video(
    State(state): State<AppState>,
    Path(room_id): Path<Uuid>,
    Query(query): Query<VideoPermissionQuery>,
    mut multipart: axum::extract::Multipart,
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

    if !can_change_video(&state, room_id, query.host_key.as_deref()) {
        return (
            StatusCode::FORBIDDEN,
            Json(ErrorResponse {
                error: "Only the host can change the video".into(),
            }),
        )
            .into_response();
    }

    if !file_upload_enabled(&state, room_id) {
        return (
            StatusCode::FORBIDDEN,
            Json(ErrorResponse {
                error: "File upload is disabled in this room".into(),
            }),
        )
            .into_response();
    }

    let upload_dir = std::env::var("VIDEO_UPLOAD_DIR")
        .unwrap_or_else(|_| "./uploads".to_string());
    tokio::fs::create_dir_all(&upload_dir).await.ok();

    let mut saved_path: Option<PathBuf> = None;
    let mut filename: Option<String> = None;

    while let Ok(Some(mut field)) = multipart.next_field().await {
        if field.name() == Some("file") {
            let original = field
                .file_name()
                .map(|s| s.to_string())
                .unwrap_or_else(|| "video.mov".to_string());

            let safe_name = sanitize_filename(&original);
            let path = PathBuf::from(&upload_dir).join(format!("{room_id}_{safe_name}"));

            let mut outfile = match File::create(&path).await {
                Ok(f) => f,
                Err(e) => {
                    return (
                        StatusCode::INTERNAL_SERVER_ERROR,
                        Json(ErrorResponse {
                            error: format!("Failed to create upload file: {e}"),
                        }),
                    )
                        .into_response();
                }
            };

            // Stream chunks to disk — avoids buffering entire file in RAM
            loop {
                match field.chunk().await {
                    Ok(Some(chunk)) => {
                        if let Err(e) = outfile.write_all(&chunk).await {
                            return (
                                StatusCode::INTERNAL_SERVER_ERROR,
                                Json(ErrorResponse {
                                    error: format!("Failed to write video chunk: {e}"),
                                }),
                            )
                                .into_response();
                        }
                    }
                    Ok(None) => break,
                    Err(e) => {
                        return (
                            StatusCode::BAD_REQUEST,
                            Json(ErrorResponse {
                                error: format!("Upload error: {e}"),
                            }),
                        )
                            .into_response();
                    }
                }
            }

            saved_path = Some(path);
            filename = Some(original);
        }
    }

    let (path, fname) = match (saved_path, filename) {
        (Some(p), Some(f)) => (p, f),
        _ => {
            return (
                StatusCode::BAD_REQUEST,
                Json(ErrorResponse {
                    error: "No file provided".into(),
                }),
            )
                .into_response();
        }
    };

    if let Some(mut room) = state.rooms.get_mut(&room_id) {
        let added_by = query
            .host_key
            .as_deref()
            .filter(|_| can_change_video(&state, room_id, query.host_key.as_deref()))
            .map(|_| "Host".to_string());

        if room_has_video(&room) {
            let item = queue_item_from_local(
                path.to_string_lossy().to_string(),
                fname.clone(),
                added_by,
            );
            room.queue.push(item);
            drop(room);
            broadcast_queue(&state, room_id);
            return Json(serde_json::json!({
                "success": true,
                "filename": fname,
                "queued": true,
                "queue_position": state.rooms.get(&room_id).map(|r| r.queue.len()).unwrap_or(0),
            }))
            .into_response();
        }

        clear_remote_video(&mut room);
        room.video_path = Some(path.to_string_lossy().to_string());
        room.video_filename = Some(fname.clone());
        drop(room);
        broadcast_queue_and_video(&state, room_id);
    }

    Json(serde_json::json!({
        "success": true,
        "filename": fname,
        "queued": false,
    }))
    .into_response()
}

#[derive(Debug, Deserialize)]
pub struct ChunkQuery {
    pub code: String,
    pub host_key: Option<String>,
    pub offset: u64,
    pub total: u64,
    pub filename: String,
}

/// POST /api/rooms/:id/video/chunk — chunked raw upload (works through Dev Tunnels).
pub async fn upload_video_chunk(
    State(state): State<AppState>,
    Path(room_id): Path<Uuid>,
    Query(query): Query<ChunkQuery>,
    body: Bytes,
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

    if !can_change_video(&state, room_id, query.host_key.as_deref()) {
        return (
            StatusCode::FORBIDDEN,
            Json(ErrorResponse {
                error: "Only the host can change the video".into(),
            }),
        )
            .into_response();
    }

    if !file_upload_enabled(&state, room_id) {
        return (
            StatusCode::FORBIDDEN,
            Json(ErrorResponse {
                error: "File upload is disabled in this room".into(),
            }),
        )
            .into_response();
    }

    if query.total == 0 || query.offset >= query.total {
        return (
            StatusCode::BAD_REQUEST,
            Json(ErrorResponse {
                error: "Invalid upload parameters".into(),
            }),
        )
            .into_response();
    }

    let chunk_len = body.len() as u64;
    if query.offset + chunk_len > query.total {
        return (
            StatusCode::BAD_REQUEST,
            Json(ErrorResponse {
                error: "Chunk exceeds declared file size".into(),
            }),
        )
            .into_response();
    }

    let upload_dir = std::env::var("VIDEO_UPLOAD_DIR")
        .unwrap_or_else(|_| "./uploads".to_string());
    tokio::fs::create_dir_all(&upload_dir).await.ok();

    let safe_name = sanitize_filename(&query.filename);
    let path = PathBuf::from(&upload_dir).join(format!("{room_id}_{safe_name}"));

    let mut file = if query.offset == 0 {
        match File::create(&path).await {
            Ok(f) => f,
            Err(e) => {
                return (
                    StatusCode::INTERNAL_SERVER_ERROR,
                    Json(ErrorResponse {
                        error: format!("Failed to create upload file: {e}"),
                    }),
                )
                    .into_response();
            }
        }
    } else {
        match File::options()
            .write(true)
            .open(&path)
            .await
        {
            Ok(mut f) => {
                if f
                    .seek(std::io::SeekFrom::Start(query.offset))
                    .await
                    .is_err()
                {
                    return (
                        StatusCode::INTERNAL_SERVER_ERROR,
                        Json(ErrorResponse {
                            error: "Failed to seek in upload file".into(),
                        }),
                    )
                        .into_response();
                }
                f
            }
            Err(e) => {
                return (
                    StatusCode::BAD_REQUEST,
                    Json(ErrorResponse {
                        error: format!("Upload session not found — restart upload: {e}"),
                    }),
                )
                    .into_response();
            }
        }
    };

    if let Err(e) = file.write_all(&body).await {
        return (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(ErrorResponse {
                error: format!("Failed to write chunk: {e}"),
            }),
        )
            .into_response();
    }

    let written = query.offset + chunk_len;
    let complete = written >= query.total;

    if complete {
        if let Some(mut room) = state.rooms.get_mut(&room_id) {
            let added_by = query
                .host_key
                .as_deref()
                .filter(|_| can_change_video(&state, room_id, query.host_key.as_deref()))
                .map(|_| "Host".to_string());

            if room_has_video(&room) {
                let item = queue_item_from_local(
                    path.to_string_lossy().to_string(),
                    query.filename.clone(),
                    added_by,
                );
                room.queue.push(item);
                drop(room);
                broadcast_queue(&state, room_id);
                return Json(serde_json::json!({
                    "success": true,
                    "complete": true,
                    "filename": query.filename,
                    "bytes_written": written,
                    "queued": true,
                    "queue_position": state.rooms.get(&room_id).map(|r| r.queue.len()).unwrap_or(0),
                }))
                .into_response();
            }

            clear_remote_video(&mut room);
            room.video_path = Some(path.to_string_lossy().to_string());
            room.video_filename = Some(query.filename.clone());
            drop(room);
            broadcast_queue_and_video(&state, room_id);
        }

        return Json(serde_json::json!({
            "success": true,
            "complete": true,
            "filename": query.filename,
            "bytes_written": written,
            "queued": false,
        }))
        .into_response();
    }

    Json(serde_json::json!({
        "success": true,
        "complete": false,
        "bytes_written": written,
        "total": query.total,
    }))
    .into_response()
}

/// PUT /api/rooms/:id/video/path — host sets video by local filesystem path (no upload).
#[derive(Debug, Deserialize)]
pub struct SetVideoPathRequest {
    pub code: String,
    pub path: String,
    pub host_key: Option<String>,
}

pub async fn set_video_path(
    State(state): State<AppState>,
    Path(room_id): Path<Uuid>,
    Json(body): Json<SetVideoPathRequest>,
) -> impl IntoResponse {
    if !validate_room_access(&state, room_id, &body.code) {
        return (
            StatusCode::FORBIDDEN,
            Json(ErrorResponse {
                error: "Invalid code".into(),
            }),
        )
            .into_response();
    }

    if !can_change_video(&state, room_id, body.host_key.as_deref()) {
        return (
            StatusCode::FORBIDDEN,
            Json(ErrorResponse {
                error: "Only the host can change the video".into(),
            }),
        )
            .into_response();
    }

    let path = PathBuf::from(&body.path);
    if !path.exists() {
        return (
            StatusCode::BAD_REQUEST,
            Json(ErrorResponse {
                error: "Video file not found on server".into(),
            }),
        )
            .into_response();
    }

    let filename = path
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_else(|| "video".into());

    if let Some(mut room) = state.rooms.get_mut(&room_id) {
        clear_remote_video(&mut room);
        room.video_path = Some(body.path);
        room.video_filename = Some(filename.clone());
    }

    Json(serde_json::json!({
        "success": true,
        "filename": filename,
    }))
    .into_response()
}

#[derive(Debug, Deserialize)]
pub struct ResolveVideoRequest {
    pub code: String,
    pub page_url: String,
}

/// POST /api/rooms/:id/video/resolve — find playable video URL from a webpage link.
pub async fn resolve_video(
    State(_state): State<AppState>,
    Path(room_id): Path<Uuid>,
    Json(body): Json<ResolveVideoRequest>,
) -> impl IntoResponse {
    if !validate_room_access(&_state, room_id, &body.code) {
        return (
            StatusCode::FORBIDDEN,
            Json(ErrorResponse {
                error: "Invalid code".into(),
            }),
        )
            .into_response();
    }

    match resolver::resolve_page_url(&body.page_url).await {
        Ok(resolved) => Json(ResolveVideoResponse {
            video_url: resolved.url,
            title: resolved.title,
            is_hls: resolved.is_hls,
            is_embed: resolved.is_embed,
            source: resolved.source,
            qualities: resolved.qualities,
        })
        .into_response(),
        Err(e) => (
            StatusCode::BAD_REQUEST,
            Json(ErrorResponse { error: e }),
        )
            .into_response(),
    }
}

#[derive(Debug, Deserialize)]
pub struct SetVideoUrlRequest {
    pub code: String,
    pub video_url: String,
    pub title: String,
    pub is_hls: bool,
    #[serde(default)]
    pub is_embed: bool,
    #[serde(default)]
    pub qualities: Vec<VideoQualityOption>,
    pub host_key: Option<String>,
    #[serde(default)]
    pub added_by: Option<String>,
}

/// PUT /api/rooms/:id/video/url — use a resolved remote video URL.
pub async fn set_video_url(
    State(state): State<AppState>,
    Path(room_id): Path<Uuid>,
    Json(body): Json<SetVideoUrlRequest>,
) -> impl IntoResponse {
    if !validate_room_access(&state, room_id, &body.code) {
        return (
            StatusCode::FORBIDDEN,
            Json(ErrorResponse {
                error: "Invalid code".into(),
            }),
        )
            .into_response();
    }

    if !can_change_video(&state, room_id, body.host_key.as_deref()) {
        return (
            StatusCode::FORBIDDEN,
            Json(ErrorResponse {
                error: "Only the host can change the video".into(),
            }),
        )
            .into_response();
    }

    let video_url = body.video_url.trim();
    if !video_url.starts_with("http://") && !video_url.starts_with("https://") {
        return (
            StatusCode::BAD_REQUEST,
            Json(ErrorResponse {
                error: "Invalid video URL".into(),
            }),
        )
            .into_response();
    }

    let title = body.title.clone();
    let is_hls = body.is_hls && !body.is_embed;
    let is_embed = body.is_embed;

    let mut queued = false;
    let mut queue_position = 0usize;

    if let Some(mut room) = state.rooms.get_mut(&room_id) {
        if room_has_video(&room) {
            let item = queue_item_from_remote(
                title.clone(),
                video_url.to_string(),
                is_hls,
                is_embed,
                body.qualities.clone(),
                body.added_by.clone(),
            );
            room.queue.push(item);
            queue_position = room.queue.len();
            queued = true;
            drop(room);
            broadcast_queue(&state, room_id);
        } else {
            clear_local_video(&mut room);
            room.video_remote_url = Some(video_url.to_string());
            room.video_is_hls = is_hls;
            room.video_is_embed = is_embed;
            room.video_filename = Some(title.clone());
            room.video_qualities = body.qualities.clone();
            drop(room);
            broadcast_queue_and_video(&state, room_id);
        }
    }

    Json(serde_json::json!({
        "success": true,
        "filename": title,
        "is_hls": is_hls,
        "is_embed": is_embed,
        "queued": queued,
        "queue_position": queue_position,
    }))
    .into_response()
}

#[derive(Debug, Deserialize)]
pub struct AdvanceQueueQuery {
    pub code: String,
    pub host_key: Option<String>,
}

/// POST /api/rooms/:id/queue/next — play the next item in the queue.
pub async fn advance_queue(
    State(state): State<AppState>,
    Path(room_id): Path<Uuid>,
    Query(query): Query<AdvanceQueueQuery>,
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

    if !can_change_video(&state, room_id, query.host_key.as_deref()) {
        return (
            StatusCode::FORBIDDEN,
            Json(ErrorResponse {
                error: "Only the host can change the video".into(),
            }),
        )
            .into_response();
    }

    let next_item = {
        let mut room = match state.rooms.get_mut(&room_id) {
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

        if room.queue.is_empty() {
            // Series binge: empty queue → soft-advance to the next episode.
            let Some(item) = next_series_episode_item(&room) else {
                return Json(serde_json::json!({
                    "success": true,
                    "advanced": false,
                }))
                .into_response();
            };
            apply_queue_item(&mut room, &item);
            Some(item)
        } else {
            let item = room.queue.remove(0);
            apply_queue_item(&mut room, &item);
            Some(item)
        }
    };

    if next_item.is_some() {
        state.update_playback(
            room_id,
            crate::models::PlaybackState {
                time: 0.0,
                playing: true,
            },
        );
        broadcast_queue_and_video(&state, room_id);
    }

    Json(serde_json::json!({
        "success": true,
        "advanced": next_item.is_some(),
    }))
    .into_response()
}

#[derive(Debug, Deserialize)]
pub struct RemoveQueueQuery {
    pub code: String,
    pub host_key: Option<String>,
}

/// DELETE /api/rooms/:id/queue/:item_id — remove an item from the queue.
pub async fn remove_queue_item(
    State(state): State<AppState>,
    Path((room_id, item_id)): Path<(Uuid, String)>,
    Query(query): Query<RemoveQueueQuery>,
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

    if !can_change_video(&state, room_id, query.host_key.as_deref()) {
        return (
            StatusCode::FORBIDDEN,
            Json(ErrorResponse {
                error: "Only the host can change the video".into(),
            }),
        )
            .into_response();
    }

    let removed = {
        let mut room = match state.rooms.get_mut(&room_id) {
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

        let before = room.queue.len();
        room.queue.retain(|item| item.id != item_id);
        before != room.queue.len()
    };

    if !removed {
        return (
            StatusCode::NOT_FOUND,
            Json(ErrorResponse {
                error: "Queue item not found".into(),
            }),
        )
            .into_response();
    }

    broadcast_queue(&state, room_id);

    Json(serde_json::json!({
        "success": true,
        "removed": true,
    }))
    .into_response()
}

/// GET /api/rooms/:id/video — stream video with HTTP Range support.
pub async fn stream_video(
    State(state): State<AppState>,
    Path(room_id): Path<Uuid>,
    Query(query): Query<CodeQuery>,
    headers: HeaderMap,
) -> Response {
    if !validate_room_access(&state, room_id, &query.code) {
        return (
            StatusCode::FORBIDDEN,
            Json(ErrorResponse {
                error: "Invalid code".into(),
            }),
        )
            .into_response();
    }

    let snapshot = state.rooms.get(&room_id).map(|r| {
        (
            r.video_path.clone(),
            r.video_remote_url.clone(),
            r.video_is_hls,
            r.video_qualities.clone(),
        )
    });

    let Some((local_path, remote_url, is_hls, qualities)) = snapshot else {
        return (
            StatusCode::NOT_FOUND,
            Json(ErrorResponse {
                error: "Room not found".into(),
            }),
        )
            .into_response();
    };

    if let Some(path) = local_path {
        return serve_file_with_range(&path, &headers).await;
    }

    if let Some(url) = remote_url {
        let stream_url = query
            .quality_id
            .as_deref()
            .and_then(|id| qualities.iter().find(|q| q.id == id))
            .map(|q| q.url.as_str())
            .unwrap_or(&url);

        if is_hls {
            return proxy_remote_playlist(stream_url, &headers).await;
        }
        return proxy_remote_video(stream_url, &headers).await;
    }

    (
        StatusCode::NOT_FOUND,
        Json(ErrorResponse {
            error: "No video set for this room".into(),
        }),
    )
        .into_response()
}

const PROXY_USER_AGENT: &str = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Safari/537.36";

fn proxy_referer_for(url: &str) -> Option<&'static str> {
    let lower = url.to_lowercase();
    if lower.contains("tiktok") {
        Some("https://www.tiktok.com/")
    } else if lower.contains("vimeo") {
        Some("https://player.vimeo.com/")
    } else {
        None
    }
}

async fn proxy_remote_video(url: &str, headers: &HeaderMap) -> Response {
    let client = reqwest::Client::new();
    let mut req = client
        .get(url)
        .header(header::USER_AGENT, PROXY_USER_AGENT);

    if let Some(referer) = proxy_referer_for(url) {
        req = req.header(header::REFERER, referer);
    }

    if let Some(range) = headers.get(header::RANGE) {
        if let Ok(v) = range.to_str() {
            req = req.header(header::RANGE, v);
        }
    }

    let resp = match req.send().await {
        Ok(r) => r,
        Err(e) => {
            return (
                StatusCode::BAD_GATEWAY,
                Json(ErrorResponse {
                    error: format!("Could not fetch video: {e}"),
                }),
            )
                .into_response();
        }
    };

    let status = StatusCode::from_u16(resp.status().as_u16()).unwrap_or(StatusCode::OK);
    let mut response = Response::new(Body::empty());
    *response.status_mut() = status;

    let out_headers = response.headers_mut();
    for (key, value) in resp.headers() {
        let name = key.as_str();
        if matches!(
            name,
            "content-type"
                | "content-length"
                | "content-range"
                | "accept-ranges"
                | "cache-control"
        ) {
            if let Ok(v) = HeaderValue::from_bytes(value.as_bytes()) {
                out_headers.insert(key, v);
            }
        }
    }

    out_headers.insert(
        header::ACCESS_CONTROL_ALLOW_ORIGIN,
        HeaderValue::from_static("*"),
    );

    let stream = resp.bytes_stream().map(|chunk| {
        chunk.map(Bytes::from).map_err(|e| {
            std::io::Error::new(std::io::ErrorKind::Other, e.to_string())
        })
    });

    *response.body_mut() = Body::from_stream(stream);
    response
}

async fn proxy_remote_playlist(url: &str, _headers: &HeaderMap) -> Response {
    let client = reqwest::Client::new();
    let resp = match client.get(url).send().await {
        Ok(r) => r,
        Err(e) => {
            return (
                StatusCode::BAD_GATEWAY,
                Json(ErrorResponse {
                    error: format!("Could not fetch playlist: {e}"),
                }),
            )
                .into_response();
        }
    };

    let body = match resp.bytes().await {
        Ok(b) => b,
        Err(e) => {
            return (
                StatusCode::BAD_GATEWAY,
                Json(ErrorResponse {
                    error: format!("Could not read playlist: {e}"),
                }),
            )
                .into_response();
        }
    };

    let mut response = Response::new(Body::from(body));
    *response.status_mut() = StatusCode::OK;
    response.headers_mut().insert(
        header::CONTENT_TYPE,
        HeaderValue::from_static("application/vnd.apple.mpegurl"),
    );
    response
}

/// Efficient range-aware file streaming for large videos (10GB+).
/// Reads only the requested byte range — no full-file buffering.
async fn serve_file_with_range(path: &str, headers: &HeaderMap) -> Response {
    let file = match File::open(path).await {
        Ok(f) => f,
        Err(_) => {
            return (StatusCode::NOT_FOUND, "Video file not found").into_response();
        }
    };

    let metadata = match file.metadata().await {
        Ok(m) => m,
        Err(_) => {
            return (StatusCode::INTERNAL_SERVER_ERROR, "Cannot read file metadata").into_response();
        }
    };

    let file_size = metadata.len();
    let mime = video_content_type(path);

    let range_header = headers
        .get(header::RANGE)
        .and_then(|v| v.to_str().ok())
        .and_then(parse_range);

    match range_header {
        Some((start, end)) => {
            let end = end.min(file_size.saturating_sub(1));
            let length = end - start + 1;

            let mut file = file;
            if file.seek(std::io::SeekFrom::Start(start)).await.is_err() {
                return (StatusCode::INTERNAL_SERVER_ERROR, "Seek failed").into_response();
            }

            let limited = file.take(length);
            let stream = ReaderStream::new(limited);
            let body = Body::from_stream(stream);

            let mut resp = Response::new(body);
            *resp.status_mut() = StatusCode::PARTIAL_CONTENT;
            let headers = resp.headers_mut();
            headers.insert(
                header::CONTENT_TYPE,
                HeaderValue::from_str(&mime).unwrap_or(HeaderValue::from_static("video/mp4")),
            );
            headers.insert(
                header::ACCEPT_RANGES,
                HeaderValue::from_static("bytes"),
            );
            headers.insert(
                header::CONTENT_LENGTH,
                HeaderValue::from_str(&length.to_string()).unwrap(),
            );
            headers.insert(
                header::CONTENT_RANGE,
                HeaderValue::from_str(&format!("bytes {start}-{end}/{file_size}")).unwrap(),
            );
            resp
        }
        None => {
            let stream = ReaderStream::new(file);
            let body = Body::from_stream(stream);

            let mut resp = Response::new(body);
            *resp.status_mut() = StatusCode::OK;
            let headers = resp.headers_mut();
            headers.insert(
                header::CONTENT_TYPE,
                HeaderValue::from_str(&mime).unwrap_or(HeaderValue::from_static("video/mp4")),
            );
            headers.insert(
                header::ACCEPT_RANGES,
                HeaderValue::from_static("bytes"),
            );
            headers.insert(
                header::CONTENT_LENGTH,
                HeaderValue::from_str(&file_size.to_string()).unwrap(),
            );
            resp
        }
    }
}

/// Parse `bytes=start-end` Range header.
fn parse_range(header: &str) -> Option<(u64, u64)> {
    let header = header.strip_prefix("bytes=")?;
    let (start_str, end_str) = header.split_once('-')?;
    let start: u64 = start_str.parse().ok()?;
    let end: u64 = if end_str.is_empty() {
        u64::MAX
    } else {
        end_str.parse().ok()?
    };
    Some((start, end))
}

/// Map file extension to video MIME type for correct browser playback.
fn video_content_type(path: &str) -> String {
    let ext = path
        .rsplit_once('.')
        .map(|(_, e)| e.to_ascii_lowercase())
        .unwrap_or_default();

    let mime = match ext.as_str() {
        "mp4" | "m4v" => "video/mp4",
        "webm" => "video/webm",
        "ogv" | "ogg" => "video/ogg",
        "mov" | "qt" | "movie" => "video/quicktime",
        "avi" => "video/x-msvideo",
        "wmv" => "video/x-ms-wmv",
        "mkv" => "video/x-matroska",
        "flv" => "video/x-flv",
        "f4v" => "video/x-f4v",
        "ts" | "m2ts" | "mts" => "video/mp2t",
        "3gp" => "video/3gpp",
        "3g2" => "video/3gpp2",
        "asf" => "video/x-ms-asf",
        "mpeg" | "mpg" | "mpe" | "mp2" | "vob" => "video/mpeg",
        "divx" => "video/divx",
        "rm" | "rmvb" => "application/vnd.rn-realmedia-vbr",
        _ => from_path(path)
            .first_raw()
            .unwrap_or("application/octet-stream"),
    };

    mime.to_string()
}

fn sanitize_filename(name: &str) -> String {
    name.chars()
        .map(|c| {
            if c.is_alphanumeric() || c == '.' || c == '-' || c == '_' {
                c
            } else {
                '_'
            }
        })
        .collect()
}

use axum::{
    extract::{Path, Query, State},
    http::StatusCode,
    response::IntoResponse,
    Json,
};
use serde::Deserialize;
use serde_json::Value;
use uuid::Uuid;

use crate::models::ErrorResponse;
use crate::rooms::validate_room_access;
use crate::state::AppState;

const GIPHY_BASE: &str = "https://api.giphy.com/v1/gifs";

#[derive(Debug, Deserialize)]
pub struct RoomGiphyQuery {
    pub code: String,
    #[serde(default)]
    pub q: Option<String>,
    #[serde(default = "default_limit")]
    pub limit: u32,
}

fn default_limit() -> u32 {
    20
}

/// GET /api/rooms/:id/giphy — search/trending via the host's shared Giphy key.
pub async fn room_giphy(
    State(state): State<AppState>,
    Path(room_id): Path<Uuid>,
    Query(query): Query<RoomGiphyQuery>,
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

    let (enabled, api_key) = match state.rooms.get(&room_id) {
        Some(room) => (room.gif_library_enabled, room.giphy_api_key.clone()),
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

    if !enabled {
        return (
            StatusCode::FORBIDDEN,
            Json(ErrorResponse {
                error: "GIF library is not shared in this room".into(),
            }),
        )
            .into_response();
    }

    let Some(api_key) = api_key.filter(|k| !k.trim().is_empty()) else {
        return (
            StatusCode::FORBIDDEN,
            Json(ErrorResponse {
                error: "GIF library is not shared in this room".into(),
            }),
        )
            .into_response();
    };

    let limit = query.limit.clamp(1, 50);
    let search = query
        .q
        .as_ref()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());

    let url = match &search {
        Some(q) => format!(
            "{GIPHY_BASE}/search?api_key={}&q={}&limit={limit}&rating=g&lang=da",
            urlencoding_approx(&api_key),
            urlencoding_approx(q),
        ),
        None => format!(
            "{GIPHY_BASE}/trending?api_key={}&limit={limit}&rating=g",
            urlencoding_approx(&api_key),
        ),
    };

    let client = reqwest::Client::new();
    let res = match client
        .get(&url)
        .header(
            reqwest::header::USER_AGENT,
            "Oxidesync/0.1 (+https://oxidesync.app)",
        )
        .header(reqwest::header::ACCEPT, "application/json")
        .send()
        .await
    {
        Ok(r) => r,
        Err(e) => {
            return (
                StatusCode::BAD_GATEWAY,
                Json(ErrorResponse {
                    error: format!("Giphy request failed: {e}"),
                }),
            )
                .into_response();
        }
    };

    if !res.status().is_success() {
        let status = res.status();
        return (
            StatusCode::BAD_GATEWAY,
            Json(ErrorResponse {
                error: if status.as_u16() == 401 || status.as_u16() == 403 {
                    "Invalid Giphy API key".into()
                } else {
                    format!("Could not fetch GIFs ({status})")
                },
            }),
        )
            .into_response();
    }

    let body = match res.text().await {
        Ok(t) => t,
        Err(_) => {
            return (
                StatusCode::BAD_GATEWAY,
                Json(ErrorResponse {
                    error: "Invalid Giphy response".into(),
                }),
            )
                .into_response();
        }
    };

    let parsed: Value = match serde_json::from_str(&body) {
        Ok(v) => v,
        Err(_) => {
            return (
                StatusCode::BAD_GATEWAY,
                Json(ErrorResponse {
                    error: "Invalid Giphy response".into(),
                }),
            )
                .into_response();
        }
    };

    let mapped: Vec<Value> = parsed
        .get("data")
        .and_then(|d| d.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(map_gif)
                .collect::<Vec<_>>()
        })
        .unwrap_or_default();

    Json(serde_json::json!({ "data": mapped })).into_response()
}

fn map_gif(raw: &Value) -> Option<Value> {
    let id = raw.get("id")?.as_str()?;
    let title = raw
        .get("title")
        .and_then(|t| t.as_str())
        .unwrap_or("GIF");
    let images = raw.get("images")?;

    let url = images
        .pointer("/downsized_medium/url")
        .or_else(|| images.pointer("/downsized/url"))
        .or_else(|| images.pointer("/fixed_height_small/url"))
        .and_then(|v| v.as_str())?;

    let preview = images
        .pointer("/preview_gif/url")
        .or_else(|| images.pointer("/fixed_height_small/url"))
        .or_else(|| images.pointer("/downsized/url"))
        .and_then(|v| v.as_str())?;

    Some(serde_json::json!({
        "id": id,
        "title": title,
        "url": url,
        "previewUrl": preview,
    }))
}

/// Minimal URL encoding for query values (api key + search text).
fn urlencoding_approx(value: &str) -> String {
    let mut out = String::with_capacity(value.len());
    for b in value.bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(b as char);
            }
            _ => out.push_str(&format!("%{b:02X}")),
        }
    }
    out
}

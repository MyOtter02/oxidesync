use std::net::{IpAddr, SocketAddr};

use axum::{extract::ConnectInfo, http::StatusCode, response::IntoResponse, Json};
use serde::Deserialize;

#[derive(Deserialize)]
pub struct OpenExternalRequest {
    url: String,
}

fn is_loopback(addr: &SocketAddr) -> bool {
    match addr.ip() {
        IpAddr::V4(v4) => v4.is_loopback(),
        IpAddr::V6(v6) => v6.is_loopback(),
    }
}

fn is_allowed_url(url: &str) -> bool {
    url.starts_with("https://")
        || url.starts_with("http://")
        || url.starts_with("mailto:")
        || url.starts_with("tel:")
}

pub async fn open_external(
    ConnectInfo(addr): ConnectInfo<SocketAddr>,
    Json(body): Json<OpenExternalRequest>,
) -> impl IntoResponse {
    if !is_loopback(&addr) {
        return StatusCode::FORBIDDEN;
    }

    let url = body.url.trim();
    if url.is_empty() || !is_allowed_url(url) {
        return StatusCode::BAD_REQUEST;
    }

    match open::that(url) {
        Ok(()) => StatusCode::NO_CONTENT,
        Err(e) => {
            tracing::warn!("open_external failed for {url}: {e}");
            StatusCode::INTERNAL_SERVER_ERROR
        }
    }
}

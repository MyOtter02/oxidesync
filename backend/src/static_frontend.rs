use std::path::{Path, PathBuf};

use axum::{
    extract::Request,
    http::{header, StatusCode},
    response::{IntoResponse, Response},
};
use tokio::fs;

pub fn static_dir() -> Option<PathBuf> {
    std::env::var("STATIC_FRONTEND_DIR")
        .ok()
        .map(PathBuf::from)
        .filter(|path| path.is_dir())
}

pub async fn serve_static(request: Request) -> Response {
    let Some(dir) = static_dir() else {
        return (
            StatusCode::NOT_FOUND,
            "Static frontend not configured (set STATIC_FRONTEND_DIR)",
        )
            .into_response();
    };

    let path = request.uri().path();
    if path.starts_with("/api") || path.starts_with("/ws") {
        return StatusCode::NOT_FOUND.into_response();
    }

    if let Some(response) = try_file(&dir, path).await {
        return response;
    }

    if path.starts_with("/watch/") {
        let watch_index = dir.join("watch/index.html");
        if watch_index.is_file() {
            return file_response(&watch_index).await;
        }
    }

    if path.starts_with("/solo/watch/") {
        let solo_watch = dir.join("solo/watch/index.html");
        if solo_watch.is_file() {
            return file_response(&solo_watch).await;
        }
    }

    let index = dir.join("index.html");
    if index.is_file() {
        return file_response(&index).await;
    }

    StatusCode::NOT_FOUND.into_response()
}

async fn try_file(dir: &Path, uri_path: &str) -> Option<Response> {
    let trimmed = uri_path.trim_start_matches('/');
    if trimmed.is_empty() {
        let index = dir.join("index.html");
        return if index.is_file() {
            Some(file_response(&index).await)
        } else {
            None
        };
    }

    let direct = dir.join(trimmed);
    if direct.is_file() {
        return Some(file_response(&direct).await);
    }

    if !trimmed.contains('.') {
        let as_dir = dir.join(trimmed).join("index.html");
        if as_dir.is_file() {
            return Some(file_response(&as_dir).await);
        }
    }

    None
}

async fn file_response(path: &Path) -> Response {
    match fs::read(path).await {
        Ok(bytes) => {
            let mime = mime_guess::from_path(path)
                .first_or_octet_stream()
                .to_string();
            (
                StatusCode::OK,
                [(header::CONTENT_TYPE, mime)],
                bytes,
            )
                .into_response()
        }
        Err(_) => StatusCode::NOT_FOUND.into_response(),
    }
}

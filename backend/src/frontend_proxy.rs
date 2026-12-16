use std::time::Duration;

use axum::body::{Body, Bytes};
use axum::extract::{Request, State};
use axum::http::{HeaderValue, StatusCode};
use axum::response::{IntoResponse, Response};
use futures::StreamExt;
use reqwest::Client;

use crate::state::AppState;
use crate::static_frontend;

fn frontend_url() -> String {
    std::env::var("FRONTEND_URL").unwrap_or_else(|_| "http://127.0.0.1:3000".to_string())
}

pub fn frontend_origin() -> String {
    frontend_url().trim_end_matches('/').to_string()
}

/// Wait until the app can serve pages through the tunnel target.
pub async fn wait_for_frontend() -> Result<(), String> {
    if static_frontend::static_dir().is_some() {
        return Ok(());
    }

    let origin = frontend_origin();
    let client = Client::builder()
        .timeout(Duration::from_secs(2))
        .build()
        .map_err(|e| e.to_string())?;

    for _ in 0..30 {
        if client
            .get(&origin)
            .send()
            .await
            .map(|r| r.status().is_success() || r.status().is_redirection())
            .unwrap_or(false)
        {
            return Ok(());
        }
        tokio::time::sleep(Duration::from_millis(500)).await;
    }

    Err(format!(
        "Frontend is not responding at {origin} — start it with: cd frontend && npm run dev"
    ))
}

/// Proxy page and asset requests to the Next.js frontend.
pub async fn proxy_to_frontend(
    State(_state): State<AppState>,
    request: Request,
) -> Response {
    tracing::debug!("Proxying {} {}", request.method(), request.uri());

    let client = Client::builder()
        .redirect(reqwest::redirect::Policy::limited(5))
        .build()
        .unwrap_or_else(|_| Client::new());

    let origin = frontend_origin();
    let path_and_query = request
        .uri()
        .path_and_query()
        .map(|pq| pq.as_str())
        .unwrap_or("/");
    let url = format!("{origin}{path_and_query}");

    let method = request.method().clone();
    let (parts, body) = request.into_parts();

    let body_bytes = match axum::body::to_bytes(body, 64 * 1024 * 1024).await {
        Ok(b) => b,
        Err(_) => {
            return (StatusCode::BAD_REQUEST, "Request body too large").into_response();
        }
    };

    let mut req = client.request(method, &url).body(body_bytes);

    for (key, value) in parts.headers.iter() {
        let name = key.as_str();
        if matches!(
            name,
            "host"
                | "connection"
                | "transfer-encoding"
                | "upgrade"
                | "sec-websocket-key"
                | "sec-websocket-version"
                | "sec-websocket-protocol"
                | "sec-websocket-extensions"
        ) {
            continue;
        }
        req = req.header(key, value);
    }

    let upstream = match req.send().await {
        Ok(r) => r,
        Err(e) => {
            return (
                StatusCode::BAD_GATEWAY,
                format!("Frontend proxy error — is npm run dev running? ({e})"),
            )
                .into_response();
        }
    };

    let status =
        StatusCode::from_u16(upstream.status().as_u16()).unwrap_or(StatusCode::BAD_GATEWAY);
    let mut response = Response::new(Body::empty());
    *response.status_mut() = status;

    let out_headers = response.headers_mut();
    for (key, value) in upstream.headers() {
        let name = key.as_str();
        if matches!(name, "connection" | "transfer-encoding" | "keep-alive") {
            continue;
        }
        if let Ok(v) = HeaderValue::from_bytes(value.as_bytes()) {
            out_headers.insert(key, v);
        }
    }

    let stream = upstream.bytes_stream().map(|chunk| {
        chunk.map(Bytes::from).map_err(|e| {
            std::io::Error::new(std::io::ErrorKind::Other, e.to_string())
        })
    });

    *response.body_mut() = Body::from_stream(stream);
    response
}

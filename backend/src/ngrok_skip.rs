use axum::{
    extract::Request,
    http::{header, HeaderMap, Method, Uri},
    middleware::Next,
    response::{IntoResponse, Redirect, Response},
};

pub const SKIP_PARAM: &str = "ngrok-skip-browser-warning";

pub fn share_url_with_skip(public_url: &str, path: &str, query: &str) -> String {
    let base = public_url.trim_end_matches('/');
    let separator = if query.is_empty() { "?" } else { "&" };
    format!("{base}{path}?{query}{separator}{SKIP_PARAM}=1")
}

fn is_ngrok_request(headers: &HeaderMap) -> bool {
    headers
        .get(header::HOST)
        .and_then(|v| v.to_str().ok())
        .or_else(|| headers.get("x-forwarded-host").and_then(|v| v.to_str().ok()))
        .map(|h| h.contains("ngrok"))
        .unwrap_or(false)
}

fn query_has_skip(query: Option<&str>) -> bool {
    query.is_some_and(|q| {
        q.split('&').any(|part| {
            part == SKIP_PARAM || part.starts_with(&format!("{SKIP_PARAM}="))
        })
    })
}

fn append_skip_query(uri: &Uri) -> String {
    let path = uri.path();
    let query = uri.query().unwrap_or("");
    let new_query = if query.is_empty() {
        format!("{SKIP_PARAM}=1")
    } else {
        format!("{query}&{SKIP_PARAM}=1")
    };
    format!("{path}?{new_query}")
}

fn is_document_navigation(headers: &HeaderMap, path: &str) -> bool {
    if let Some(dest) = headers.get("sec-fetch-dest").and_then(|v| v.to_str().ok()) {
        return dest == "document";
    }

    if path.starts_with("/_next/") || path == "/favicon.ico" {
        return false;
    }

    !path
        .rsplit('/')
        .next()
        .is_some_and(|segment| segment.contains('.'))
}

/// Redirect browser page loads on ngrok hosts to include the skip-warning query param.
pub async fn redirect_middleware(request: Request, next: Next) -> Response {
    if *request.method() != Method::GET {
        return next.run(request).await;
    }

    let path = request.uri().path();
    if path.starts_with("/api/") || path.starts_with("/ws/") || path == "/health" {
        return next.run(request).await;
    }

    if !is_ngrok_request(request.headers()) {
        return next.run(request).await;
    }

    if request.headers().contains_key(SKIP_PARAM) {
        return next.run(request).await;
    }

    if query_has_skip(request.uri().query()) {
        return next.run(request).await;
    }

    if !is_document_navigation(request.headers(), path) {
        return next.run(request).await;
    }

    let target = append_skip_query(request.uri());
    Redirect::temporary(&target).into_response()
}

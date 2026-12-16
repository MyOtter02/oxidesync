//! Generic JSON upstream proxy for stream plugins.
//!
//! Plugins declare `upstreamHosts` in `plugins/registry.json`. The desktop
//! webview calls `/api/upstream-json?url=…` so provider-specific CORS rules
//! stay out of core UI — only an allowlist lives here.

use axum::{
    extract::Query,
    http::StatusCode,
    response::IntoResponse,
    Json,
};
use serde::Deserialize;
use serde_json::{json, Value};
use std::collections::HashSet;
use std::path::PathBuf;
use std::sync::OnceLock;
use std::time::Duration;

#[derive(Debug, Deserialize)]
pub struct UpstreamQuery {
    /// Absolute https URL to fetch (JSON body returned as-is).
    pub url: String,
}

fn registry_path() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../plugins/registry.json")
}

fn allowed_hosts() -> &'static HashSet<String> {
    static HOSTS: OnceLock<HashSet<String>> = OnceLock::new();
    HOSTS.get_or_init(|| {
        let mut set = HashSet::new();
        let path = registry_path();
        if let Ok(text) = std::fs::read_to_string(&path) {
            if let Ok(value) = serde_json::from_str::<Value>(&text) {
                if let Some(plugins) = value.get("plugins").and_then(|p| p.as_array()) {
                    for plugin in plugins {
                        if let Some(hosts) =
                            plugin.get("upstreamHosts").and_then(|h| h.as_array())
                        {
                            for host in hosts {
                                if let Some(h) = host.as_str() {
                                    let n = h.trim().to_lowercase();
                                    if !n.is_empty() {
                                        set.insert(n);
                                    }
                                }
                            }
                        }
                        // Also allow homepage host when upstreamHosts omitted.
                        if let Some(home) = plugin.get("homepage").and_then(|h| h.as_str()) {
                            if let Ok(u) = reqwest::Url::parse(home) {
                                if let Some(host) = u.host_str() {
                                    set.insert(host.to_lowercase());
                                }
                            }
                        }
                    }
                }
            }
        }
        set
    })
}

fn host_allowed(url: &reqwest::Url) -> bool {
    let Some(host) = url.host_str() else {
        return false;
    };
    let host = host.to_lowercase();
    let allow = allowed_hosts();
    if allow.is_empty() {
        // Fail closed if registry could not be read.
        return false;
    }
    allow.contains(&host)
        || allow
            .iter()
            .any(|a| host == *a || host.ends_with(&format!(".{a}")))
}

fn http_client() -> reqwest::Client {
    let mut builder = reqwest::Client::builder()
        .timeout(Duration::from_secs(25))
        .redirect(reqwest::redirect::Policy::limited(5))
        .user_agent(
            "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 \
             (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
        );
    // Desktop plugin JSON fetches share the same privacy egress as TV Chromium.
    if let (Some(proxy), _) = crate::egress_config::read_egress_settings() {
        match reqwest::Proxy::all(&proxy) {
            Ok(p) => {
                builder = builder.proxy(p);
            }
            Err(err) => {
                tracing::warn!("Invalid egress proxy for upstream-json: {err}");
            }
        }
    }
    builder.build().unwrap_or_else(|_| reqwest::Client::new())
}

/// GET /api/upstream-json?url=https://…
pub async fn upstream_json(
    Query(query): Query<UpstreamQuery>,
) -> Result<impl IntoResponse, (StatusCode, Json<Value>)> {
    let raw = query.url.trim();
    if raw.is_empty() || raw.len() > 2048 {
        return Err((
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": "Missing or invalid url" })),
        ));
    }
    let url = reqwest::Url::parse(raw).map_err(|_| {
        (
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": "url must be absolute" })),
        )
    })?;
    if url.scheme() != "https" && url.scheme() != "http" {
        return Err((
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": "Only http(s) upstream URLs are allowed" })),
        ));
    }
    if !host_allowed(&url) {
        return Err((
            StatusCode::FORBIDDEN,
            Json(json!({
                "error": "Host not allowlisted in plugins/registry.json upstreamHosts"
            })),
        ));
    }

    let referer = format!("{}://{}/", url.scheme(), url.host_str().unwrap_or(""));
    let res = http_client()
        .get(url)
        .header("Accept", "application/json")
        .header("Referer", &referer)
        .send()
        .await
        .map_err(|e| {
            (
                StatusCode::BAD_GATEWAY,
                Json(json!({ "error": format!("Upstream failed: {e}") })),
            )
        })?;

    let status =
        StatusCode::from_u16(res.status().as_u16()).unwrap_or(StatusCode::BAD_GATEWAY);
    let body = res.text().await.map_err(|e| {
        (
            StatusCode::BAD_GATEWAY,
            Json(json!({ "error": format!("Upstream body read failed: {e}") })),
        )
    })?;
    let value: Value = serde_json::from_str(&body).unwrap_or_else(|_| {
        json!({ "error": "Invalid JSON from upstream", "raw": body })
    });
    if !status.is_success() {
        return Err((status, Json(value)));
    }
    Ok(Json(value))
}

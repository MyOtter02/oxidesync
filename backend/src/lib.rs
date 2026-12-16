mod auth;
mod catalog;
mod cleanup;
mod cli_env;
mod egress_config;
mod frontend_proxy;
mod giphy;
mod homebrew_setup;
mod letterboxd;
mod ngrok_bin;
mod ngrok_skip;
mod open_external;
mod models;
mod queue;
mod resolver;
mod upstream_proxy;
mod rooms;
mod state;
mod static_frontend;
mod tunnel;
mod tv_proxy;
mod tv_setup;
mod video;
mod warp;
mod websocket;

use std::net::SocketAddr;
use std::sync::Arc;
use std::time::Duration;

use axum::{
    extract::{DefaultBodyLimit, State},
    middleware,
    response::IntoResponse,
    routing::{delete, get, post, put},
    Router,
};
use state::AppState;
use tower::ServiceBuilder;
use tower_http::{
    cors::{Any, CorsLayer},
    limit::RequestBodyLimitLayer,
    trace::TraceLayer,
};
use tracing_subscriber::{layer::SubscriberExt, util::SubscriberInitExt};

async fn frontend_fallback(
    State(state): State<AppState>,
    request: axum::http::Request<axum::body::Body>,
) -> axum::response::Response {
    if static_frontend::static_dir().is_some() {
        static_frontend::serve_static(request).await
    } else {
        frontend_proxy::proxy_to_frontend(State(state), request).await
    }
}

#[derive(Clone)]
struct RateLimiter {
    requests: Arc<dashmap::DashMap<String, (u32, std::time::Instant)>>,
    max_requests: u32,
    window: Duration,
}

impl RateLimiter {
    fn new(max_requests: u32, window: Duration) -> Self {
        Self {
            requests: Arc::new(dashmap::DashMap::new()),
            max_requests,
            window,
        }
    }

    fn check(&self, key: &str) -> bool {
        let now = std::time::Instant::now();
        let mut entry = self.requests.entry(key.to_string()).or_insert((0, now));
        if now.duration_since(entry.1) > self.window {
            *entry = (1, now);
            return true;
        }
        if entry.0 >= self.max_requests {
            return false;
        }
        entry.0 += 1;
        true
    }
}

async fn rate_limit_middleware(
    axum::extract::ConnectInfo(addr): axum::extract::ConnectInfo<SocketAddr>,
    axum::extract::State(limiter): axum::extract::State<RateLimiter>,
    request: axum::http::Request<axum::body::Body>,
    next: middleware::Next,
) -> axum::response::Response {
    let path = request.uri().path();
    // Only throttle API traffic. Static UI, assets, and websockets must stay free
    // so Solo tab navigation (and Next static loads) cannot 429.
    let limit_api = path.starts_with("/api/") && !path.contains("/video/chunk");
    if !limit_api {
        return next.run(request).await;
    }

    let ip = addr.ip().to_string();
    if !limiter.check(&ip) {
        return axum::http::StatusCode::TOO_MANY_REQUESTS.into_response();
    }
    next.run(request).await
}

const PORT_FALLBACK_RANGE: u16 = 100;

fn base_url_for_port(requested: u16, bound: u16, configured: Option<String>) -> String {
    let fallback = format!("http://127.0.0.1:{bound}");
    let Some(url) = configured else {
        return fallback;
    };
    if bound == requested {
        return url;
    }
    if url.contains(&format!(":{requested}")) {
        return url.replace(&format!(":{requested}"), &format!(":{bound}"));
    }
    fallback
}

async fn bind_with_fallback(
    host: &str,
    preferred: u16,
) -> Result<(tokio::net::TcpListener, u16), std::io::Error> {
    let mut last_err = None;

    for offset in 0..PORT_FALLBACK_RANGE {
        let port = preferred.saturating_add(offset);
        let addr: SocketAddr = format!("{host}:{port}")
            .parse()
            .expect("Invalid address");

        match tokio::net::TcpListener::bind(addr).await {
            Ok(listener) => {
                if offset > 0 {
                    tracing::warn!("Port {preferred} is in use — using {port}");
                }
                return Ok((listener, port));
            }
            Err(e) if e.kind() == std::io::ErrorKind::AddrInUse => {
                last_err = Some(e);
            }
            Err(e) => return Err(e),
        }
    }

    Err(last_err.unwrap_or_else(|| {
        std::io::Error::new(
            std::io::ErrorKind::AddrInUse,
            format!(
                "No available port in range {preferred}–{}",
                preferred.saturating_add(PORT_FALLBACK_RANGE - 1)
            ),
        )
    }))
}

fn init_tracing() {
    let _ = tracing_subscriber::registry()
        .with(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "watchparty_backend=info,tower_http=info".into()),
        )
        .with(tracing_subscriber::fmt::layer())
        .try_init();
}

/// Start the Oxidesync HTTP + WebSocket server (reads HOST, PORT, BASE_URL, etc. from env).
pub async fn run() {
    init_tracing();

    let host = std::env::var("HOST").unwrap_or_else(|_| "0.0.0.0".to_string());
    let preferred_port: u16 = std::env::var("PORT")
        .ok()
        .and_then(|p| p.parse().ok())
        .unwrap_or(8080);
    let configured_base_url = std::env::var("BASE_URL").ok();

    let (listener, port) = bind_with_fallback(&host, preferred_port)
        .await
        .expect("Could not bind backend to a port");

    let base_url = base_url_for_port(preferred_port, port, configured_base_url);

    let state = AppState::new(base_url);
    tunnel::spawn_watchdog(state.clone());

    let rate_limiter = RateLimiter::new(120, Duration::from_secs(60));

    let cors = CorsLayer::new()
        .allow_origin(Any)
        .allow_methods(Any)
        .allow_headers(Any);

    let api_routes = Router::new()
        .route("/open-external", post(open_external::open_external))
        .route("/catalog/home", get(catalog::catalog_home))
        .route("/catalog/search", get(catalog::catalog_search))
        .route("/catalog/anime", get(catalog::catalog_anime))
        .route("/catalog/discover", get(catalog::catalog_discover))
        .route("/catalog/genre", get(catalog::catalog_genre))
        .route(
            "/catalog/tv/{id}/season/{season}",
            get(catalog::catalog_tv_season),
        )
        .route(
            "/catalog/{media}/{id}/recommendations",
            get(catalog::catalog_recommendations),
        )
        .route(
            "/catalog/{media}/{id}/similar",
            get(catalog::catalog_similar),
        )
        .route("/catalog/{media}/{id}", get(catalog::catalog_detail))
        .route("/letterboxd/rss", get(letterboxd::letterboxd_rss))
        .route("/letterboxd/films", get(letterboxd::letterboxd_films))
        .route("/letterboxd/ratings", get(letterboxd::letterboxd_ratings))
        .route("/letterboxd/reviews", get(letterboxd::letterboxd_reviews))
        .route("/upstream-json", get(upstream_proxy::upstream_json))
        .route("/rooms", post(rooms::create_room))
        .route("/join/{code}", get(rooms::resolve_code))
        .route("/rooms/{id}", get(rooms::get_room))
        .route("/rooms/{id}/video", get(video::stream_video))
        .route(
            "/rooms/{id}/video",
            post(video::upload_video).layer(DefaultBodyLimit::disable()),
        )
        .route(
            "/rooms/{id}/video/chunk",
            post(video::upload_video_chunk).layer(DefaultBodyLimit::disable()),
        )
        .route("/rooms/{id}/video/path", put(video::set_video_path))
        .route("/rooms/{id}/video/resolve", post(video::resolve_video))
        .route("/rooms/{id}/video/url", put(video::set_video_url))
        .route("/rooms/{id}/queue/next", post(video::advance_queue))
        .route(
            "/rooms/{id}/queue/{item_id}",
            delete(video::remove_queue_item),
        )
        .route("/rooms/{id}/close", post(rooms::close_room))
        .route("/rooms/{id}/giphy", get(giphy::room_giphy))
        .route("/tv-proxy/status", get(tv_proxy::tv_proxy_status))
        .route("/tv-proxy/start", post(tv_proxy::tv_proxy_start))
        .route("/tv-proxy/stop", post(tv_proxy::tv_proxy_stop))
        .route("/tv-proxy/browser", post(tv_proxy::tv_proxy_set_browser))
        .route(
            "/tv-proxy/browser/install",
            post(tv_proxy::tv_proxy_install_browser),
        )
        .route(
            "/tv-proxy/browser/install/status",
            get(tv_proxy::tv_proxy_install_browser_status),
        )
        .route("/tv-proxy/egress", post(tv_proxy::tv_proxy_set_egress))
        .route("/privacy/warp", get(warp::warp_status))
        .route("/privacy/warp/install", post(warp::warp_install))
        .route(
            "/privacy/warp/install/status",
            get(warp::warp_install_status),
        )
        .route("/privacy/warp/connect", post(warp::warp_connect))
        .route("/privacy/warp/disconnect", post(warp::warp_disconnect))
        .route("/setup/homebrew", get(homebrew_setup::brew_setup_status))
        .route(
            "/setup/homebrew/install",
            post(homebrew_setup::brew_setup_install),
        )
        .route(
            "/setup/homebrew/install/status",
            get(homebrew_setup::brew_setup_install_status),
        )
        .route("/tv-setup/cli/status", get(tv_setup::tv_setup_cli_status))
        .route("/tv-setup/cli/install", post(tv_setup::tv_setup_cli_install))
        .route("/tv-setup/pair", post(tv_setup::tv_setup_pair_device))
        .route("/tv-setup/install-app", post(tv_setup::tv_setup_install_app))
        .route(
            "/tv-setup/send-mac-ip",
            post(tv_setup::tv_setup_send_mac_ip),
        )
        .route("/tv-setup/app-version", get(tv_setup::tv_setup_app_version))
        .route("/tv-setup/devices", get(tv_setup::tv_setup_list_devices))
        .route(
            "/tv-setup/devices/remove",
            post(tv_setup::tv_setup_remove_device),
        )
        .route("/tv-setup/play", post(tv_setup::tv_setup_play_on_tv))
        .route("/tv-setup/stop", post(tv_setup::tv_setup_stop_cast))
        .route("/tv-setup/ping", post(tv_setup::tv_setup_ping))
        .route(
            "/tv-setup/dev-credentials",
            get(tv_setup::tv_setup_dev_credentials),
        )
        .route(
            "/tv-setup/reachability",
            get(tv_setup::tv_setup_reachability),
        )
        .layer(RequestBodyLimitLayer::new(50 * 1024 * 1024 * 1024));

    let app = Router::new()
        .nest("/api", api_routes)
        .route("/ws/rooms/{id}", get(websocket::ws_handler))
        .route("/health", get(|| async { "ok" }))
        .fallback(frontend_fallback)
        .layer(middleware::from_fn(ngrok_skip::redirect_middleware))
        .layer(middleware::from_fn_with_state(
            rate_limiter.clone(),
            rate_limit_middleware,
        ))
        .layer(
            ServiceBuilder::new()
                .layer(TraceLayer::new_for_http())
                .layer(cors),
        )
        .with_state(state);

    tracing::info!("Oxidesync backend listening on {host}:{port}");

    axum::serve(listener, app.into_make_service_with_connect_info::<SocketAddr>())
        .await
        .expect("backend server stopped unexpectedly");
}

use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::Duration;

use tauri::{Manager, RunEvent};

struct BackendTask(Mutex<Option<tauri::async_runtime::JoinHandle<()>>>);

const DEFAULT_PORT: u16 = 8080;
const PORT_SCAN_RANGE: u16 = 100;

#[cfg(target_os = "windows")]
const NGROK_BUNDLE_NAMES: &[&str] = &["ngrok.exe"];
#[cfg(all(target_os = "macos", target_arch = "aarch64"))]
const NGROK_BUNDLE_NAMES: &[&str] = &["ngrok-darwin-arm64", "ngrok"];
#[cfg(all(target_os = "macos", not(target_arch = "aarch64")))]
const NGROK_BUNDLE_NAMES: &[&str] = &["ngrok", "ngrok-darwin-arm64"];

fn is_port_bindable(port: u16) -> bool {
    std::net::TcpListener::bind(("127.0.0.1", port)).is_ok()
}

async fn resolve_backend_port(preferred: u16) -> u16 {
    for offset in 0..PORT_SCAN_RANGE {
        let port = preferred.saturating_add(offset);
        let url = format!("http://127.0.0.1:{port}");
        // Only reuse a backend that actually serves the desktop UI.
        // An API-only `cargo run` on :8080 otherwise leaves a black webview.
        if backend_serves_ui(&url).await {
            return port;
        }
        if is_port_bindable(port) {
            if offset > 0 {
                eprintln!("Port {preferred} is in use — using {port}");
            }
            return port;
        }
    }
    preferred
}

async fn backend_is_up(base_url: &str) -> bool {
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(1))
        .build()
        .unwrap_or_default();

    client
        .get(format!("{base_url}/health"))
        .send()
        .await
        .map(|r| r.status().is_success())
        .unwrap_or(false)
}

async fn backend_serves_ui(base_url: &str) -> bool {
    if !backend_is_up(base_url).await {
        return false;
    }
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(1))
        .build()
        .unwrap_or_default();
    client
        .get(format!("{base_url}/solo/"))
        .send()
        .await
        .map(|r| r.status().is_success())
        .unwrap_or(false)
}

fn read_tmdb_key_from_json(path: &Path) -> Option<String> {
    let text = std::fs::read_to_string(path).ok()?;
    let json: serde_json::Value = serde_json::from_str(&text).ok()?;
    json.get("TMDB_API_KEY")
        .or_else(|| json.get("TMDB_READ_ACCESS_TOKEN"))?
        .as_str()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
}

fn read_tmdb_key_from_repo() -> Option<String> {
    let backend = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    read_tmdb_key_from_json(&backend.join("../../webos/data/config.local.json"))
}

/// Compile-time key from release/CI builds (`TMDB_API_KEY=… cargo/tauri build`).
fn bundled_tmdb_key() -> Option<&'static str> {
    option_env!("TMDB_API_KEY")
        .or_else(|| option_env!("NEXT_PUBLIC_TMDB_API_KEY"))
        .map(str::trim)
        .filter(|s| !s.is_empty())
}

fn resolve_runtime_tmdb_key() -> Option<String> {
    if let Ok(key) = std::env::var("TMDB_API_KEY") {
        let trimmed = key.trim();
        if !trimmed.is_empty() {
            return Some(trimmed.to_string());
        }
    }
    if let Some(key) = bundled_tmdb_key() {
        return Some(key.to_string());
    }
    // Packaged installs: seeded config under OXIDESYNC_TV_ROOT / OXIDESYNC_ROOT.
    for env_name in ["OXIDESYNC_TV_ROOT", "OXIDESYNC_ROOT"] {
        if let Ok(root) = std::env::var(env_name) {
            let cfg = PathBuf::from(root).join("webos/data/config.local.json");
            if let Some(key) = read_tmdb_key_from_json(&cfg) {
                return Some(key);
            }
        }
    }
    read_tmdb_key_from_repo()
}

fn apply_backend_env(
    port: u16,
    base_url: &str,
    static_dir: Option<&PathBuf>,
    uploads: &PathBuf,
    ngrok_bin: Option<&PathBuf>,
) {
    std::env::set_var("HOST", "127.0.0.1");
    std::env::set_var("PORT", port.to_string());
    std::env::set_var("BASE_URL", base_url);
    std::env::set_var("TUNNEL_TARGET", format!("127.0.0.1:{port}"));
    std::env::set_var(
        "VIDEO_UPLOAD_DIR",
        uploads.to_string_lossy().to_string(),
    );

    if let Some(key) = resolve_runtime_tmdb_key() {
        std::env::set_var("TMDB_API_KEY", key);
    }

    if let Some(dir) = static_dir {
        std::env::set_var(
            "STATIC_FRONTEND_DIR",
            dir.to_string_lossy().to_string(),
        );
    } else {
        std::env::remove_var("STATIC_FRONTEND_DIR");
    }

    if let Some(bin) = ngrok_bin {
        std::env::set_var("NGROK_BIN", bin.to_string_lossy().to_string());
    } else {
        std::env::remove_var("NGROK_BIN");
    }
}

fn install_bundled_ngrok<R: tauri::Runtime>(
    handle: &tauri::AppHandle<R>,
    data_dir: &Path,
) -> Option<PathBuf> {
    let resource_dir = handle.path().resource_dir().ok()?;
    let bin_dir = data_dir.join("bin");
    std::fs::create_dir_all(&bin_dir).ok()?;
    let dest = if cfg!(windows) {
        bin_dir.join("ngrok.exe")
    } else {
        bin_dir.join("ngrok")
    };

    for prefix in ["assets", "resources/assets", "resources/ngrok", "ngrok"] {
        for name in NGROK_BUNDLE_NAMES {
            let src = resource_dir.join(prefix).join(name);
            if !src.is_file() {
                continue;
            }
            if std::fs::copy(&src, &dest).is_err() {
                continue;
            }
            #[cfg(unix)]
            {
                use std::os::unix::fs::PermissionsExt;
                let _ = std::fs::set_permissions(&dest, std::fs::Permissions::from_mode(0o755));
            }
            return Some(dest);
        }
    }

    None
}

fn dev_ngrok_from_source() -> Option<PathBuf> {
    let assets = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../backend/assets");
    for name in NGROK_BUNDLE_NAMES {
        let path = assets.join(name);
        if path.is_file() {
            #[cfg(unix)]
            {
                use std::os::unix::fs::PermissionsExt;
                if let Ok(meta) = std::fs::metadata(&path) {
                    let mut perms = meta.permissions();
                    if perms.mode() & 0o111 == 0 {
                        perms.set_mode(perms.mode() | 0o755);
                        let _ = std::fs::set_permissions(&path, perms);
                    }
                }
            }
            return Some(path);
        }
    }
    None
}

fn resolve_ngrok_bin<R: tauri::Runtime>(
    handle: &tauri::AppHandle<R>,
    data_dir: &Path,
) -> Option<PathBuf> {
    install_bundled_ngrok(handle, data_dir).or_else(dev_ngrok_from_source)
}

/// Copy packaged TV proxy scripts into a writable Application Support tree and
/// point OXIDESYNC_ROOT there so DMG installs do not need the git checkout.
fn ensure_tv_runtime_root<R: tauri::Runtime>(
    handle: &tauri::AppHandle<R>,
) -> Option<PathBuf> {
    let resource_dir = handle.path().resource_dir().ok()?;
    let bundle_candidates = [
        resource_dir.join("resources/tv-root"),
        resource_dir.join("tv-root"),
    ];
    let bundle = bundle_candidates.into_iter().find(|p| p.is_dir())?;

    let support = handle.path().app_data_dir().ok()?.join("tv-runtime");
    std::fs::create_dir_all(&support).ok()?;

    // Refresh scripts / modules / plugins / CLI from the .app; keep webos/data.
    for rel in [
        "webos/scripts",
        "webos/package.json",
        "webos/package-lock.json",
        "webos/node_modules",
        "webos/tools",
        "webos/dist",
        "frontend/out",
        "plugins",
    ] {
        let src = bundle.join(rel);
        if !src.exists() {
            continue;
        }
        let dest = support.join(rel);
        if let Some(parent) = dest.parent() {
            let _ = std::fs::create_dir_all(parent);
        }
        if src.is_dir() {
            let _ = std::fs::remove_dir_all(&dest);
            let _ = copy_dir_recursive(&src, &dest);
        } else {
            let _ = std::fs::copy(&src, &dest);
        }
    }

    let data = support.join("webos/data");
    std::fs::create_dir_all(&data).ok()?;
    // Seed config once (TMDB key etc.) without overwriting user edits.
    let cfg = data.join("config.local.json");
    if !cfg.is_file() {
        for name in ["config.local.json", "config.example.json"] {
            let src = bundle.join("webos/data").join(name);
            if src.is_file() {
                let _ = std::fs::copy(&src, &cfg);
                break;
            }
        }
    }

    let script = support.join("webos/scripts/serve-tv.mjs");
    if script.is_file() {
        std::env::set_var("OXIDESYNC_ROOT", support.as_os_str());
        std::env::set_var("OXIDESYNC_TV_ROOT", support.as_os_str());
        std::env::set_var(
            "OXIDESYNC_TV_PROXY_SCRIPT",
            script.as_os_str(),
        );
        Some(support)
    } else {
        None
    }
}

fn copy_dir_recursive(src: &Path, dest: &Path) -> std::io::Result<()> {
    std::fs::create_dir_all(dest)?;
    for entry in std::fs::read_dir(src)? {
        let entry = entry?;
        let ty = entry.file_type()?;
        let from = entry.path();
        let to = dest.join(entry.file_name());
        if ty.is_symlink() {
            // Preserve npm .bin links. Flattening them into real files in
            // node_modules/.bin breaks Node module resolution (e.g. `async`).
            let target = std::fs::read_link(&from)?;
            let _ = std::fs::remove_file(&to);
            let _ = std::fs::remove_dir_all(&to);
            #[cfg(unix)]
            {
                use std::os::unix::fs::symlink;
                let _ = symlink(target, &to);
            }
            #[cfg(not(unix))]
            {
                let _ = std::fs::copy(&from, &to);
            }
        } else if ty.is_dir() {
            copy_dir_recursive(&from, &to)?;
        } else if ty.is_file() {
            if let Some(parent) = to.parent() {
                let _ = std::fs::create_dir_all(parent);
            }
            let _ = std::fs::copy(&from, &to);
        }
    }
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .manage(BackendTask(Mutex::new(None)))
        .setup(|app| {
            let data_dir = app
                .path()
                .app_data_dir()
                .expect("app data dir")
                .join("data");
            std::fs::create_dir_all(&data_dir).ok();
            std::fs::create_dir_all(data_dir.join("uploads")).ok();

            let handle = app.handle().clone();
            if ensure_tv_runtime_root(&handle).is_none() {
                // Dev: fall back to repo checkout next to the workspace.
                let manifest = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
                let repo = manifest.join("../..");
                if repo.join("webos/scripts/serve-tv.mjs").is_file() {
                    std::env::set_var("OXIDESYNC_ROOT", repo.as_os_str());
                }
            }

            // Local placeholder first — never show WebView2's "no network" page
            // while the embedded backend is still binding :8080.
            show_boot_placeholder(&handle);

            tauri::async_runtime::spawn(async move {
                let preferred_port = std::env::var("OXIDESYNC_PORT")
                    .ok()
                    .and_then(|p| p.parse().ok())
                    .unwrap_or(DEFAULT_PORT);
                let port = resolve_backend_port(preferred_port).await;
                let base_url = format!("http://127.0.0.1:{port}");
                let already_running = backend_serves_ui(&base_url).await;

                if !already_running {
                    let data_dir = handle
                        .path()
                        .app_data_dir()
                        .expect("app data dir")
                        .join("data");
                    let uploads = data_dir.join("uploads");
                    let static_dir = resolve_static_dir(&handle);
                    let ngrok_bin = resolve_ngrok_bin(&handle, &data_dir);

                    if static_dir.is_none() {
                        eprintln!(
                            "Warning: static frontend not found — UI falls back to dev proxy (:3000)"
                        );
                    }
                    if ngrok_bin.is_none() {
                        eprintln!("Warning: bundled ngrok not found — tunnel requires NGROK_BIN or PATH");
                    }

                    apply_backend_env(
                        port,
                        &base_url,
                        static_dir.as_ref(),
                        &uploads,
                        ngrok_bin.as_ref(),
                    );

                    let backend = tauri::async_runtime::spawn(async {
                        watchparty_backend::run().await;
                    });

                    handle
                        .state::<BackendTask>()
                        .0
                        .lock()
                        .expect("backend lock")
                        .replace(backend);
                }

                wait_for_health(&base_url).await;
                wait_for_ui(&base_url).await;
                if let Some(window) = handle.get_webview_window("main") {
                    // Prefer landing on /solo/. Boot placeholder → http is fine;
                    // about:blank → http can PolicyIgnore and leave a black webview on macOS.
                    let target = format!("{base_url}/solo/");
                    let current = window
                        .url()
                        .ok()
                        .map(|u| u.to_string())
                        .unwrap_or_default();
                    let already_ok = current.contains("/solo");
                    if !already_ok {
                        if let Ok(url) = target.parse() {
                            let _ = window.navigate(url);
                        }
                    }
                    // Brief settle so the first paint isn't the previous boot frame.
                    tokio::time::sleep(Duration::from_millis(120)).await;
                    let _ = window.show();
                    let _ = window.set_focus();
                }
            });

            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("failed to build tauri app")
        .run(|app, event| {
            if let RunEvent::Exit = event {
                if let Some(task) = app
                    .state::<BackendTask>()
                    .0
                    .lock()
                    .expect("backend lock")
                    .take()
                {
                    task.abort();
                }
            }
        });
}

fn resolve_static_dir<R: tauri::Runtime>(handle: &tauri::AppHandle<R>) -> Option<PathBuf> {
    if cfg!(debug_assertions) {
        let manifest = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
        // Prefer out-desktop (desktop export). frontend/out is reserved for TV proxy.
        for rel in ["../../frontend/out-desktop", "../../frontend/out"] {
            let candidate = manifest.join(rel);
            if candidate.is_dir() {
                return Some(candidate);
            }
        }
        return None;
    }

    let resource_dir = handle.path().resource_dir().ok()?;
    for candidate in [
        resource_dir.join("resources/frontend"),
        resource_dir.join("frontend"),
    ] {
        if candidate.is_dir() {
            return Some(candidate);
        }
    }

    None
}

async fn wait_for_health(base_url: &str) {
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(2))
        .build()
        .unwrap_or_default();

    let health = format!("{base_url}/health");
    for _ in 0..60 {
        if client
            .get(&health)
            .send()
            .await
            .map(|r| r.status().is_success())
            .unwrap_or(false)
        {
            return;
        }
        tokio::time::sleep(Duration::from_millis(250)).await;
    }
}

async fn wait_for_ui(base_url: &str) {
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(2))
        .build()
        .unwrap_or_default();

    let solo = format!("{base_url}/solo/");
    for _ in 0..80 {
        if client
            .get(&solo)
            .send()
            .await
            .map(|r| r.status().is_success())
            .unwrap_or(false)
        {
            return;
        }
        tokio::time::sleep(Duration::from_millis(250)).await;
    }
}

fn resolve_boot_html<R: tauri::Runtime>(handle: &tauri::AppHandle<R>) -> Option<PathBuf> {
    let mut candidates = Vec::new();
    if let Ok(resource_dir) = handle.path().resource_dir() {
        candidates.push(resource_dir.join("resources/boot.html"));
        candidates.push(resource_dir.join("boot.html"));
    }
    candidates.push(PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("resources/boot.html"));
    candidates.into_iter().find(|p| p.is_file())
}

fn path_to_file_url(path: &Path) -> Option<String> {
    let path = path.canonicalize().ok().unwrap_or_else(|| path.to_path_buf());
    #[cfg(windows)]
    {
        let raw = path.to_string_lossy();
        let trimmed = raw.strip_prefix(r"\\?\").unwrap_or(&raw);
        let with_slashes = trimmed.replace('\\', "/");
        Some(format!("file:///{with_slashes}"))
    }
    #[cfg(not(windows))]
    {
        Some(format!("file://{}", path.display()))
    }
}

/// Show an offline splash immediately so WebView2 never paints ERR_CONNECTION_*.
fn show_boot_placeholder<R: tauri::Runtime>(handle: &tauri::AppHandle<R>) {
    let Some(window) = handle.get_webview_window("main") else {
        return;
    };

    if let Some(path) = resolve_boot_html(handle) {
        if let Some(url) = path_to_file_url(&path) {
            if let Ok(parsed) = url.parse() {
                let _ = window.navigate(parsed);
                let _ = window.show();
                return;
            }
        }
    }

    // Fallback when the bundled boot.html is missing from the install.
    const BOOT_DATA: &str = concat!(
        "data:text/html;charset=utf-8,",
        "%3C!DOCTYPE%20html%3E%3Chtml%3E%3Chead%3E%3Cmeta%20charset%3D%27utf-8%27%3E",
        "%3Cstyle%3Ehtml%2Cbody%7Bmargin%3A0%3Bheight%3A100%25%3Bbackground%3A%23050505%3B",
        "color%3A%23f2f2f2%3Bfont-family%3ASegoe%20UI%2Csans-serif%3Bdisplay%3Agrid%3B",
        "place-items%3Acenter%7D%3C%2Fstyle%3E%3C%2Fhead%3E%3Cbody%3E%3Cdiv%3E",
        "%3Ch1%20style%3D%27margin%3A0%3Bfont-size%3A1.35rem%27%3EOxidesync%3C%2Fh1%3E",
        "%3Cp%20style%3D%27opacity%3A.55%27%3EStarting%20local%20services%E2%80%A6%3C%2Fp%3E",
        "%3C%2Fdiv%3E%3C%2Fbody%3E%3C%2Fhtml%3E"
    );
    if let Ok(parsed) = BOOT_DATA.parse() {
        let _ = window.navigate(parsed);
    }
    let _ = window.show();
}

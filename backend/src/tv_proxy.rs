//! Background LG TV stream proxy (`webos/scripts/serve-tv.mjs` on :3005).
//!
//! The Node proxy is started detached so it keeps running after Oxidesync /
//! the Tauri backend exits. As long as the Mac is awake on the LAN, the TV
//! can keep using it as a stream proxy.

use std::net::{SocketAddr, TcpStream, UdpSocket};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use axum::http::StatusCode;
use axum::Json;
use serde::{Deserialize, Serialize};

const DEFAULT_PORT: u16 = 3005;

static PROXY: Mutex<Option<Child>> = Mutex::new(None);
static LAST_ERROR: Mutex<Option<String>> = Mutex::new(None);

#[derive(Clone, Copy, PartialEq, Eq)]
enum BrowserInstallPhase {
    Idle,
    Running,
    Success,
    Failed,
}

struct BrowserInstallJob {
    phase: BrowserInstallPhase,
    message: String,
    detail: Option<String>,
    started_at: Option<Instant>,
}

static BROWSER_INSTALL_JOB: Mutex<BrowserInstallJob> = Mutex::new(BrowserInstallJob {
    phase: BrowserInstallPhase::Idle,
    message: String::new(),
    detail: None,
    started_at: None,
});

#[derive(Serialize, Clone)]
pub struct TvBrowserOption {
    pub id: String,
    pub label: String,
    pub path: Option<String>,
    pub available: bool,
}

#[derive(Serialize)]
pub struct TvProxyStatus {
    pub running: bool,
    pub port: u16,
    pub lan_ip: String,
    pub origin: String,
    pub error: Option<String>,
    pub script_found: bool,
    /// True when the proxy is expected to survive Oxidesync quitting.
    pub detached: bool,
    /// `default` = Playwright Chromium (recommended).
    pub browser_id: String,
    pub browser_label: String,
    pub browser_path: Option<String>,
    pub playwright_ready: bool,
    /// True when the selected browser can actually launch for TV resolve.
    pub browser_ready: bool,
    /// Short hint when browser_ready is false (shown in Settings).
    pub browser_hint: Option<String>,
    pub browser_options: Vec<TvBrowserOption>,
    /// Optional SOCKS/HTTP proxy for Chromium resolve + media egress (empty = direct).
    pub egress_proxy: Option<String>,
    /// Extra Chromium privacy args (WebRTC IP leak hardening).
    pub privacy_egress: bool,
    pub brew_available: bool,
    pub node_available: bool,
}

#[derive(Deserialize)]
pub struct SetTvBrowserRequest {
    /// `default` | `chrome` | `chromium` | `safari` | `edge` | `brave` | `dia` | absolute path
    pub browser: String,
}

#[derive(Deserialize)]
pub struct SetTvEgressRequest {
    /// `socks5://127.0.0.1:1080` / `http://…` / empty to clear
    pub egress_proxy: Option<String>,
    pub privacy_egress: Option<bool>,
}

#[derive(Serialize)]
pub struct TvBrowserActionResult {
    pub ok: bool,
    pub message: String,
    pub detail: Option<String>,
    pub status: TvProxyStatus,
}

#[derive(Serialize)]
pub struct TvBrowserInstallJobStatus {
    pub phase: &'static str,
    pub running: bool,
    pub message: String,
    pub detail: Option<String>,
    pub elapsed_sec: u64,
    pub progress: u32,
    pub status: TvProxyStatus,
}

fn browser_install_phase_str(phase: BrowserInstallPhase) -> &'static str {
    match phase {
        BrowserInstallPhase::Idle => "idle",
        BrowserInstallPhase::Running => "running",
        BrowserInstallPhase::Success => "success",
        BrowserInstallPhase::Failed => "failed",
    }
}

fn set_browser_install_job(
    phase: BrowserInstallPhase,
    message: impl Into<String>,
    detail: Option<String>,
) {
    if let Ok(mut job) = BROWSER_INSTALL_JOB.lock() {
        job.phase = phase;
        job.message = message.into();
        job.detail = detail;
        if phase == BrowserInstallPhase::Running {
            job.started_at = Some(Instant::now());
        }
    }
}

fn estimate_browser_install_progress(elapsed_sec: u64) -> u32 {
    // Soft asymptotic fill — Chromium downloads often take 30–90s.
    let t = elapsed_sec as f64;
    let pct = 92.0 * (1.0 - (-t / 28.0).exp());
    pct.round().clamp(4.0, 92.0) as u32
}

fn hosted_origin_host(root: &Path) -> Option<String> {
    let json = read_config_json(root);
    let origin = json.get("HOSTED_ORIGIN")?.as_str()?.trim();
    if origin.is_empty() {
        return None;
    }
    let rest = origin
        .strip_prefix("http://")
        .or_else(|| origin.strip_prefix("https://"))
        .unwrap_or(origin);
    let host = rest.split('/').next()?.split(':').next()?.trim();
    if host.is_empty() || host == "127.0.0.1" || host == "localhost" {
        return None;
    }
    Some(host.to_string())
}

fn looks_like_home_lan(ip: &str) -> bool {
    if ip.starts_with("192.168.") || ip.starts_with("10.") {
        return true;
    }
    // RFC1918 172.16.0.0/12 (iPhone hotspot is often 172.20.10.x).
    // Only used with physical ifaces (en0…), not utun/VPN.
    if let Some(rest) = ip.strip_prefix("172.") {
        if let Some(octet) = rest.split('.').next() {
            if let Ok(n) = octet.parse::<u8>() {
                return (16..=31).contains(&n);
            }
        }
    }
    false
}

fn iface_lan_ip() -> Option<String> {
    // Prefer Wi‑Fi/Ethernet addresses TVs can reach (not VPN / utun).
    for iface in ["en0", "en1", "en2", "eth0", "wlan0"] {
        let out = Command::new("ipconfig")
            .args(["getifaddr", iface])
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .output();
        let Ok(output) = out else { continue };
        if !output.status.success() {
            continue;
        }
        let candidate = String::from_utf8_lossy(&output.stdout).trim().to_string();
        if looks_like_home_lan(&candidate) {
            return Some(candidate);
        }
    }
    None
}

fn lan_ip() -> String {
    if let Some(ip) = iface_lan_ip() {
        return ip;
    }

    // Live preferred route as fallback (may still be VPN on some Macs).
    let live = {
        let mut ip = None;
        if let Ok(socket) = UdpSocket::bind("0.0.0.0:0") {
            if socket.connect("8.8.8.8:80").is_ok() {
                if let Ok(addr) = socket.local_addr() {
                    let candidate = addr.ip().to_string();
                    if looks_like_home_lan(&candidate) {
                        ip = Some(candidate);
                    }
                }
            }
        }
        ip
    };

    let root = repo_root().unwrap_or_else(|| PathBuf::from("."));
    if let Some(host) = hosted_origin_host(&root) {
        if looks_like_home_lan(&host) {
            if live.as_deref() == Some(host.as_str()) {
                return host;
            }
        }
    }

    if let Some(ip) = live {
        return ip;
    }
    "127.0.0.1".to_string()
}

fn port_open(port: u16) -> bool {
    let Ok(addr) = format!("127.0.0.1:{port}").parse::<SocketAddr>() else {
        return false;
    };
    TcpStream::connect_timeout(&addr, Duration::from_millis(250)).is_ok()
}

fn repo_root() -> Option<PathBuf> {
    if let Ok(root) = std::env::var("OXIDESYNC_ROOT") {
        let p = PathBuf::from(root);
        if p.is_dir() {
            return Some(p);
        }
    }
    // Packaged DMG runtime (Application Support / resources tv-root).
    if let Ok(root) = std::env::var("OXIDESYNC_TV_ROOT") {
        let p = PathBuf::from(root);
        if p.is_dir() {
            return Some(p);
        }
    }
    let backend = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    backend.parent().map(|p| p.to_path_buf())
}

fn serve_tv_script() -> Option<PathBuf> {
    if let Ok(p) = std::env::var("OXIDESYNC_TV_PROXY_SCRIPT") {
        let path = PathBuf::from(p);
        if path.is_file() {
            return Some(path);
        }
    }
    let root = repo_root()?;
    let candidates = [
        root.join("webos/scripts/serve-tv.mjs"),
        root.join("tauri/src-tauri/resources/tv-root/webos/scripts/serve-tv.mjs"),
        root.join("tauri/src-tauri/resources/tv-proxy/serve-tv.mjs"),
    ];
    candidates.into_iter().find(|p| p.is_file())
}

fn frontend_out_ready(root: &Path) -> bool {
    let out = root.join("frontend/out");
    // Packaged / lite TV home works without a Next export. Only block when a
    // desktop export accidentally sits in frontend/out.
    if !out.is_dir() {
        return true;
    }
    let index = out.join("index.html");
    if let Ok(html) = std::fs::read_to_string(&index) {
        if html.contains("remove(\"webos-tv\")")
            || html.contains("delete window.__OXIDE_TV__")
        {
            return false;
        }
    }
    true
}

fn pid_path() -> PathBuf {
    if let Some(root) = repo_root() {
        let dir = root.join("webos/data");
        let _ = std::fs::create_dir_all(&dir);
        return dir.join(".tv-proxy.pid");
    }
    std::env::temp_dir().join("oxidesync-tv-proxy.pid")
}

fn write_pid(pid: u32) {
    let _ = std::fs::write(pid_path(), format!("{pid}\n"));
}

fn clear_pid() {
    let _ = std::fs::remove_file(pid_path());
}

fn read_pid() -> Option<u32> {
    let text = std::fs::read_to_string(pid_path()).ok()?;
    text.trim().parse().ok()
}

fn pid_alive(pid: u32) -> bool {
    #[cfg(unix)]
    {
        // signal 0 = existence check
        unsafe { libc::kill(pid as i32, 0) == 0 }
    }
    #[cfg(windows)]
    {
        let _ = pid;
        false
    }
}

fn config_local_path(root: &Path) -> PathBuf {
    root.join("webos/data/config.local.json")
}

fn read_config_json(root: &Path) -> serde_json::Value {
    let config = config_local_path(root);
    if config.is_file() {
        std::fs::read_to_string(&config)
            .ok()
            .and_then(|s| serde_json::from_str::<serde_json::Value>(&s).ok())
            .unwrap_or_else(|| serde_json::json!({}))
    } else {
        serde_json::json!({})
    }
}

fn write_config_json(root: &Path, json: &serde_json::Value) {
    let config = config_local_path(root);
    if let Some(parent) = config.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    let _ = std::fs::write(
        &config,
        format!(
            "{}\n",
            serde_json::to_string_pretty(json).unwrap_or_else(|_| "{}".into())
        ),
    );
}

fn origin_is_home_lan(origin: &str) -> bool {
    origin.contains("192.168.") || {
        // 10.x is ok; 172.16–31 often VPN — only accept explicit 10.
        if let Some(rest) = origin
            .strip_prefix("http://")
            .or_else(|| origin.strip_prefix("https://"))
        {
            let host = rest.split('/').next().unwrap_or("").split(':').next().unwrap_or("");
            host.starts_with("10.")
        } else {
            false
        }
    }
}

fn update_hosted_origin(root: &Path, origin: &str) {
    let mut json = read_config_json(root);
    if let Some(obj) = json.as_object_mut() {
        let existing = obj
            .get("HOSTED_ORIGIN")
            .and_then(|v| v.as_str())
            .unwrap_or("");
        // Never clobber a working home-LAN origin with a VPN-routed guess.
        if origin_is_home_lan(existing) {
            return;
        }
        // Refuse to persist VPN / unusable origins.
        if !origin_is_home_lan(origin) && !origin.contains("127.0.0.1") {
            return;
        }
        obj.insert(
            "HOSTED_ORIGIN".into(),
            serde_json::Value::String(origin.to_string()),
        );
    }
    write_config_json(root, &json);
}

fn home_dir() -> PathBuf {
    std::env::var_os("HOME")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("/"))
}

fn playwright_cache_dir() -> PathBuf {
    std::env::var_os("PLAYWRIGHT_BROWSERS_PATH")
        .map(PathBuf::from)
        .filter(|p| !p.to_string_lossy().contains("cursor-sandbox-cache"))
        .unwrap_or_else(|| home_dir().join("Library/Caches/ms-playwright"))
}

fn chromium_dir_rank(path: &Path) -> u32 {
    path.file_name()
        .and_then(|n| n.to_str())
        .and_then(|n| {
            n.strip_prefix("chromium-")
                .or_else(|| n.strip_prefix("chromium_headless_shell-"))
                .and_then(|rest| rest.parse::<u32>().ok())
        })
        .unwrap_or(0)
}

fn preferred_chrome_mac_platforms() -> &'static [&'static str] {
    if cfg!(target_arch = "aarch64") {
        &["chrome-mac-arm64", "chrome-mac"]
    } else {
        &["chrome-mac", "chrome-mac-arm64"]
    }
}

fn chromium_binary_runs(path: &Path) -> bool {
    if !path.is_file() {
        return false;
    }
    let Ok(output) = Command::new(path)
        .arg("--version")
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .output()
    else {
        return false;
    };
    output.status.success()
}

/// Locate a Chromium binary Playwright can launch (intel + Apple Silicon layouts).
fn playwright_chromium_path() -> Option<PathBuf> {
    let cache = playwright_cache_dir();
    if !cache.is_dir() {
        return None;
    }
    let Ok(entries) = std::fs::read_dir(&cache) else {
        return None;
    };
    let mut versions: Vec<PathBuf> = entries
        .flatten()
        .map(|e| e.path())
        .filter(|p| {
            p.file_name()
                .and_then(|n| n.to_str())
                .map(|n| n.starts_with("chromium-") && !n.contains("headless"))
                .unwrap_or(false)
        })
        .collect();
    versions.sort_by(|a, b| chromium_dir_rank(b).cmp(&chromium_dir_rank(a)));

    let platform_dirs = preferred_chrome_mac_platforms();
    let app_bins = [
        (
            "Google Chrome for Testing.app",
            "Google Chrome for Testing",
        ),
        ("Chromium.app", "Chromium"),
        ("Chrome.app", "Google Chrome"),
    ];

    for dir in &versions {
        for platform in platform_dirs {
            let base = dir.join(platform);
            for (app, bin) in app_bins {
                let candidate = base
                    .join(app)
                    .join("Contents")
                    .join("MacOS")
                    .join(bin);
                if chromium_binary_runs(&candidate) {
                    return Some(candidate);
                }
            }
            let headless = base.join("headless_shell");
            if chromium_binary_runs(&headless) {
                return Some(headless);
            }
        }
    }

    // Headless-only install folders (still usable for resolve).
    let Ok(entries) = std::fs::read_dir(&cache) else {
        return None;
    };
    let mut headless_versions: Vec<PathBuf> = entries
        .flatten()
        .map(|e| e.path())
        .filter(|p| {
            p.file_name()
                .and_then(|n| n.to_str())
                .map(|n| n.starts_with("chromium_headless_shell-"))
                .unwrap_or(false)
        })
        .collect();
    headless_versions.sort_by(|a, b| chromium_dir_rank(b).cmp(&chromium_dir_rank(a)));
    for dir in headless_versions {
        for platform in platform_dirs {
            let headless = dir.join(platform).join("headless_shell");
            if chromium_binary_runs(&headless) {
                return Some(headless);
            }
        }
    }
    None
}

fn browser_is_chromium_engine(path: &str) -> bool {
    let lower = path.to_lowercase();
    if lower.contains("safari.app") || lower.ends_with("/safari") {
        return false;
    }
    true
}

fn known_browser_apps() -> Vec<(&'static str, &'static str, PathBuf)> {
    vec![
        (
            "chrome",
            "Google Chrome",
            PathBuf::from("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"),
        ),
        (
            "chromium",
            "Chromium",
            PathBuf::from("/Applications/Chromium.app/Contents/MacOS/Chromium"),
        ),
        (
            "safari",
            "Safari (not usable for TV resolve)",
            PathBuf::from("/Applications/Safari.app/Contents/MacOS/Safari"),
        ),
        (
            "edge",
            "Microsoft Edge",
            PathBuf::from("/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge"),
        ),
        (
            "brave",
            "Brave",
            PathBuf::from("/Applications/Brave Browser.app/Contents/MacOS/Brave Browser"),
        ),
        (
            "dia",
            "Dia (may show welcome intro)",
            PathBuf::from("/Applications/Dia.app/Contents/MacOS/Dia"),
        ),
    ]
}

fn configured_browser_from_config(root: &Path) -> Option<String> {
    let json = read_config_json(root);
    json.get("tvBrowser")
        .and_then(|v| v.as_str())
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty() && s != "default" && s != "auto")
}

fn configured_browser_raw(root: &Path) -> Option<String> {
    // Prefer Settings (config.local.json) so "Default" clears the choice.
    if let Some(from_config) = configured_browser_from_config(root) {
        return Some(from_config);
    }
    if let Ok(v) = std::env::var("OXIDESYNC_TV_BROWSER") {
        let t = v.trim();
        if !t.is_empty() {
            return Some(t.to_string());
        }
    }
    None
}

fn resolve_browser_selection(root: &Path) -> (String, String, Option<String>, bool) {
    let pw = playwright_chromium_path();
    let playwright_ready = pw.is_some();
    let raw = configured_browser_raw(root);

    if let Some(raw) = raw {
        let lower = raw.to_lowercase();
        for (id, label, path) in known_browser_apps() {
            if lower == id || path.to_string_lossy().eq_ignore_ascii_case(&raw) {
                let available = path.is_file();
                return (
                    id.to_string(),
                    label.to_string(),
                    available.then(|| path.display().to_string()),
                    playwright_ready,
                );
            }
        }
        let path = PathBuf::from(&raw);
        if path.is_file() {
            return (
                "custom".to_string(),
                "Custom browser".to_string(),
                Some(path.display().to_string()),
                playwright_ready,
            );
        }
    }

    (
        "default".to_string(),
        "Default (Playwright Chromium)".to_string(),
        pw.map(|p| p.display().to_string()),
        playwright_ready,
    )
}

fn browser_options(root: &Path) -> Vec<TvBrowserOption> {
    let (active_id, _, _, playwright_ready) = resolve_browser_selection(root);
    let mut opts = vec![TvBrowserOption {
        id: "default".into(),
        label: "Default (Playwright Chromium)".into(),
        path: playwright_chromium_path().map(|p| p.display().to_string()),
        available: playwright_ready || active_id == "default",
    }];
    for (id, label, path) in known_browser_apps() {
        let installed = path.is_file();
        let usable = installed && browser_is_chromium_engine(&path.display().to_string());
        opts.push(TvBrowserOption {
            id: id.into(),
            label: label.into(),
            path: installed.then(|| path.display().to_string()),
            // Safari etc. stay visible but not selectable.
            available: usable,
        });
    }
    opts
}

fn browser_ready_hint(
    browser_id: &str,
    browser_path: &Option<String>,
    playwright_ready: bool,
) -> (bool, Option<String>) {
    if browser_id == "default" {
        if playwright_ready && browser_path.as_ref().is_some_and(|p| {
            Path::new(p).is_file() && browser_is_chromium_engine(p)
        }) {
            return (true, None);
        }
        return (
            false,
            Some(
                "Playwright Chromium is missing or incomplete. Tap Install Playwright Chromium in Settings → TV setup."
                    .into(),
            ),
        );
    }
    if browser_id == "safari" {
        return (
            false,
            Some(
                "Safari cannot run TV stream resolve. Switch Stream browser back to Default."
                    .into(),
            ),
        );
    }
    match browser_path {
        Some(path) if Path::new(path).is_file() && browser_is_chromium_engine(path) => {
            (true, None)
        }
        Some(_) => (
            false,
            Some(
                "Selected browser is installed but cannot launch for TV resolve. Use Default."
                    .into(),
            ),
        ),
        None => (
            false,
            Some(format!(
                "{browser_id} is not installed. Pick Default, or install that browser and try again."
            )),
        ),
    }
}

fn read_egress_settings(_root: &Path) -> (Option<String>, bool) {
    crate::egress_config::read_egress_settings()
}

fn validate_egress_proxy_url(raw: &str) -> Result<(), String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Ok(());
    }
    let lower = trimmed.to_lowercase();
    let ok_scheme = lower.starts_with("socks5://")
        || lower.starts_with("socks4://")
        || lower.starts_with("socks://")
        || lower.starts_with("http://")
        || lower.starts_with("https://");
    if !ok_scheme {
        return Err(
            "egress_proxy must be socks5://, socks4://, socks://, http://, or https://".into(),
        );
    }
    // Basic parse: host required after scheme.
    let rest = trimmed.split_once("://").map(|(_, r)| r).unwrap_or("");
    if rest.is_empty() || rest.starts_with('/') {
        return Err("egress_proxy needs a host (e.g. socks5://127.0.0.1:1080)".into());
    }
    Ok(())
}

fn set_tv_egress_config(
    root: &Path,
    egress_proxy: Option<&str>,
    privacy_egress: Option<bool>,
) -> Result<(), String> {
    if egress_proxy.is_none() && privacy_egress.is_none() {
        return Err("egress_proxy or privacy_egress is required".into());
    }
    let mut json = read_config_json(root);
    let obj = json
        .as_object_mut()
        .ok_or_else(|| "config.local.json is not an object".to_string())?;

    if let Some(raw) = egress_proxy {
        let trimmed = raw.trim();
        validate_egress_proxy_url(trimmed)?;
        if trimmed.is_empty() {
            obj.remove("egressProxy");
        } else {
            obj.insert(
                "egressProxy".into(),
                serde_json::Value::String(trimmed.to_string()),
            );
        }
    }
    if let Some(flag) = privacy_egress {
        obj.insert("privacyEgress".into(), serde_json::Value::Bool(flag));
    }
    write_config_json(root, &json);
    Ok(())
}

fn set_tv_browser_config(root: &Path, browser: &str) -> Result<(), String> {
    let trimmed = browser.trim();
    if trimmed.is_empty() {
        return Err("browser is required".into());
    }
    let mut json = read_config_json(root);
    let obj = json
        .as_object_mut()
        .ok_or_else(|| "config.local.json is not an object".to_string())?;

    let lower = trimmed.to_lowercase();
    if lower == "default" || lower == "auto" {
        obj.remove("tvBrowser");
        obj.remove("playwrightChromium");
        write_config_json(root, &json);
        return Ok(());
    }

    if lower == "safari" || lower.contains("safari.app") {
        return Err(
            "Safari cannot run TV stream resolve. Leave Stream browser on Default, or pick Chrome / Edge / Brave."
                .into(),
        );
    }

    let path = if let Some((_, _, p)) = known_browser_apps()
        .into_iter()
        .find(|(id, _, _)| *id == lower)
    {
        if !p.is_file() {
            return Err(format!("Browser not installed at {}", p.display()));
        }
        p.display().to_string()
    } else {
        let p = PathBuf::from(trimmed);
        if !p.is_file() {
            return Err(format!("Browser path not found: {trimmed}"));
        }
        p.display().to_string()
    };

    if !browser_is_chromium_engine(&path) {
        return Err(
            "That browser cannot run TV stream resolve. Use Default (Playwright Chromium)."
                .into(),
        );
    }

    obj.insert("tvBrowser".into(), serde_json::Value::String(path));
    write_config_json(root, &json);
    Ok(())
}

fn child_running(child: &mut Child) -> bool {
    match child.try_wait() {
        Ok(None) => true,
        Ok(Some(_)) => false,
        Err(_) => false,
    }
}

fn configure_detached(cmd: &mut Command) {
    #[cfg(unix)]
    {
        use std::os::unix::process::CommandExt;
        unsafe {
            cmd.pre_exec(|| {
                // New session so quitting Oxidesync does not SIGHUP the proxy.
                if libc::setsid() == -1 {
                    return Err(std::io::Error::last_os_error());
                }
                Ok(())
            });
        }
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NEW_PROCESS_GROUP: u32 = 0x0000_0200;
        const DETACHED_PROCESS: u32 = 0x0000_0008;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NEW_PROCESS_GROUP | DETACHED_PROCESS | CREATE_NO_WINDOW);
    }
}

fn kill_pid(pid: u32) {
    #[cfg(unix)]
    {
        unsafe {
            // Negative pid = process group. serve-tv is started with setsid(), so
            // the node process is the session/group leader — kill the whole tree.
            let _ = libc::kill(-(pid as i32), libc::SIGTERM);
            let _ = libc::kill(pid as i32, libc::SIGTERM);
        }
        std::thread::sleep(Duration::from_millis(200));
        if pid_alive(pid) {
            unsafe {
                let _ = libc::kill(-(pid as i32), libc::SIGKILL);
                let _ = libc::kill(pid as i32, libc::SIGKILL);
            }
        }
    }
    #[cfg(windows)]
    {
        let _ = Command::new("taskkill")
            .args(["/PID", &pid.to_string(), "/F", "/T"])
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status();
    }
}

/// Kill whatever still listens on the TV proxy port (orphaned / no pid file).
fn free_port(port: u16) {
    #[cfg(unix)]
    {
        let output = Command::new("lsof")
            .args(["-i", &format!(":{port}"), "-t"])
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .output();
        let Ok(output) = output else {
            return;
        };
        let text = String::from_utf8_lossy(&output.stdout);
        for line in text.lines() {
            if let Ok(pid) = line.trim().parse::<u32>() {
                if pid > 0 {
                    kill_pid(pid);
                }
            }
        }
    }
    #[cfg(windows)]
    {
        let _ = port;
        let _ = Command::new("powershell")
            .args([
                "-NoProfile",
                "-Command",
                &format!(
                    "Get-NetTCPConnection -LocalPort {port} -State Listen -ErrorAction SilentlyContinue | ForEach-Object {{ Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }}"
                ),
            ])
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status();
    }
}

fn current_status() -> TvProxyStatus {
    let port = std::env::var("TV_PORT")
        .ok()
        .and_then(|p| p.parse().ok())
        .unwrap_or(DEFAULT_PORT);
    // Prefer this Mac’s live Wi‑Fi IP (home you’re at). Fall back to
    // HOSTED_ORIGIN only when the local iface is missing / loopback.
    let root_for_origin = repo_root().unwrap_or_else(|| PathBuf::from("."));
    let live = lan_ip();
    let lan = if looks_like_home_lan(&live) && live != "127.0.0.1" {
        live
    } else {
        hosted_origin_host(&root_for_origin)
            .filter(|h| looks_like_home_lan(h))
            .unwrap_or(live)
    };
    let origin = format!("http://{lan}:{port}");
    let script = serve_tv_script();

    let mut running = port_open(port);
    if let Ok(mut guard) = PROXY.lock() {
        if let Some(child) = guard.as_mut() {
            if !child_running(child) {
                *guard = None;
            } else {
                running = true;
            }
        }
    }
    if !running {
        if let Some(pid) = read_pid() {
            if pid_alive(pid) && port_open(port) {
                running = true;
            } else if !pid_alive(pid) {
                clear_pid();
            }
        }
    }

    let error = LAST_ERROR.lock().ok().and_then(|g| g.clone());
    let root = root_for_origin;
    let (browser_id, browser_label, browser_path, playwright_ready) =
        resolve_browser_selection(&root);
    let browser_options = browser_options(&root);
    let (browser_ready, browser_hint) =
        browser_ready_hint(&browser_id, &browser_path, playwright_ready);
    let _ = crate::egress_config::ensure_privacy_defaults();
    let (egress_proxy, privacy_egress) = read_egress_settings(&root);

    TvProxyStatus {
        running,
        port,
        lan_ip: lan,
        origin,
        error,
        script_found: script.is_some(),
        detached: true,
        browser_id,
        browser_label,
        browser_path,
        playwright_ready,
        browser_ready,
        browser_hint,
        browser_options,
        egress_proxy,
        privacy_egress,
        brew_available: crate::homebrew_setup::current_brew_status().brew_available,
        node_available: crate::homebrew_setup::current_brew_status().node_available,
    }
}

pub async fn tv_proxy_status() -> Json<TvProxyStatus> {
    Json(current_status())
}

pub async fn tv_proxy_set_egress(
    Json(body): Json<SetTvEgressRequest>,
) -> Result<Json<TvBrowserActionResult>, (StatusCode, Json<TvBrowserActionResult>)> {
    let root = match repo_root() {
        Some(r) => r,
        None => {
            let status = current_status();
            return Err((
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(TvBrowserActionResult {
                    ok: false,
                    message: "Could not find oxidesync repo root".into(),
                    detail: None,
                    status,
                }),
            ));
        }
    };
    match set_tv_egress_config(
        &root,
        body.egress_proxy.as_deref(),
        body.privacy_egress,
    ) {
        Ok(()) => {
            let status = current_status();
            let proxy_msg = match status.egress_proxy.as_deref() {
                Some(p) => format!("egress {p}"),
                None => "direct egress".into(),
            };
            let privacy_msg = if status.privacy_egress {
                "privacy on"
            } else {
                "privacy off"
            };
            Ok(Json(TvBrowserActionResult {
                ok: true,
                message: if status.running {
                    format!(
                        "Saved ({proxy_msg}, {privacy_msg}) · stop and start the proxy to apply Chromium egress"
                    )
                } else {
                    format!("Saved ({proxy_msg}, {privacy_msg})")
                },
                detail: status.egress_proxy.clone(),
                status,
            }))
        }
        Err(msg) => {
            let status = current_status();
            Err((
                StatusCode::BAD_REQUEST,
                Json(TvBrowserActionResult {
                    ok: false,
                    message: msg,
                    detail: None,
                    status,
                }),
            ))
        }
    }
}

pub async fn tv_proxy_set_browser(
    Json(body): Json<SetTvBrowserRequest>,
) -> Result<Json<TvBrowserActionResult>, (StatusCode, Json<TvBrowserActionResult>)> {
    let root = match repo_root() {
        Some(r) => r,
        None => {
            let status = current_status();
            return Err((
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(TvBrowserActionResult {
                    ok: false,
                    message: "Could not find oxidesync repo root".into(),
                    detail: None,
                    status,
                }),
            ));
        }
    };
    match set_tv_browser_config(&root, &body.browser) {
        Ok(()) => {
            let status = current_status();
            Ok(Json(TvBrowserActionResult {
                ok: true,
                message: if status.browser_id == "default" {
                    "Using default Playwright Chromium".into()
                } else {
                    format!("TV proxy browser set to {}", status.browser_label)
                },
                detail: status.browser_path.clone(),
                status,
            }))
        }
        Err(msg) => {
            let status = current_status();
            Err((
                StatusCode::BAD_REQUEST,
                Json(TvBrowserActionResult {
                    ok: false,
                    message: msg,
                    detail: None,
                    status,
                }),
            ))
        }
    }
}

pub async fn tv_proxy_install_browser_status() -> Json<TvBrowserInstallJobStatus> {
    let status = current_status();
    let job = BROWSER_INSTALL_JOB.lock().ok();
    let (phase, message, detail, elapsed_sec, running) = if let Some(job) = job.as_ref() {
        let elapsed = job
            .started_at
            .map(|t| t.elapsed().as_secs())
            .unwrap_or(0);
        (
            job.phase,
            job.message.clone(),
            job.detail.clone(),
            elapsed,
            job.phase == BrowserInstallPhase::Running,
        )
    } else {
        (BrowserInstallPhase::Idle, String::new(), None, 0, false)
    };

    let progress = match phase {
        BrowserInstallPhase::Success => 100,
        BrowserInstallPhase::Running => estimate_browser_install_progress(elapsed_sec),
        BrowserInstallPhase::Failed => estimate_browser_install_progress(elapsed_sec).min(95),
        BrowserInstallPhase::Idle => 0,
    };

    Json(TvBrowserInstallJobStatus {
        phase: browser_install_phase_str(phase),
        running,
        message,
        detail,
        elapsed_sec,
        progress,
        status,
    })
}

pub async fn tv_proxy_install_browser() -> Result<
    Json<TvBrowserActionResult>,
    (StatusCode, Json<TvBrowserActionResult>),
> {
    let root = match repo_root() {
        Some(r) => r,
        None => {
            let status = current_status();
            return Err((
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(TvBrowserActionResult {
                    ok: false,
                    message: "Could not find oxidesync repo root".into(),
                    detail: None,
                    status,
                }),
            ));
        }
    };

    if let Ok(job) = BROWSER_INSTALL_JOB.lock() {
        if job.phase == BrowserInstallPhase::Running {
            let status = current_status();
            return Ok(Json(TvBrowserActionResult {
                ok: true,
                message: "Playwright Chromium install already running in the background".into(),
                detail: None,
                status,
            }));
        }
    }

    let brew = crate::homebrew_setup::current_brew_status();
    if !brew.node_available {
        let status = current_status();
        return Err((
            StatusCode::BAD_REQUEST,
            Json(TvBrowserActionResult {
                ok: false,
                message: if brew.brew_available {
                    "Node.js is missing. Use Install Homebrew tools first (brew install node)."
                        .into()
                } else {
                    "Node.js / Homebrew missing. Use Install Homebrew tools, then retry Playwright."
                        .into()
                },
                detail: None,
                status,
            }),
        ));
    }

    let work_dir = {
        let webos = root.join("webos");
        if webos.is_dir() {
            webos
        } else {
            home_dir()
        }
    };
    let root_for_job = root.clone();

    set_browser_install_job(
        BrowserInstallPhase::Running,
        "Installing Playwright Chromium in the background…",
        None,
    );

    tokio::task::spawn_blocking(move || {
        let finish =
            |phase: BrowserInstallPhase, message: String, detail: Option<String>| {
                set_browser_install_job(phase, message, detail);
            };

        set_browser_install_job(
            BrowserInstallPhase::Running,
            "Clearing old Chromium cache…",
            None,
        );

        let browsers = home_dir().join("Library/Caches/ms-playwright");
        let path = crate::cli_env::enriched_path();

        // Drop stale / broken caches so "already installed" cannot stick on a
        // dead chromium-1148 (common when launch fails but files still exist).
        if browsers.is_dir() {
            if let Ok(entries) = std::fs::read_dir(&browsers) {
                for entry in entries.flatten() {
                    let name = entry.file_name();
                    let name = name.to_string_lossy();
                    if name.starts_with("chromium-") || name.starts_with("chromium_headless_shell-")
                    {
                        let _ = std::fs::remove_dir_all(entry.path());
                    }
                }
            }
        }

        set_browser_install_job(
            BrowserInstallPhase::Running,
            "Downloading Playwright Chromium…",
            None,
        );

        let result = (|| {
            // Prefer local CLI from bundled/webos node_modules when present.
            let local_cli = work_dir.join("node_modules/playwright/cli.js");
            let local_core = work_dir.join("node_modules/playwright-core/cli.js");
            if local_cli.is_file() || local_core.is_file() {
                let mut cmd = crate::cli_env::node_script(if local_cli.is_file() {
                    &local_cli
                } else {
                    &local_core
                })?;
                return run_capture_status(
                    cmd.args(["install", "--force", "chromium"])
                        .current_dir(&work_dir)
                        .env("PLAYWRIGHT_BROWSERS_PATH", browsers.as_os_str())
                        .env("PATH", &path),
                );
            }

            // Fresh Mac / DMG: download playwright CLI via npx (no repo package required).
            let mut cmd = crate::cli_env::npx_command()?;
            run_capture_status(
                cmd.args([
                    "--yes",
                    "playwright@1.49.1",
                    "install",
                    "--force",
                    "chromium",
                ])
                .current_dir(&work_dir)
                .env("PLAYWRIGHT_BROWSERS_PATH", browsers.as_os_str())
                .env("PATH", &path)
                .env("npm_config_yes", "true"),
            )
        })();

        match result {
            Ok((0, out)) => {
                let _ = set_tv_browser_config(&root_for_job, "default");
                let status = current_status();
                let detail = out
                    .chars()
                    .rev()
                    .take(800)
                    .collect::<String>()
                    .chars()
                    .rev()
                    .collect::<String>();
                if status.playwright_ready && status.browser_ready {
                    finish(
                        BrowserInstallPhase::Success,
                        "Playwright Chromium ready — restart TV proxy, then play again".into(),
                        Some(detail),
                    );
                } else {
                    finish(
                        BrowserInstallPhase::Success,
                        "Install finished — restart TV proxy if the browser is still missing"
                            .into(),
                        Some(detail),
                    );
                }
            }
            Ok((code, out)) => {
                finish(
                    BrowserInstallPhase::Failed,
                    format!("playwright install failed (exit {code})"),
                    Some(out.chars().take(1200).collect()),
                );
            }
            Err(e) => {
                finish(BrowserInstallPhase::Failed, e, None);
            }
        }
    });

    let status = current_status();
    Ok(Json(TvBrowserActionResult {
        ok: true,
        message: "Playwright Chromium install started in the background — safe to leave Settings"
            .into(),
        detail: None,
        status,
    }))
}

fn run_capture_status(cmd: &mut Command) -> Result<(i32, String), String> {
    let output = cmd
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .output()
        .map_err(|e| format!("spawn failed: {e}"))?;
    let mut text = String::new();
    text.push_str(&String::from_utf8_lossy(&output.stdout));
    if !output.stderr.is_empty() {
        if !text.is_empty() {
            text.push('\n');
        }
        text.push_str(&String::from_utf8_lossy(&output.stderr));
    }
    let code = output.status.code().unwrap_or(1);
    Ok((code, text))
}

pub async fn tv_proxy_start() -> Result<Json<TvProxyStatus>, (StatusCode, Json<TvProxyStatus>)> {
    {
        let mut status = current_status();
        if status.running {
            status.error = None;
            return Ok(Json(status));
        }
    }

    let script = match serve_tv_script() {
        Some(p) => p,
        None => {
            let mut status = current_status();
            let msg = "TV proxy script not found (webos/scripts/serve-tv.mjs)".to_string();
            if let Ok(mut err) = LAST_ERROR.lock() {
                *err = Some(msg.clone());
            }
            status.error = Some(msg);
            return Err((StatusCode::INTERNAL_SERVER_ERROR, Json(status)));
        }
    };

    let root = repo_root().unwrap_or_else(|| script.parent().unwrap().join("../.."));
    if !frontend_out_ready(&root) {
        let mut status = current_status();
        let msg = "TV UI missing or overwritten by desktop build — run `node webos/scripts/serve-tv.mjs` (without --no-build) to rebuild TV assets".to_string();
        if let Ok(mut err) = LAST_ERROR.lock() {
            *err = Some(msg.clone());
        }
        status.error = Some(msg);
        return Err((StatusCode::INTERNAL_SERVER_ERROR, Json(status)));
    }

    let port = std::env::var("TV_PORT")
        .ok()
        .and_then(|p| p.parse().ok())
        .unwrap_or(DEFAULT_PORT);
    let lan = lan_ip();
    let origin = format!("http://{lan}:{port}");
    update_hosted_origin(&root, &origin);

    if let Ok(mut err) = LAST_ERROR.lock() {
        *err = None;
    }

    let mut cmd = match crate::cli_env::node_script(&script) {
        Ok(cmd) => cmd,
        Err(e) => {
            let mut status = current_status();
            if let Ok(mut err) = LAST_ERROR.lock() {
                *err = Some(e.clone());
            }
            status.error = Some(e);
            return Err((StatusCode::INTERNAL_SERVER_ERROR, Json(status)));
        }
    };
    cmd.arg("--no-build")
        .env("TV_PORT", port.to_string())
        .env("OXIDESYNC_ROOT", root.as_os_str())
        .env("PATH", crate::cli_env::enriched_path())
        .env(
            "PLAYWRIGHT_BROWSERS_PATH",
            home_dir().join("Library/Caches/ms-playwright"),
        )
        .current_dir(&root)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    // Default = Playwright Chromium (no Dia welcome). Explicit path from Settings.
    match configured_browser_from_config(&root) {
        Some(path) => {
            cmd.env("OXIDESYNC_TV_BROWSER", path);
            cmd.env_remove("PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH");
        }
        None => {
            cmd.env_remove("OXIDESYNC_TV_BROWSER");
            // Pin the same binary Settings detected so Node does not disagree.
            if let Some(pw) = playwright_chromium_path() {
                cmd.env("PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH", pw);
            } else {
                cmd.env_remove("PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH");
            }
        }
    }
    let (egress_proxy, privacy_egress) = read_egress_settings(&root);
    match egress_proxy {
        Some(proxy) => {
            cmd.env("OXIDESYNC_EGRESS_PROXY", proxy);
        }
        None => {
            cmd.env_remove("OXIDESYNC_EGRESS_PROXY");
        }
    }
    cmd.env(
        "OXIDESYNC_PRIVACY_EGRESS",
        if privacy_egress { "1" } else { "0" },
    );
    configure_detached(&mut cmd);

    match cmd.spawn() {
        Ok(child) => {
            let pid = child.id();
            write_pid(pid);
            // Keep a handle for same-session Stop; Drop does not kill the child,
            // and setsid keeps it alive after Oxidesync exits.
            if let Ok(mut guard) = PROXY.lock() {
                *guard = Some(child);
            }
            // Wait briefly for listen.
            for _ in 0..40 {
                if port_open(port) {
                    break;
                }
                tokio::time::sleep(Duration::from_millis(150)).await;
            }
            let status = current_status();
            if !status.running {
                let mut failed = status;
                let msg = "Proxy process started but port 3005 never opened".to_string();
                if let Ok(mut err) = LAST_ERROR.lock() {
                    *err = Some(msg.clone());
                }
                failed.error = Some(msg);
                return Err((StatusCode::INTERNAL_SERVER_ERROR, Json(failed)));
            }
            Ok(Json(status))
        }
        Err(e) => {
            let mut status = current_status();
            let msg = format!("Could not start node TV proxy: {e}");
            if let Ok(mut err) = LAST_ERROR.lock() {
                *err = Some(msg.clone());
            }
            status.error = Some(msg);
            Err((StatusCode::INTERNAL_SERVER_ERROR, Json(status)))
        }
    }
}

pub async fn tv_proxy_stop() -> Json<TvProxyStatus> {
    let port = std::env::var("TV_PORT")
        .ok()
        .and_then(|p| p.parse().ok())
        .unwrap_or(DEFAULT_PORT);

    if let Ok(mut guard) = PROXY.lock() {
        if let Some(mut child) = guard.take() {
            let pid = child.id();
            let _ = child.kill();
            let _ = child.wait();
            // Also ensure pid is gone (detached grandchildren, if any).
            if pid_alive(pid) {
                kill_pid(pid);
            }
        }
    }
    if let Some(pid) = read_pid() {
        if pid_alive(pid) {
            kill_pid(pid);
        }
        clear_pid();
    }
    // Proxy may have been started outside this session (CLI / earlier run) with
    // no Child handle and a missing/stale pid file — still free :3005.
    if port_open(port) {
        free_port(port);
    }
    if let Ok(mut err) = LAST_ERROR.lock() {
        *err = None;
    }
    // Give the port a moment to release.
    tokio::time::sleep(Duration::from_millis(350)).await;
    if port_open(port) {
        free_port(port);
        tokio::time::sleep(Duration::from_millis(250)).await;
    }
    Json(current_status())
}

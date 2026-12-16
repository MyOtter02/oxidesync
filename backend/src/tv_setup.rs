//! Guided LG webOS setup: install CLI, pair TV, install OxideSolo IPK.

use std::path::{Path, PathBuf};
use std::process::{Child, Command, Output, Stdio};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use axum::http::StatusCode;
use axum::Json;
use serde::{Deserialize, Serialize};

use crate::cli_env;

const DEVICE: &str = "lg-tv";
const DEVICE_PREFIX: &str = "lg-tv";
const APP_ID: &str = "com.oxidesync.solo";
const DEV_PORT: u16 = 9922;
/// Mac TV proxy listen port (OxideSolo connects here — not Dev Mode 9922).
const PROXY_PORT: u16 = 3005;
/// Reuse ares device inventory across pairing/reachability/play in one cast.
const ARES_DEVICE_CACHE_TTL: Duration = Duration::from_secs(3);
/// Soft timeout for `ares-install --listfull` (settings only — never on cast).
const APP_LIST_TIMEOUT: Duration = Duration::from_secs(8);

fn is_oxide_device_name(name: &str) -> bool {
    name == DEVICE || name.starts_with(&format!("{DEVICE_PREFIX}-"))
}

fn sanitize_device_name(raw: &str) -> Option<String> {
    let name = raw.trim();
    if name.is_empty() || !is_oxide_device_name(name) {
        return None;
    }
    Some(name.to_string())
}

#[derive(Serialize)]
pub struct CliStatus {
    pub installed: bool,
    pub version: Option<String>,
    pub tools_dir: String,
    pub ipk_found: bool,
    pub ipk_path: Option<String>,
    pub error: Option<String>,
}

#[derive(Serialize)]
pub struct SetupActionResult {
    pub ok: bool,
    pub message: String,
    pub detail: Option<String>,
}

#[derive(Deserialize)]
pub struct DeviceRequest {
    pub ip: String,
    pub passphrase: String,
    /// Optional display name for this TV in the home list.
    pub label: Option<String>,
    /// Optional ares device id (`lg-tv`, `lg-tv-2`, …).
    /// Omit (and leave `add_new` unset) to rebind My TV (`lg-tv`) to the typed IP.
    pub device: Option<String>,
    /// When true, allocate the next free `lg-tv-N` instead of rebinding My TV.
    #[serde(default)]
    pub add_new: bool,
}

#[derive(Serialize, Clone)]
pub struct HomeTvDevice {
    pub id: String,
    pub label: String,
    pub ip: Option<String>,
    pub online: bool,
    pub brand: String,
    pub description: Option<String>,
}

#[derive(Serialize)]
pub struct HomeTvDevicesResponse {
    pub devices: Vec<HomeTvDevice>,
    pub message: String,
}

fn repo_root() -> Option<PathBuf> {
    if let Ok(root) = std::env::var("OXIDESYNC_ROOT") {
        let p = PathBuf::from(root);
        if p.is_dir() {
            return Some(p);
        }
    }
    if let Ok(root) = std::env::var("OXIDESYNC_TV_ROOT") {
        let p = PathBuf::from(root);
        if p.is_dir() {
            return Some(p);
        }
    }
    let backend = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    backend.parent().map(|p| p.to_path_buf())
}

fn tools_dir() -> PathBuf {
    // Prefer a tools tree that already has ares binaries (bundled DMG runtime).
    let mut candidates: Vec<PathBuf> = Vec::new();
    if let Some(root) = repo_root() {
        candidates.push(root.join("webos/tools"));
    }
    if let Ok(root) = std::env::var("OXIDESYNC_TV_ROOT") {
        candidates.push(PathBuf::from(root).join("webos/tools"));
    }
    let backend = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    candidates.push(backend.join("../webos/tools"));
    candidates.push(PathBuf::from("webos/tools"));

    for dir in &candidates {
        if dir.join("node_modules/.bin/ares").is_file()
            || dir.join("node_modules/.bin/ares-install").is_file()
        {
            return dir.clone();
        }
    }
    candidates
        .into_iter()
        .next()
        .unwrap_or_else(|| PathBuf::from("webos/tools"))
}

fn ares_bin(name: &str) -> PathBuf {
    let tools = tools_dir();
    // Always prefer the real package entry. `.bin` shims resolve modules from
    // the wrong folder once symlinks are flattened inside the .app / App Support copy.
    let js = tools
        .join("node_modules/@webos-tools/cli/bin")
        .join(format!("{name}.js"));
    if js.is_file() {
        return js;
    }
    tools.join("node_modules/.bin").join(name)
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum IpkVariant {
    Light,
    Default,
}

fn parse_ipk_variant(raw: Option<&str>) -> IpkVariant {
    match raw.map(|s| s.trim().to_ascii_lowercase()).as_deref() {
        Some("default") | Some("full") => IpkVariant::Default,
        _ => IpkVariant::Light,
    }
}

fn ipk_variant_label(v: IpkVariant) -> &'static str {
    match v {
        IpkVariant::Light => "light",
        IpkVariant::Default => "default",
    }
}

fn newest_ipk_in(dir: &Path) -> Option<PathBuf> {
    if !dir.is_dir() {
        return None;
    }
    let mut best: Option<(PathBuf, std::time::SystemTime)> = None;
    if let Ok(entries) = std::fs::read_dir(dir) {
        for entry in entries.flatten() {
            let path = entry.path();
            if path.extension().and_then(|e| e.to_str()) != Some("ipk") {
                continue;
            }
            let modified = entry
                .metadata()
                .and_then(|m| m.modified())
                .unwrap_or(std::time::SystemTime::UNIX_EPOCH);
            match &best {
                Some((_, t)) if modified <= *t => {}
                _ => best = Some((path, modified)),
            }
        }
    }
    best.map(|(path, _)| path)
}

/// Resolve OxideSolo .ipk for a variant (`light` hosted shell, `default` full).
fn find_ipk_variant(variant: IpkVariant) -> Option<PathBuf> {
    let root = repo_root()?;
    let dist = root.join("webos/dist");
    let preferred = match variant {
        IpkVariant::Light => newest_ipk_in(&dist.join("light")),
        IpkVariant::Default => newest_ipk_in(&dist.join("default")),
    };
    if preferred.is_some() {
        return preferred;
    }
    // Legacy flat dist/*.ipk (older packages / sync).
    newest_ipk_in(&dist)
}

fn find_ipk() -> Option<PathBuf> {
    find_ipk_variant(IpkVariant::Light).or_else(|| find_ipk_variant(IpkVariant::Default))
}

fn output_to_text(output: &Output) -> String {
    let mut text = String::new();
    text.push_str(&String::from_utf8_lossy(&output.stdout));
    if !output.stderr.is_empty() {
        if !text.is_empty() {
            text.push('\n');
        }
        text.push_str(&String::from_utf8_lossy(&output.stderr));
    }
    text.trim().to_string()
}

fn run_capture(cmd: &mut Command) -> Result<(i32, String), String> {
    let output = cmd
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .output()
        .map_err(|e| format!("Could not run command: {e}"))?;
    let code = output.status.code().unwrap_or(1);
    Ok((code, output_to_text(&output)))
}

fn run_capture_with_timeout(
    cmd: &mut Command,
    timeout: Duration,
    timeout_msg: &str,
) -> Result<(i32, String), String> {
    let mut child = cmd
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("Could not run command: {e}"))?;
    let output = wait_child_with_timeout(&mut child, timeout, timeout_msg)?;
    let code = output.status.code().unwrap_or(1);
    Ok((code, output_to_text(&output)))
}

/// Poll a spawned child until exit or timeout (kill on timeout).
fn wait_child_with_timeout(
    child: &mut Child,
    timeout: Duration,
    timeout_msg: &str,
) -> Result<Output, String> {
    use std::io::Read;
    let start = Instant::now();
    loop {
        match child.try_wait() {
            Ok(Some(status)) => {
                let mut stdout = Vec::new();
                let mut stderr = Vec::new();
                if let Some(mut out) = child.stdout.take() {
                    let _ = out.read_to_end(&mut stdout);
                }
                if let Some(mut err) = child.stderr.take() {
                    let _ = err.read_to_end(&mut stderr);
                }
                return Ok(Output {
                    status,
                    stdout,
                    stderr,
                });
            }
            Ok(None) if start.elapsed() >= timeout => {
                let _ = child.kill();
                let _ = child.wait();
                return Err(timeout_msg.to_string());
            }
            Ok(None) => std::thread::sleep(Duration::from_millis(200)),
            Err(e) => return Err(format!("ares-novacom wait: {e}")),
        }
    }
}

fn ares_cmd(name: &str) -> Result<Command, String> {
    let bin = ares_bin(name);
    if !bin.exists() {
        return Err(format!(
            "webOS CLI tool `{name}` not found. Rebuild the desktop package (CLI is bundled) or open Oxidesync from the oxidesync repo."
        ));
    }
    cli_env::node_script(&bin)
}

fn webos_ssh_key_path(device: &str) -> Option<PathBuf> {
    let home = std::env::var_os("HOME").map(PathBuf::from)?;
    Some(home.join(".ssh").join(format!("{device}_webos")))
}

fn looks_like_ssh_passphrase_error(out: &str) -> bool {
    let lower = out.to_lowercase();
    lower.contains("bad passphrase")
        || lower.contains("malformed openssh private key")
        || lower.contains("incorrect passphrase")
        || lower.contains("encrypted openssh private key")
        || (lower.contains("privatekey") && lower.contains("passphrase"))
}

fn ssh_auth_repair_hint(device: &str) -> String {
    format!(
        "TV SSH key for `{device}` is missing the correct Developer Mode passphrase (or the key is stale). Open Developer Mode on the TV, turn Key Server ON, copy the current 6-character passphrase, then reconnect that TV in Settings → TV setup. After that, try Send LAN IP again."
    )
}

fn map_ares_launch_error(device: &str, action: &str, out: &str) -> String {
    if looks_like_ssh_passphrase_error(out) {
        return format!("{action} failed: {}", ssh_auth_repair_hint(device));
    }
    format!("{action} failed: {out}")
}

/// After ares-novacom --getkey, the key is encrypted. Strip the passphrase so
/// later ares-launch / ares-install work without a stored passphrase (common
/// failure mode when the passphrase in novacom config drifts).
fn unlock_webos_ssh_key(device: &str, passphrase: &str) -> Result<(), String> {
    let key = webos_ssh_key_path(device).ok_or_else(|| {
        "Could not resolve ~/.ssh for the TV private key.".to_string()
    })?;
    if !key.is_file() {
        return Err(format!(
            "TV key missing at {}. Keep Key Server ON and reconnect.",
            key.display()
        ));
    }

    // Confirm passphrase decrypts the key first.
    let check = Command::new("ssh-keygen")
        .args(["-y", "-P", passphrase, "-f"])
        .arg(&key)
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .output()
        .map_err(|e| format!("ssh-keygen check failed: {e}"))?;
    if !check.status.success() {
        let err = String::from_utf8_lossy(&check.stderr);
        return Err(format!(
            "Developer Mode passphrase does not match the TV key. Copy the exact 6-character code from the Developer Mode app (case sensitive), keep Key Server ON, then Connect again. ({err})"
        ));
    }

    // Remove passphrase so ares tools can use the key without config drift.
    let unlock = Command::new("ssh-keygen")
        .args(["-p", "-P", passphrase, "-N", "", "-f"])
        .arg(&key)
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .output()
        .map_err(|e| format!("ssh-keygen unlock failed: {e}"))?;
    if !unlock.status.success() {
        let err = String::from_utf8_lossy(&unlock.stderr);
        return Err(format!(
            "Could not unlock TV SSH key after download: {err}"
        ));
    }

    let mut modify = ares_cmd("ares-setup-device")?;
    let (code, out) = run_capture(
        modify
            .arg("--modify")
            .arg(device)
            .arg("-i")
            .arg(format!("privatekey={device}_webos")),
    )?;
    if code != 0 {
        // Key is unlocked on disk; ares still needs privatekey pointed correctly.
        return Err(format!(
            "TV key unlocked, but ares-setup-device could not save it: {out}"
        ));
    }
    Ok(())
}

fn ensure_tools_package_json(dir: &Path) -> Result<(), String> {
    std::fs::create_dir_all(dir).map_err(|e| format!("mkdir tools: {e}"))?;
    let pkg = dir.join("package.json");
    if pkg.is_file() {
        return Ok(());
    }
    let body = r#"{
  "name": "oxidesync-webos-tools",
  "private": true,
  "dependencies": {
    "@webos-tools/cli": "^3.2.6"
  }
}
"#;
    std::fs::write(&pkg, body).map_err(|e| format!("write package.json: {e}"))
}

pub async fn tv_setup_cli_status() -> Json<CliStatus> {
    let dir = tools_dir();
    let ares = ares_bin("ares");
    let installed = ares.exists();
    let version = if installed {
        ares_cmd("ares")
            .and_then(|mut cmd| run_capture(cmd.arg("--version")))
            .ok()
            .map(|(_, t)| t)
            .filter(|t| !t.is_empty())
    } else {
        None
    };
    let ipk = find_ipk();
    let error = if cli_env::find_node().is_none() {
        Some(
            "Node.js not found on this computer. Install from https://nodejs.org (or `brew install node` on macOS)."
                .into(),
        )
    } else {
        None
    };
    Json(CliStatus {
        installed,
        version,
        tools_dir: dir.display().to_string(),
        ipk_found: ipk.is_some(),
        ipk_path: ipk.map(|p| p.display().to_string()),
        error,
    })
}

pub async fn tv_setup_cli_install() -> Result<Json<SetupActionResult>, (StatusCode, Json<SetupActionResult>)> {
    let dir = tools_dir();
    if let Err(e) = ensure_tools_package_json(&dir) {
        return Err((
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(SetupActionResult {
                ok: false,
                message: e,
                detail: None,
            }),
        ));
    }

    let dir_clone = dir.clone();
    let result = tokio::task::spawn_blocking(move || {
        let mut cmd = cli_env::npm_command()?;
        run_capture(
            cmd.arg("install")
                .current_dir(&dir_clone)
                .env("npm_config_fund", "false")
                .env("npm_config_audit", "false"),
        )
    })
    .await
    .map_err(|e| {
        (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(SetupActionResult {
                ok: false,
                message: format!("Install task failed: {e}"),
                detail: None,
            }),
        )
    })?;

    match result {
        Ok((0, out)) => {
            let ares = ares_bin("ares");
            if !ares.exists() {
                return Err((
                    StatusCode::INTERNAL_SERVER_ERROR,
                    Json(SetupActionResult {
                        ok: false,
                        message: "npm install finished but ares was not found".into(),
                        detail: Some(out),
                    }),
                ));
            }
            Ok(Json(SetupActionResult {
                ok: true,
                message: "webOS CLI installed".into(),
                detail: Some(out),
            }))
        }
        Ok((code, out)) => Err((
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(SetupActionResult {
                ok: false,
                message: format!("npm install failed (exit {code})"),
                detail: Some(out),
            }),
        )),
        Err(e) => Err((
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(SetupActionResult {
                ok: false,
                message: e,
                detail: None,
            }),
        )),
    }
}

fn require_ares(name: &str) -> Result<PathBuf, (StatusCode, Json<SetupActionResult>)> {
    let bin = ares_bin(name);
    if bin.exists() {
        return Ok(bin);
    }
    Err((
        StatusCode::BAD_REQUEST,
        Json(SetupActionResult {
            ok: false,
            message: "webOS CLI is missing from this install. Rebuild the desktop DMG (CLI ships bundled) or open Oxidesync from the oxidesync repo.".into(),
            detail: None,
        }),
    ))
}

pub async fn tv_setup_pair_device(
    Json(body): Json<DeviceRequest>,
) -> Result<Json<SetupActionResult>, (StatusCode, Json<SetupActionResult>)> {
    let ip = body.ip.trim().to_string();
    let passphrase = body.passphrase.trim().to_string();
    if ip.is_empty() || passphrase.is_empty() {
        return Err((
            StatusCode::BAD_REQUEST,
            Json(SetupActionResult {
                ok: false,
                message: "IP and passphrase are required".into(),
                detail: None,
            }),
        ));
    }

    let requested = body
        .device
        .as_deref()
        .and_then(sanitize_device_name);
    let add_new = body.add_new;
    let label = body
        .label
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|s| s.chars().take(40).collect::<String>());

    let _ = require_ares("ares-setup-device")?;
    let _ = require_ares("ares-novacom")?;

    let ip_c = ip.clone();
    let pass_c = passphrase.clone();

    let result = tokio::time::timeout(
        Duration::from_secs(40),
        tokio::task::spawn_blocking(move || {
            // Typed IP always wins: modify the chosen ares device (default My TV).
            // Extra home TVs only when add_new / explicit device id is set.
            let device_name = if let Some(name) = requested {
                name
            } else if add_new {
                next_device_name()
            } else {
                DEVICE.to_string()
            };
            let exists = device_exists(&device_name);
            let description = label
                .clone()
                .unwrap_or_else(|| default_label_for(&device_name, None));

            let mut cmd = ares_cmd("ares-setup-device")?;
            if exists {
                cmd.arg("--modify").arg(&device_name);
            } else {
                cmd.arg("--add").arg(&device_name);
            }
            cmd.arg("-i")
                .arg(format!("host={ip_c}"))
                .arg("-i")
                .arg(format!("port={DEV_PORT}"))
                .arg("-i")
                .arg("username=prisoner")
                .arg("-i")
                .arg(format!("passphrase={pass_c}"))
                .arg("-i")
                .arg(format!("description={description}"));
            let (code, out) = run_capture(&mut cmd)?;
            if code != 0 {
                return Err(format!("ares-setup-device failed: {out}"));
            }

            let mut getkey = ares_cmd("ares-novacom")?;
            getkey
                .arg("--device")
                .arg(&device_name)
                .arg("--getkey")
                .stdin(Stdio::piped())
                .stdout(Stdio::piped())
                .stderr(Stdio::piped());
            let mut child = getkey.spawn().map_err(|e| format!("ares-novacom: {e}"))?;
            if let Some(mut stdin) = child.stdin.take() {
                use std::io::Write;
                let _ = writeln!(stdin, "{pass_c}");
            }
            // Second Connect often hangs here if Key Server is off / already paired.
            // Never block the UI forever — kill and return a clear error.
            let output = wait_child_with_timeout(
                &mut child,
                Duration::from_secs(25),
                "Getting TV key timed out. Keep Developer Mode → Key Server ON, then try Connect again.",
            )?;
            let text = format!(
                "{}\n{}",
                String::from_utf8_lossy(&output.stdout),
                String::from_utf8_lossy(&output.stderr)
            );
            if !output.status.success() {
                return Err(format!(
                    "Could not get TV key. Turn on Key Server in Developer Mode, then retry. {text}"
                ));
            }

            // Unlock key on disk + point ares at it. Encrypted keys with a
            // drifted passphrase cause: "Malformed OpenSSH private key. Bad passphrase?"
            unlock_webos_ssh_key(&device_name, &pass_c)?;

            Ok(format!(
                "{description} paired as {device_name} ({ip_c}). {text}"
            ))
        }),
    )
    .await
    .map_err(|_| {
        (
            StatusCode::GATEWAY_TIMEOUT,
            Json(SetupActionResult {
                ok: false,
                message: "Connect timed out. Keep Key Server ON on the TV, then try again."
                    .into(),
                detail: None,
            }),
        )
    })?
    .map_err(|e| {
        (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(SetupActionResult {
                ok: false,
                message: format!("Pair task failed: {e}"),
                detail: None,
            }),
        )
    })?;

    match result {
        Ok(msg) => {
            invalidate_ares_device_cache();
            Ok(Json(SetupActionResult {
                ok: true,
                message: "TV connected — LAN address sent to OxideSolo".into(),
                detail: Some(msg),
            }))
        }
        Err(e) => Err((
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(SetupActionResult {
                ok: false,
                message: e,
                detail: None,
            }),
        )),
    }
}

fn resolve_install_device() -> Option<String> {
    let devices = list_home_tvs_sync();
    devices
        .iter()
        .find(|d| d.id == DEVICE && d.online)
        .or_else(|| devices.iter().find(|d| d.online))
        .or_else(|| devices.iter().find(|d| d.id == DEVICE))
        .or_else(|| devices.first())
        .map(|d| d.id.clone())
}

fn looks_like_home_lan(ip: &str) -> bool {
    if ip.starts_with("192.168.") || ip.starts_with("10.") {
        return true;
    }
    // RFC1918 172.16.0.0/12 (iPhone hotspot is often 172.20.10.x).
    if let Some(rest) = ip.strip_prefix("172.") {
        if let Some(octet) = rest.split('.').next() {
            if let Ok(n) = octet.parse::<u8>() {
                return (16..=31).contains(&n);
            }
        }
    }
    false
}

/// LAN IP of this Mac for the TV (never loopback / VPN-only).
fn home_lan_ip_for_tv() -> Result<String, String> {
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
            return Ok(candidate);
        }
    }
    if let Ok(socket) = std::net::UdpSocket::bind("0.0.0.0:0") {
        if socket.connect("8.8.8.8:80").is_ok() {
            if let Ok(addr) = socket.local_addr() {
                let candidate = addr.ip().to_string();
                if looks_like_home_lan(&candidate) {
                    return Ok(candidate);
                }
            }
        }
    }
    Err(
        "Could not find this computer’s Wi‑Fi IP (192.168.x / 10.x / 172.16–31.x). Connect to the same Wi‑Fi or hotspot as the TV, then retry."
            .into(),
    )
}

fn sanitize_mac_origin_ip(raw: &str) -> Option<String> {
    let s = raw.trim().trim_start_matches("http://").trim_start_matches("https://");
    let host = s.split('/').next().unwrap_or("").split(':').next().unwrap_or("").trim();
    if looks_like_home_lan(host) {
        Some(host.to_string())
    } else {
        None
    }
}

/// Open OxideSolo on the TV without pushing an IP (user types the Mac IP).
fn launch_oxidesolo(device: &str) -> Result<(), String> {
    let mut close = ares_cmd("ares-launch")?;
    let _ = run_capture(
        close
            .arg("--device")
            .arg(device)
            .arg("--close")
            .arg(APP_ID),
    );
    std::thread::sleep(Duration::from_millis(350));

    let mut launch = ares_cmd("ares-launch")?;
    let (code, out) = run_capture(launch.arg("--device").arg(device).arg(APP_ID))?;
    if code != 0 {
        return Err(map_ares_launch_error(device, "ares-launch", &out));
    }
    Ok(())
}

/// Launch OxideSolo with this home’s Mac proxy URL (explicit user action only).
fn launch_with_mac_origin(device: &str, lan_ip: &str) -> Result<String, String> {
    let ip = sanitize_mac_origin_ip(lan_ip)
        .ok_or_else(|| format!("Refusing to send non-home IP to TV: {lan_ip}"))?;
    let origin = format!("http://{ip}:{PROXY_PORT}");
    let params = serde_json::json!({
        "macOrigin": origin,
        "forgetMac": true,
    });

    let mut close = ares_cmd("ares-launch")?;
    let _ = run_capture(
        close
            .arg("--device")
            .arg(device)
            .arg("--close")
            .arg(APP_ID),
    );
    std::thread::sleep(Duration::from_millis(350));

    let mut launch = ares_cmd("ares-launch")?;
    let (code, out) = run_capture(
        launch
            .arg("--device")
            .arg(device)
            .arg("-p")
            .arg(params.to_string())
            .arg(APP_ID),
    )?;
    if code != 0 {
        return Err(map_ares_launch_error(
            device,
            "ares-launch (send LAN IP)",
            &out,
        ));
    }
    Ok(origin)
}

fn rebuild_ipk(variant: IpkVariant) -> Result<PathBuf, String> {
    let root = repo_root().ok_or_else(|| "Could not find repo root".to_string())?;
    let script = match variant {
        IpkVariant::Light => root.join("webos/scripts/build-hosted.mjs"),
        IpkVariant::Default => root.join("webos/scripts/build.mjs"),
    };
    if !script.is_file() {
        return Err(format!("Missing {}", script.display()));
    }
    // Packaged DMG runtime is not a full checkout — skip rebuild and use the
    // bundled .ipk instead (resolved by resolve_ipk_for_install).
    let looks_like_full_repo = root.join("frontend/package.json").is_file()
        && root.join("tauri/package.json").is_file();
    if !looks_like_full_repo {
        return Err("not a full repo".into());
    }
    let mut cmd = Command::new("node");
    cmd.arg(&script).current_dir(&root);
    let (code, out) = run_capture(&mut cmd)?;
    if code != 0 {
        return Err(format!(
            "build {} IPK failed: {out}",
            ipk_variant_label(variant)
        ));
    }
    find_ipk_variant(variant).ok_or_else(|| {
        format!(
            "{} IPK built but not found under webos/dist/{}",
            ipk_variant_label(variant),
            ipk_variant_label(variant)
        )
    })
}

fn resolve_ipk_for_install(variant: IpkVariant) -> Result<PathBuf, String> {
    match rebuild_ipk(variant) {
        Ok(path) => Ok(path),
        Err(rebuild_err) => find_ipk_variant(variant).ok_or_else(|| {
            format!(
                "No OxideSolo {} .ipk found. Run `npm run package:{}` in tauri/ or build the TV IPK. ({rebuild_err})",
                ipk_variant_label(variant),
                ipk_variant_label(variant)
            )
        }),
    }
}

#[derive(Deserialize, Default)]
pub struct InstallAppRequest {
    /// `light` (hosted shell, recommended) or `default` (full offline package).
    #[serde(default)]
    pub variant: Option<String>,
}

pub async fn tv_setup_install_app(
    Json(body): Json<InstallAppRequest>,
) -> Result<Json<SetupActionResult>, (StatusCode, Json<SetupActionResult>)> {
    let _ = require_ares("ares-install")?;
    let _ = require_ares("ares-launch")?;
    let variant = parse_ipk_variant(body.variant.as_deref());

    let result = tokio::task::spawn_blocking(move || {
        let ipk = resolve_ipk_for_install(variant)?;
        let device = resolve_install_device().ok_or_else(|| {
            "No paired TV found. Connect the TV in LG TV setup first.".to_string()
        })?;
        let mut install = ares_cmd("ares-install")?;
        let (code, out) = run_capture(
            install
                .arg("--device")
                .arg(&device)
                .arg(&ipk),
        )?;
        if code != 0 {
            return Err(map_ares_launch_error(&device, "ares-install", &out));
        }
        let _ = launch_oxidesolo(&device);
        let kind = ipk_variant_label(variant);
        Ok(format!(
            "Installed OxideSolo {kind} on {device}: {}\n{}\nOpen OxideSolo — connect a device (LAN IP) from LG TV setup.",
            ipk.display(),
            out
        ))
    })
    .await
    .map_err(|e| {
        (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(SetupActionResult {
                ok: false,
                message: format!("Install task failed: {e}"),
                detail: None,
            }),
        )
    })?;

    match result {
        Ok(detail) => Ok(Json(SetupActionResult {
            ok: true,
            message: format!(
                "OxideSolo {} installed and launched on the TV",
                ipk_variant_label(variant)
            ),
            detail: Some(detail),
        })),
        Err(e) => Err((
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(SetupActionResult {
                ok: false,
                message: e,
                detail: None,
            }),
        )),
    }
}

#[derive(Deserialize, Default)]
pub struct SendMacIpRequest {
    /// Optional override (defaults to this Mac’s Wi‑Fi LAN IP).
    pub ip: Option<String>,
    /// Optional ares device id (`lg-tv`, …). Defaults to My TV / first online.
    pub device: Option<String>,
}

/// Explicitly send this home’s Mac proxy IP to OxideSolo on the TV.
pub async fn tv_setup_send_mac_ip(
    Json(body): Json<SendMacIpRequest>,
) -> Result<Json<SetupActionResult>, (StatusCode, Json<SetupActionResult>)> {
    let _ = require_ares("ares-launch")?;

    let result = tokio::task::spawn_blocking(move || {
        let lan_ip = match body.ip.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
            Some(raw) => sanitize_mac_origin_ip(raw).ok_or_else(|| {
                format!("IP must be a LAN address (192.168.x / 10.x / 172.16–31.x), got {raw}")
            })?,
            None => home_lan_ip_for_tv()?,
        };

        let device = body
            .device
            .as_deref()
            .and_then(sanitize_device_name)
            .or_else(resolve_install_device)
            .ok_or_else(|| {
                "No paired TV found. Connect the TV in LG TV setup first.".to_string()
            })?;

        let origin = launch_with_mac_origin(&device, &lan_ip)?;
        Ok(format!(
            "Sent TV proxy {origin} to {device}. OxideSolo should open home on that address."
        ))
    })
    .await
    .map_err(|e| {
        (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(SetupActionResult {
                ok: false,
                message: format!("Send LAN IP task failed: {e}"),
                detail: None,
            }),
        )
    })?;

    match result {
        Ok(detail) => Ok(Json(SetupActionResult {
            ok: true,
            message: "LAN IP sent to TV".into(),
            detail: Some(detail),
        })),
        Err(e) => Err((
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(SetupActionResult {
                ok: false,
                message: e,
                detail: None,
            }),
        )),
    }
}

#[derive(Serialize)]
pub struct AppVersionStatus {
    pub app_id: String,
    pub package_version: Option<String>,
    pub installed_version: Option<String>,
    pub installed: bool,
    pub update_available: bool,
    /// Paired but ares cannot list/install — Dev Mode Key Server is likely OFF.
    pub needs_key_server: bool,
    pub paired: bool,
    pub ipk_found: bool,
    pub error: Option<String>,
}

fn looks_like_key_server_off(err: &str) -> bool {
    // Passphrase / SSH key problems are not Key Server — do not mislabel them.
    if looks_like_ssh_passphrase_error(err) {
        return false;
    }
    let lower = err.to_ascii_lowercase();
    lower.contains("timed out")
        || lower.contains("etimedout")
        || lower.contains("econnrefused")
        || lower.contains("no route to host")
        || lower.contains("host is down")
        || lower.contains("novacom")
        || lower.contains("key server")
        || lower.contains("developer mode")
        || lower.contains("connection refused")
}

fn read_package_version() -> Option<String> {
    let root = repo_root()?;
    let candidates = [
        root.join("webos/dist/app/appinfo.json"),
        root.join("webos/dist/light/appinfo.json"),
        root.join("webos/dist/default/appinfo.json"),
        root.join("webos/appinfo.json"),
        root.join("tauri/src-tauri/resources/tv-proxy/appinfo.json"),
    ];
    let mut best: Option<(u64, u64, u64, String)> = None;
    for path in candidates {
        if !path.is_file() {
            continue;
        }
        let Ok(text) = std::fs::read_to_string(&path) else {
            continue;
        };
        let Ok(json) = serde_json::from_str::<serde_json::Value>(&text) else {
            continue;
        };
        let Some(raw) = json.get("version").and_then(|v| v.as_str()) else {
            continue;
        };
        let trimmed = raw.trim();
        if trimmed.is_empty() {
            continue;
        }
        let Some(sem) = parse_semver(trimmed) else {
            if best.is_none() {
                best = Some((0, 0, 0, trimmed.to_string()));
            }
            continue;
        };
        let cand = (sem.0, sem.1, sem.2, trimmed.to_string());
        if best
            .as_ref()
            .map(|b| (cand.0, cand.1, cand.2) > (b.0, b.1, b.2))
            .unwrap_or(true)
        {
            best = Some(cand);
        }
    }
    // Also consider the newest packaged .ipk filename.
    if let Some(ipk) = find_ipk() {
        if let Some(name) = ipk.file_name().map(|n| n.to_string_lossy().into_owned()) {
            if let Some(cap) = regex::Regex::new(r"_(\d+\.\d+\.\d+)_")
                .ok()
                .and_then(|re| re.captures(&name))
            {
                let ver = cap[1].to_string();
                if let Some(sem) = parse_semver(&ver) {
                    let cand = (sem.0, sem.1, sem.2, ver);
                    if best
                        .as_ref()
                        .map(|b| (cand.0, cand.1, cand.2) > (b.0, b.1, b.2))
                        .unwrap_or(true)
                    {
                        best = Some(cand);
                    }
                }
            }
        }
    }
    best.map(|(_, _, _, v)| v)
}

fn parse_semver(v: &str) -> Option<(u64, u64, u64)> {
    let mut parts = v.trim().split('.');
    let major = parts.next()?.parse().ok()?;
    let minor = parts.next().unwrap_or("0").parse().unwrap_or(0);
    let patch = parts.next().unwrap_or("0").parse().unwrap_or(0);
    Some((major, minor, patch))
}

fn version_newer(package: &str, installed: &str) -> bool {
    match (parse_semver(package), parse_semver(installed)) {
        (Some(p), Some(i)) => p > i,
        _ => package.trim() != installed.trim(),
    }
}

fn parse_installed_version(listfull: &str) -> Option<String> {
    let mut in_app = false;
    for line in listfull.lines() {
        let trimmed = line.trim();
        let lower = trimmed.to_ascii_lowercase();
        if lower.starts_with("id") && trimmed.contains(':') {
            let id = trimmed
                .split_once(':')
                .map(|(_, rest)| rest.trim())
                .unwrap_or("");
            in_app = id == APP_ID;
            continue;
        }
        if in_app && lower.starts_with("version") && trimmed.contains(':') {
            let ver = trimmed
                .split_once(':')
                .map(|(_, rest)| rest.trim())
                .unwrap_or("")
                .to_string();
            if !ver.is_empty() {
                return Some(ver);
            }
        }
    }
    // Also accept compact forms: "com.oxidesync.solo 0.6.0"
    for line in listfull.lines() {
        let trimmed = line.trim();
        if trimmed.starts_with(APP_ID) {
            let rest = trimmed[APP_ID.len()..].trim();
            if let Some(ver) = rest.split_whitespace().next() {
                if parse_semver(ver).is_some() {
                    return Some(ver.to_string());
                }
            }
        }
    }
    None
}

fn device_is_paired() -> bool {
    !list_ares_oxide_devices_sync().is_empty()
}

fn resolve_target_device(requested: Option<&str>) -> Option<String> {
    let devices = list_ares_oxide_devices_sync();
    if devices.is_empty() {
        return None;
    }
    if let Some(name) = requested.and_then(sanitize_device_name) {
        if devices.iter().any(|d| d.id == name) {
            return Some(name);
        }
        return None;
    }
    if devices.iter().any(|d| d.id == DEVICE) {
        return Some(DEVICE.to_string());
    }
    devices.first().map(|d| d.id.clone())
}

fn device_exists(name: &str) -> bool {
    ares_cmd("ares-setup-device")
        .and_then(|mut cmd| run_capture(cmd.arg("--list")))
        .map(|(_, out)| out.split_whitespace().any(|token| token == name))
        .unwrap_or(false)
}

fn default_label_for(name: &str, description: Option<&str>) -> String {
    if let Some(desc) = description.map(str::trim).filter(|s| !s.is_empty()) {
        if !desc.eq_ignore_ascii_case("oxidesolo lg tv") {
            return desc.to_string();
        }
    }
    if name == DEVICE {
        "My TV".into()
    } else if let Some(suffix) = name.strip_prefix(&format!("{DEVICE_PREFIX}-")) {
        format!("TV {suffix}")
    } else {
        name.to_string()
    }
}

fn next_device_name() -> String {
    if !device_exists(DEVICE) {
        return DEVICE.to_string();
    }
    for n in 2..32 {
        let candidate = format!("{DEVICE_PREFIX}-{n}");
        if !device_exists(&candidate) {
            return candidate;
        }
    }
    format!("{DEVICE_PREFIX}-{}", chrono_like_slot())
}

fn chrono_like_slot() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs() % 10_000)
        .unwrap_or(1)
}

#[derive(Clone)]
struct AresOxideDevice {
    id: String,
    label: String,
    ip: Option<String>,
    brand: String,
    description: Option<String>,
}

struct AresDeviceCache {
    at: Instant,
    devices: Vec<AresOxideDevice>,
}

static ARES_DEVICE_CACHE: Mutex<Option<AresDeviceCache>> = Mutex::new(None);

fn invalidate_ares_device_cache() {
    if let Ok(mut guard) = ARES_DEVICE_CACHE.lock() {
        *guard = None;
    }
}

/// Parse OxideSolo-managed TVs from `ares-setup-device --listfull` (no TCP probes).
fn list_ares_oxide_devices_uncached() -> Vec<AresOxideDevice> {
    let mut cmd = match ares_cmd("ares-setup-device") {
        Ok(c) => c,
        Err(_) => return Vec::new(),
    };
    let (code, out) = match run_capture(cmd.arg("--listfull")) {
        Ok(v) => v,
        Err(_) => return Vec::new(),
    };
    if code != 0 {
        return Vec::new();
    }
    let json: serde_json::Value = match serde_json::from_str(&out) {
        Ok(v) => v,
        Err(_) => return Vec::new(),
    };
    let devices = match json.as_array() {
        Some(arr) => arr,
        None => return Vec::new(),
    };
    let mut out_devices = Vec::new();
    for device in devices {
        let name = device.get("name").and_then(|v| v.as_str()).unwrap_or("");
        if !is_oxide_device_name(name) {
            continue;
        }
        let description = device
            .get("description")
            .and_then(|v| v.as_str())
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty());
        let ip = device
            .pointer("/deviceinfo/ip")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim()
            .to_string();
        let ip_opt = if ip.is_empty() { None } else { Some(ip) };
        out_devices.push(AresOxideDevice {
            id: name.to_string(),
            label: default_label_for(name, description.as_deref()),
            ip: ip_opt,
            brand: "lg".into(),
            description,
        });
    }
    out_devices.sort_by(|a, b| {
        let a_primary = if a.id == DEVICE { 0 } else { 1 };
        let b_primary = if b.id == DEVICE { 0 } else { 1 };
        a_primary
            .cmp(&b_primary)
            .then_with(|| a.label.to_ascii_lowercase().cmp(&b.label.to_ascii_lowercase()))
    });
    out_devices
}

fn list_ares_oxide_devices_sync() -> Vec<AresOxideDevice> {
    if let Ok(guard) = ARES_DEVICE_CACHE.lock() {
        if let Some(cache) = guard.as_ref() {
            if cache.at.elapsed() < ARES_DEVICE_CACHE_TTL {
                return cache.devices.clone();
            }
        }
    }
    let devices = list_ares_oxide_devices_uncached();
    if let Ok(mut guard) = ARES_DEVICE_CACHE.lock() {
        *guard = Some(AresDeviceCache {
            at: Instant::now(),
            devices: devices.clone(),
        });
    }
    devices
}

/// Probe Dev Mode ports in parallel so multi-TV homes don't wait sequentially.
fn probe_devices_online(devices: Vec<AresOxideDevice>) -> Vec<HomeTvDevice> {
    use std::thread;

    let handles: Vec<_> = devices
        .into_iter()
        .map(|device| {
            thread::spawn(move || {
                let online = device
                    .ip
                    .as_ref()
                    .map(|addr| tcp_port_open(addr, DEV_PORT, 700))
                    .unwrap_or(false);
                HomeTvDevice {
                    id: device.id,
                    label: device.label,
                    ip: device.ip,
                    online,
                    brand: device.brand,
                    description: device.description,
                }
            })
        })
        .collect();

    handles
        .into_iter()
        .filter_map(|h| h.join().ok())
        .collect()
}

/// Read OxideSolo-managed TVs from `ares-setup-device --listfull` + online probes.
fn list_home_tvs_sync() -> Vec<HomeTvDevice> {
    probe_devices_online(list_ares_oxide_devices_sync())
}

/// Read paired device host IP from `ares-setup-device --listfull` (no TCP probes).
fn paired_device_ip_for(name: &str) -> Option<String> {
    list_ares_oxide_devices_sync()
        .into_iter()
        .find(|d| d.id == name)
        .and_then(|d| d.ip)
}

fn paired_device_ip() -> Option<String> {
    paired_device_ip_for(DEVICE)
}

/// Read IP + Developer Mode passphrase from `~/.webos/tv/novacom-devices.json`.
fn novacom_credentials_for(device: &str) -> Option<(String, String)> {
    let home = std::env::var_os("HOME").map(PathBuf::from)?;
    let path = home.join(".webos/tv/novacom-devices.json");
    let raw = std::fs::read_to_string(path).ok()?;
    let json: serde_json::Value = serde_json::from_str(&raw).ok()?;
    let devices = json.as_array()?;
    for entry in devices {
        let name = entry.get("name").and_then(|v| v.as_str()).unwrap_or("");
        if name != device {
            continue;
        }
        let host = entry
            .get("host")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim()
            .to_string();
        let passphrase = entry
            .get("passphrase")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim()
            .to_string();
        if host.is_empty() && passphrase.is_empty() {
            return None;
        }
        return Some((host, passphrase));
    }
    None
}

fn tcp_port_open(ip: &str, port: u16, timeout_ms: u64) -> bool {
    let Ok(ip_addr) = ip.parse::<std::net::IpAddr>() else {
        return false;
    };
    let addr = std::net::SocketAddr::new(ip_addr, port);
    std::net::TcpStream::connect_timeout(&addr, Duration::from_millis(timeout_ms)).is_ok()
}

/// (paired, reachable, ip, message)
fn tv_reachability_sync_for(device: Option<&str>) -> (bool, bool, Option<String>, String) {
    let Some(target) = resolve_target_device(device) else {
        return (
            false,
            false,
            None,
            "TV is not paired yet. Open TV setup and connect first.".into(),
        );
    };
    let Some(ip) = paired_device_ip_for(&target) else {
        return (
            true,
            false,
            None,
            format!("Paired TV IP for {target} is unknown. Re-connect in TV setup."),
        );
    };
    if tcp_port_open(&ip, DEV_PORT, 1800) {
        (
            true,
            true,
            Some(ip.clone()),
            format!("{target} is reachable at {ip}:{DEV_PORT}"),
        )
    } else {
        (
            true,
            false,
            Some(ip.clone()),
            format!(
                "{target} looks offline (cannot reach {ip}:{DEV_PORT}). Turn the TV on, keep Developer Mode + Key Server enabled, and stay on the same Wi-Fi."
            ),
        )
    }
}

fn friendly_ares_launch_error(raw: &str) -> String {
    let lower = raw.to_ascii_lowercase();
    if lower.contains("connection timed out")
        || lower.contains("timed out")
        || lower.contains("etimedout")
        || lower.contains("econnrefused")
        || lower.contains("no route to host")
        || lower.contains("host is down")
    {
        if let Some(ip) = paired_device_ip() {
            return format!(
                "TV is unreachable ({ip}:{DEV_PORT}). Turn the TV on, confirm Developer Mode is active, and check the IP in LG TV setup."
            );
        }
        return "TV is unreachable. Turn the TV on, confirm Developer Mode is active, and check the IP in LG TV setup.".into();
    }
    format!("ares-launch failed: {raw}")
}

/// GET /api/tv-setup/app-version — compare packaged IPK vs app on the paired TV.
pub async fn tv_setup_app_version() -> Json<AppVersionStatus> {
    let package_version = read_package_version();
    let ipk_found = find_ipk().is_some();
    let paired = tokio::task::spawn_blocking(device_is_paired)
        .await
        .unwrap_or(false);

    if !paired {
        return Json(AppVersionStatus {
            app_id: APP_ID.into(),
            package_version,
            installed_version: None,
            installed: false,
            update_available: false,
            needs_key_server: false,
            paired: false,
            ipk_found,
            error: Some("TV is not paired yet. Connect in LG TV setup first.".into()),
        });
    }

    if !ares_bin("ares-install").exists() {
        return Json(AppVersionStatus {
            app_id: APP_ID.into(),
            package_version,
            installed_version: None,
            installed: false,
            update_available: false,
            needs_key_server: false,
            paired: true,
            ipk_found,
            error: Some("webOS CLI is not installed yet.".into()),
        });
    }

    let listed = tokio::task::spawn_blocking(|| {
        let device = resolve_install_device().unwrap_or_else(|| DEVICE.to_string());
        let mut cmd = match ares_cmd("ares-install") {
            Ok(cmd) => cmd,
            Err(e) => return Err((device, e)),
        };
        // Hard cap — offline TVs used to stall settings (and formerly Send to TV) for ages.
        match run_capture_with_timeout(
            cmd.arg("--device").arg(&device).arg("--listfull"),
            APP_LIST_TIMEOUT,
            &format!(
                "Timed out listing apps on {device}. Turn the TV on and keep Developer Mode active."
            ),
        ) {
            Ok((code, out)) => Ok((device, code, out)),
            Err(e) => Err((device, e)),
        }
    })
    .await;

    let (installed_version, error) = match listed {
        Ok(Ok((device, 0, out))) => {
            let ver = parse_installed_version(&out);
            if ver.is_none() && out.to_ascii_lowercase().contains(APP_ID) {
                (
                    None,
                    Some(
                        "OxideSolo is on the TV, but version could not be read."
                            .into(),
                    ),
                )
            } else if ver.is_none() {
                (
                    None,
                    Some(format!(
                        "OxideSolo is not installed on {device} yet (or list was empty)."
                    )),
                )
            } else {
                (ver, None)
            }
        }
        Ok(Ok((device, _code, out))) => {
            let mapped = if looks_like_ssh_passphrase_error(&out) {
                ssh_auth_repair_hint(&device)
            } else {
                format!("Could not list TV apps on {device}: {out}")
            };
            (None, Some(mapped))
        }
        Ok(Err((device, e))) => {
            let mapped = if looks_like_ssh_passphrase_error(&e) {
                ssh_auth_repair_hint(&device)
            } else {
                e
            };
            (None, Some(mapped))
        }
        Err(e) => (None, Some(format!("Version check failed: {e}"))),
    };

    let installed = installed_version.is_some()
        || error
            .as_ref()
            .map(|e| e.contains("version could not be read"))
            .unwrap_or(false);

    let ssh_broken = error
        .as_ref()
        .map(|e| looks_like_ssh_passphrase_error(e))
        .unwrap_or(false);

    let update_available = match (&package_version, &installed_version) {
        (Some(pkg), Some(inst)) => version_newer(pkg, inst),
        // List succeeded and app is missing — treat as install needed.
        (Some(_), None) if paired && ipk_found && !installed && error.is_none() => true,
        // Explicit "not installed" message from a successful empty list path.
        (Some(_), None)
            if paired
                && ipk_found
                && error
                    .as_ref()
                    .map(|e| e.contains("not installed"))
                    .unwrap_or(false) =>
        {
            true
        }
        _ => false,
    };

    let needs_key_server = !ssh_broken
        && error
            .as_ref()
            .map(|e| looks_like_key_server_off(e))
            .unwrap_or(false);

    Json(AppVersionStatus {
        app_id: APP_ID.into(),
        package_version,
        installed_version,
        installed,
        update_available,
        needs_key_server,
        paired,
        ipk_found,
        error,
    })
}

#[derive(Deserialize)]
pub struct PlayOnTvRequest {
    pub media: String,
    pub id: u32,
    pub season: Option<u32>,
    pub episode: Option<u32>,
    /// Resume position in seconds (Continue Watching).
    pub t: Option<f64>,
    /// anime | general — routes Mac TV resolve to the matching stream plugin.
    pub content: Option<String>,
    /// Preferred Sub/Dub / CDN server for the active stream plugin.
    pub server: Option<String>,
    /// Target home TV ares id (`lg-tv`, `lg-tv-2`, …).
    pub device: Option<String>,
}

#[derive(Deserialize)]
pub struct StopCastRequest {
    pub device: Option<String>,
}

/// GET /api/tv-setup/devices — home TVs (My TV + extras) with online status.
pub async fn tv_setup_list_devices() -> Json<HomeTvDevicesResponse> {
    let devices = tokio::task::spawn_blocking(list_home_tvs_sync)
        .await
        .unwrap_or_default();
    let online = devices.iter().filter(|d| d.online).count();
    let message = if devices.is_empty() {
        "No TVs paired yet. Add a TV to get started.".into()
    } else if online == 0 {
        format!(
            "{} TV{} paired, none online right now.",
            devices.len(),
            if devices.len() == 1 { "" } else { "s" }
        )
    } else {
        format!(
            "{} of {} TV{} online.",
            online,
            devices.len(),
            if devices.len() == 1 { "" } else { "s" }
        )
    };
    Json(HomeTvDevicesResponse { devices, message })
}

#[derive(Deserialize)]
pub struct RemoveDeviceRequest {
    /// ares device id (`lg-tv`, `lg-tv-2`, …).
    pub device: String,
}

fn remove_device_sync(name: &str) -> Result<String, String> {
    if !is_oxide_device_name(name) {
        return Err("Only OxideSolo TVs can be removed from this list.".into());
    }
    // Close OxideSolo if the TV is on — remove still works while online/active.
    if let Ok(mut close) = ares_cmd("ares-launch") {
        let _ = run_capture(
            close
                .arg("--device")
                .arg(name)
                .arg("--close")
                .arg(APP_ID),
        );
    }
    // Prefer another oxide TV (or emulator) as ares default before delete.
    let others: Vec<String> = list_home_tvs_sync()
        .into_iter()
        .map(|d| d.id)
        .filter(|id| id != name)
        .collect();
    if let Some(next) = others.first() {
        if let Ok(mut def) = ares_cmd("ares-setup-device") {
            let _ = run_capture(def.arg("--default").arg(next));
        }
    } else if let Ok(mut def) = ares_cmd("ares-setup-device") {
        let _ = run_capture(def.arg("--default").arg("emulator"));
    }

    let mut cmd = ares_cmd("ares-setup-device")?;
    let (code, out) = run_capture(cmd.arg("--remove").arg(name))?;
    // Treat "already gone" as success so sticky UI rows can be cleared.
    let gone = !device_exists(name);
    if code != 0 && !gone {
        return Err(format!("Could not remove TV `{name}`: {out}"));
    }
    // Drop the SSH key ares stored for this slot (best-effort).
    if let Some(home) = std::env::var_os("HOME").map(PathBuf::from) {
        let key = home.join(".ssh").join(format!("{name}_webos"));
        let _ = std::fs::remove_file(key);
        let pub_key = home.join(".ssh").join(format!("{name}_webos.pub"));
        let _ = std::fs::remove_file(pub_key);
    }
    Ok(format!("Removed {name} from this computer."))
}

/// POST /api/tv-setup/devices/remove — unpair a home TV from this Mac.
pub async fn tv_setup_remove_device(
    Json(body): Json<RemoveDeviceRequest>,
) -> Result<Json<SetupActionResult>, (StatusCode, Json<SetupActionResult>)> {
    let name = match sanitize_device_name(&body.device) {
        Some(n) => n,
        None => {
            return Err((
                StatusCode::BAD_REQUEST,
                Json(SetupActionResult {
                    ok: false,
                    message: "Invalid TV id.".into(),
                    detail: None,
                }),
            ));
        }
    };

    let result = tokio::task::spawn_blocking(move || remove_device_sync(&name))
        .await
        .map_err(|e| {
            (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(SetupActionResult {
                    ok: false,
                    message: format!("Remove task failed: {e}"),
                    detail: None,
                }),
            )
        })?;

    match result {
        Ok(msg) => {
            invalidate_ares_device_cache();
            Ok(Json(SetupActionResult {
                ok: true,
                message: msg,
                detail: None,
            }))
        }
        Err(e) => Err((
            StatusCode::BAD_REQUEST,
            Json(SetupActionResult {
                ok: false,
                message: e,
                detail: None,
            }),
        )),
    }
}

/// POST /api/tv-setup/play — launch OxideSolo on the paired TV with a title.
pub async fn tv_setup_play_on_tv(
    Json(body): Json<PlayOnTvRequest>,
) -> Result<Json<SetupActionResult>, (StatusCode, Json<SetupActionResult>)> {
    let media = match body.media.trim().to_ascii_lowercase().as_str() {
        "movie" | "tv" => body.media.trim().to_ascii_lowercase(),
        _ => {
            return Err((
                StatusCode::BAD_REQUEST,
                Json(SetupActionResult {
                    ok: false,
                    message: "media must be movie or tv".into(),
                    detail: None,
                }),
            ));
        }
    };
    if body.id == 0 {
        return Err((
            StatusCode::BAD_REQUEST,
            Json(SetupActionResult {
                ok: false,
                message: "id is required".into(),
                detail: None,
            }),
        ));
    }

    let requested_device = body.device.clone();
    let _ = require_ares("ares-launch")?;
    let target = tokio::task::spawn_blocking(move || resolve_target_device(requested_device.as_deref()))
        .await
        .unwrap_or(None);
    let Some(target) = target else {
        return Err((
            StatusCode::BAD_REQUEST,
            Json(SetupActionResult {
                ok: false,
                message: "TV is not paired yet. Open TV setup and connect first.".into(),
                detail: None,
            }),
        ));
    };

    // Fail fast if the TV is off / Dev Mode port closed (avoids long ares timeouts).
    let target_for_check = target.clone();
    let (_, reachable, ip, message) =
        tokio::task::spawn_blocking(move || tv_reachability_sync_for(Some(&target_for_check)))
            .await
            .unwrap_or((
                false,
                false,
                None,
                "Could not check whether the TV is on.".into(),
            ));
    if !reachable {
        return Err((
            StatusCode::BAD_GATEWAY,
            Json(SetupActionResult {
                ok: false,
                message,
                detail: ip,
            }),
        ));
    }

    let season = body.season.unwrap_or(1).max(1);
    let episode = body.episode.unwrap_or(1).max(1);
    let resume_t = body.t.unwrap_or(0.0).max(0.0);
    let content = body
        .content
        .as_deref()
        .map(|c| c.trim().to_ascii_lowercase())
        .filter(|c| c == "anime" || c == "general");
    let server = body
        .server
        .as_deref()
        .map(|s| s.trim().to_ascii_lowercase())
        .filter(|s| !s.is_empty() && s != "auto" && s != "null");
    let mut params = serde_json::json!({
        "media": media,
        "id": body.id,
        "s": season,
        "e": episode,
        "play": 1,
    });
    if resume_t >= 5.0 {
        params["t"] = serde_json::json!(resume_t.round() as u64);
    }
    if let Some(c) = content {
        params["content"] = serde_json::json!(c);
    }
    if let Some(s) = server {
        params["server"] = serde_json::json!(s);
        if s == "dub" {
            params["audio"] = serde_json::json!("dub");
        } else if s == "sub" {
            params["audio"] = serde_json::json!("original");
        }
    }

    let device_for_launch = target.clone();
    let result = tokio::task::spawn_blocking(move || {
        // Close first so relaunch always delivers fresh PalmSystem.launchParams.
        let mut close = ares_cmd("ares-launch")?;
        let _ = run_capture(
            close
                .arg("--device")
                .arg(&device_for_launch)
                .arg("--close")
                .arg(APP_ID),
        );

        // Brief settle so relaunch delivers fresh PalmSystem.launchParams.
        std::thread::sleep(Duration::from_millis(200));

        let mut launch = ares_cmd("ares-launch")?;
        let (code, out) = run_capture(
            launch
                .arg("--device")
                .arg(&device_for_launch)
                .arg("-p")
                .arg(params.to_string())
                .arg(APP_ID),
        )?;
        if code != 0 {
            return Err(friendly_ares_launch_error(&out));
        }
        Ok(out)
    })
    .await
    .map_err(|e| {
        (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(SetupActionResult {
                ok: false,
                message: format!("Play-on-TV task failed: {e}"),
                detail: None,
            }),
        )
    })?;

    match result {
        Ok(detail) => Ok(Json(SetupActionResult {
            ok: true,
            message: format!(
                "Playing on {target} ({media} {id})",
                id = body.id
            ),
            detail: Some(detail),
        })),
        Err(e) => Err((
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(SetupActionResult {
                ok: false,
                message: e,
                detail: None,
            }),
        )),
    }
}

/// POST /api/tv-setup/stop — close OxideSolo on the paired TV (end cast).
pub async fn tv_setup_stop_cast(
    body: Result<Json<StopCastRequest>, axum::extract::rejection::JsonRejection>,
) -> Result<Json<SetupActionResult>, (StatusCode, Json<SetupActionResult>)> {
    let requested = body.ok().and_then(|Json(b)| b.device);
    let _ = require_ares("ares-launch")?;
    let target = tokio::task::spawn_blocking(move || resolve_target_device(requested.as_deref()))
        .await
        .unwrap_or(None);
    let Some(target) = target else {
        return Err((
            StatusCode::BAD_REQUEST,
            Json(SetupActionResult {
                ok: false,
                message: "TV is not paired yet.".into(),
                detail: None,
            }),
        ));
    };

    let device_for_close = target.clone();
    let result = tokio::task::spawn_blocking(move || {
        let mut close = ares_cmd("ares-launch")?;
        let (code, out) = run_capture(
            close
                .arg("--device")
                .arg(&device_for_close)
                .arg("--close")
                .arg(APP_ID),
        )?;
        if code != 0 {
            return Err(format!("Could not close OxideSolo on TV: {out}"));
        }
        Ok(out)
    })
    .await
    .map_err(|e| {
        (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(SetupActionResult {
                ok: false,
                message: format!("Stop-cast task failed: {e}"),
                detail: None,
            }),
        )
    })?;

    match result {
        Ok(detail) => Ok(Json(SetupActionResult {
            ok: true,
            message: format!("Stopped playback on {target}"),
            detail: Some(detail),
        })),
        Err(e) => Err((
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(SetupActionResult {
                ok: false,
                message: e,
                detail: None,
            }),
        )),
    }
}

#[derive(Serialize)]
pub struct TvReachabilityStatus {
    pub paired: bool,
    pub reachable: bool,
    pub ip: Option<String>,
    pub port: u16,
    pub message: String,
}

#[derive(Deserialize)]
pub struct ReachabilityQuery {
    pub device: Option<String>,
}

#[derive(Serialize)]
pub struct DevCredentialsStatus {
    pub ok: bool,
    pub device: String,
    pub ip: Option<String>,
    pub passphrase: Option<String>,
    pub message: String,
}

/// GET /api/tv-setup/dev-credentials — stored Dev Mode IP + passphrase for confirm UI.
pub async fn tv_setup_dev_credentials(
    axum::extract::Query(query): axum::extract::Query<ReachabilityQuery>,
) -> Json<DevCredentialsStatus> {
    let requested = query.device.clone();
    let resolved = tokio::task::spawn_blocking(move || {
        let device = resolve_target_device(requested.as_deref())
            .unwrap_or_else(|| DEVICE.to_string());
        let creds = novacom_credentials_for(&device);
        (device, creds)
    })
    .await
    .unwrap_or_else(|_| (DEVICE.to_string(), None));

    let (device, creds) = resolved;
    match creds {
        Some((ip, passphrase)) => Json(DevCredentialsStatus {
            ok: !passphrase.is_empty(),
            device,
            ip: if ip.is_empty() { None } else { Some(ip) },
            passphrase: if passphrase.is_empty() {
                None
            } else {
                Some(passphrase)
            },
            message: "Stored Developer Mode credentials from this computer.".into(),
        }),
        None => Json(DevCredentialsStatus {
            ok: false,
            device,
            ip: None,
            passphrase: None,
            message: "No stored Developer Mode passphrase on this computer. Reconnect the TV.".into(),
        }),
    }
}

/// GET /api/tv-setup/reachability — is the paired TV on / Dev Mode port open?
pub async fn tv_setup_reachability(
    axum::extract::Query(query): axum::extract::Query<ReachabilityQuery>,
) -> Json<TvReachabilityStatus> {
    let device = query.device.clone();
    let (paired, reachable, ip, message) =
        tokio::task::spawn_blocking(move || tv_reachability_sync_for(device.as_deref()))
            .await
            .unwrap_or((
                false,
                false,
                None,
                "Could not check whether the TV is on.".into(),
            ));
    Json(TvReachabilityStatus {
        paired,
        reachable,
        ip,
        port: DEV_PORT,
        message,
    })
}

/// Soft ping helper used by the UI (optional).
pub async fn tv_setup_ping(
    Json(body): Json<serde_json::Value>,
) -> Json<SetupActionResult> {
    let ip = body
        .get("ip")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim()
        .to_string();
    if ip.is_empty() {
        return Json(SetupActionResult {
            ok: false,
            message: "IP required".into(),
            detail: None,
        });
    }
    let addr = format!("{ip}:{DEV_PORT}");
    let ok = tokio::time::timeout(
        Duration::from_secs(2),
        tokio::net::TcpStream::connect(&addr),
    )
    .await
    .ok()
    .and_then(|r| r.ok())
    .is_some();
    Json(SetupActionResult {
        ok,
        message: if ok {
            format!("Port {DEV_PORT} is open on {ip}")
        } else {
            format!("Cannot reach {ip}:{DEV_PORT}. Check Dev Mode + Key Server + Wi-Fi.")
        },
        detail: None,
    })
}

//! Cloudflare WARP integration for privacy egress.
//!
//! WARP is a system VPN client — OxideSync cannot ship the binary inside the
//! app. We detect the installed client + `warp-cli`, then install via:
//! - macOS: Homebrew cask (`cloudflare-warp`) when brew is available
//! - Windows: winget (`Cloudflare.Warp`) when winget is available
//! - otherwise: open the Cloudflare download page as a last resort
//!
//! On macOS, Homebrew often needs the login password. The UI collects it and
//! we cache sudo via `sudo -S -v` + a short-lived SUDO_ASKPASS helper (never
//! logged). Windows installs rely on winget / UAC instead.

use std::io::Write;
use std::path::PathBuf;
use std::process::{Command, Stdio};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use axum::http::StatusCode;
use axum::Json;
use serde::{Deserialize, Serialize};

use crate::cli_env;

#[derive(Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
enum InstallPhase {
    Idle,
    Running,
    Success,
    Failed,
}

struct InstallJobState {
    phase: InstallPhase,
    message: String,
    detail: Option<String>,
    needs_password: bool,
    started_at: Option<Instant>,
}

impl Default for InstallJobState {
    fn default() -> Self {
        Self {
            phase: InstallPhase::Idle,
            message: String::new(),
            detail: None,
            needs_password: false,
            started_at: None,
        }
    }
}

static INSTALL_JOB: Mutex<InstallJobState> = Mutex::new(InstallJobState {
    phase: InstallPhase::Idle,
    message: String::new(),
    detail: None,
    needs_password: false,
    started_at: None,
});

#[derive(Serialize, Clone)]
pub struct WarpStatus {
    pub installed: bool,
    pub cli_found: bool,
    pub connected: bool,
    pub status_text: String,
    pub app_path: Option<String>,
    pub cli_path: Option<String>,
    pub brew_available: bool,
    pub hint: Option<String>,
    pub download_url: String,
    /// True when install needs the Mac login password in the app UI.
    pub needs_password: bool,
}

#[derive(Serialize)]
pub struct WarpActionResult {
    pub ok: bool,
    pub message: String,
    pub detail: Option<String>,
    pub status: WarpStatus,
    pub needs_password: bool,
}

#[derive(Deserialize, Default)]
pub struct InstallWarpRequest {
    /// Mac login password for Homebrew/sudo. Never stored.
    #[serde(default)]
    pub password: Option<String>,
}

#[derive(Serialize)]
pub struct WarpInstallJobStatus {
    pub phase: &'static str,
    pub running: bool,
    pub message: String,
    pub detail: Option<String>,
    pub needs_password: bool,
    /// Seconds since background install started (0 when idle).
    pub elapsed_sec: u64,
    /// Soft progress 0–100 while running (estimate).
    pub progress: u32,
    pub status: WarpStatus,
}

fn install_phase_str(phase: InstallPhase) -> &'static str {
    match phase {
        InstallPhase::Idle => "idle",
        InstallPhase::Running => "running",
        InstallPhase::Success => "success",
        InstallPhase::Failed => "failed",
    }
}

fn set_install_job(
    phase: InstallPhase,
    message: impl Into<String>,
    detail: Option<String>,
    needs_password: bool,
) {
    if let Ok(mut job) = INSTALL_JOB.lock() {
        job.phase = phase;
        job.message = message.into();
        job.detail = detail;
        job.needs_password = needs_password;
        if phase == InstallPhase::Running {
            job.started_at = Some(Instant::now());
        }
    }
}

fn estimate_install_progress(elapsed_sec: u64) -> u32 {
    let expected = 95.0_f64;
    let elapsed = elapsed_sec as f64;
    let cap = 92.0;
    let p = cap * (1.0 - (-elapsed / expected).exp());
    p.round().clamp(0.0, 100.0) as u32
}

const DOWNLOAD_URL: &str = "https://one.one.one.one/";
#[cfg(target_os = "macos")]
const WARP_APP: &str = "/Applications/Cloudflare WARP.app";
const WINGET_PACKAGE_ID: &str = "Cloudflare.Warp";

fn warp_cli_candidates() -> Vec<PathBuf> {
    #[cfg(target_os = "macos")]
    {
        vec![
            PathBuf::from("/opt/homebrew/bin/warp-cli"),
            PathBuf::from("/usr/local/bin/warp-cli"),
            PathBuf::from("/Applications/Cloudflare WARP.app/Contents/Resources/cli/warp-cli"),
            PathBuf::from("/Applications/Cloudflare WARP.app/Contents/Resources/warp-cli"),
            PathBuf::from(
                "/Applications/Cloudflare One Client.app/Contents/Resources/warp-cli",
            ),
        ]
    }
    #[cfg(target_os = "windows")]
    {
        let mut out = Vec::new();
        for key in ["ProgramFiles", "ProgramW6432", "ProgramFiles(x86)"] {
            if let Ok(pf) = std::env::var(key) {
                if pf.is_empty() {
                    continue;
                }
                let base = PathBuf::from(pf);
                out.push(base.join(r"Cloudflare\Cloudflare WARP\warp-cli.exe"));
                out.push(base.join(r"Cloudflare\Cloudflare One Client\warp-cli.exe"));
            }
        }
        out
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        vec![
            PathBuf::from("/usr/bin/warp-cli"),
            PathBuf::from("/bin/warp-cli"),
            PathBuf::from("/usr/local/bin/warp-cli"),
        ]
    }
}

fn warp_app_installed() -> bool {
    #[cfg(target_os = "macos")]
    {
        PathBuf::from(WARP_APP).is_dir()
    }
    #[cfg(target_os = "windows")]
    {
        for key in ["ProgramFiles", "ProgramW6432", "ProgramFiles(x86)"] {
            if let Ok(pf) = std::env::var(key) {
                if pf.is_empty() {
                    continue;
                }
                let base = PathBuf::from(pf);
                if base
                    .join(r"Cloudflare\Cloudflare WARP\Cloudflare WARP.exe")
                    .is_file()
                    || base
                        .join(r"Cloudflare\Cloudflare One Client\Cloudflare WARP.exe")
                        .is_file()
                {
                    return true;
                }
            }
        }
        false
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        find_warp_cli().is_some()
    }
}

fn warp_app_path() -> Option<String> {
    #[cfg(target_os = "macos")]
    {
        PathBuf::from(WARP_APP)
            .is_dir()
            .then(|| WARP_APP.to_string())
    }
    #[cfg(target_os = "windows")]
    {
        for key in ["ProgramFiles", "ProgramW6432", "ProgramFiles(x86)"] {
            if let Ok(pf) = std::env::var(key) {
                if pf.is_empty() {
                    continue;
                }
                let exe = PathBuf::from(pf).join(r"Cloudflare\Cloudflare WARP\Cloudflare WARP.exe");
                if exe.is_file() {
                    return Some(exe.display().to_string());
                }
            }
        }
        None
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        None
    }
}

fn find_warp_cli() -> Option<PathBuf> {
    for p in warp_cli_candidates() {
        if p.is_file() {
            return Some(p);
        }
    }
    // PATH lookup with GUI-safe env.
    #[cfg(windows)]
    let output = Command::new("where").arg("warp-cli.exe").output().ok()?;
    #[cfg(not(windows))]
    let output = cli_env::command("which").arg("warp-cli").output().ok()?;
    if !output.status.success() {
        return None;
    }
    let path = String::from_utf8_lossy(&output.stdout)
        .lines()
        .next()
        .unwrap_or("")
        .trim()
        .to_string();
    if path.is_empty() {
        return None;
    }
    let p = PathBuf::from(path);
    p.is_file().then_some(p)
}

fn brew_bin() -> Option<PathBuf> {
    #[cfg(target_os = "macos")]
    {
        for p in ["/opt/homebrew/bin/brew", "/usr/local/bin/brew"] {
            let path = PathBuf::from(p);
            if path.is_file() {
                return Some(path);
            }
        }
        None
    }
    #[cfg(not(target_os = "macos"))]
    {
        None
    }
}

fn winget_bin() -> Option<PathBuf> {
    #[cfg(target_os = "windows")]
    {
        if let Ok(output) = Command::new("where").arg("winget.exe").output() {
            if output.status.success() {
                let path = String::from_utf8_lossy(&output.stdout)
                    .lines()
                    .next()
                    .unwrap_or("")
                    .trim()
                    .to_string();
                if !path.is_empty() {
                    let p = PathBuf::from(&path);
                    if p.is_file() {
                        return Some(p);
                    }
                }
            }
        }
        let local = std::env::var_os("LOCALAPPDATA").map(PathBuf::from)?;
        let candidate = local
            .join(r"Microsoft\WindowsApps\winget.exe");
        candidate.is_file().then_some(candidate)
    }
    #[cfg(not(target_os = "windows"))]
    {
        None
    }
}

fn auto_install_available() -> bool {
    brew_bin().is_some() || winget_bin().is_some()
}

fn run_warp_cli(args: &[&str]) -> Result<(i32, String), String> {
    let cli = find_warp_cli().ok_or_else(|| "warp-cli not found".to_string())?;
    let mut cmd = cli_env::command(&cli);
    cmd.args(args);
    let output = cmd
        .output()
        .map_err(|e| format!("Failed to run warp-cli: {e}"))?;
    let stdout = String::from_utf8_lossy(&output.stdout);
    let stderr = String::from_utf8_lossy(&output.stderr);
    let text = format!("{stdout}{stderr}").trim().to_string();
    let code = output.status.code().unwrap_or(1);
    Ok((code, text))
}

fn parse_connected(status_text: &str) -> bool {
    let lower = status_text.to_lowercase();
    // Typical: "Status update: Connected" / "Status: Connected"
    if lower.contains("disconnected") || lower.contains("not connected") {
        return false;
    }
    lower.contains("status update: connected")
        || lower.contains("status: connected")
        || lower.lines().any(|l| {
            let t = l.trim().to_lowercase();
            t == "connected" || t.ends_with(": connected")
        })
}

pub fn current_warp_status() -> WarpStatus {
    let app_installed = warp_app_installed();
    let cli = find_warp_cli();
    let cli_found = cli.is_some();
    let brew_available = brew_bin().is_some();
    let can_auto_install = auto_install_available();

    let (connected, status_text, hint) = if let Some(_) = &cli {
        match run_warp_cli(&["status"]) {
            Ok((_code, text)) => {
                let connected = parse_connected(&text);
                let hint = if !connected && app_installed {
                    Some(
                        "WARP is installed but not connected. Click Connect WARP."
                            .into(),
                    )
                } else if connected {
                    None
                } else {
                    Some("Run Connect WARP, or open the Cloudflare WARP app once.".into())
                };
                (connected, text, hint)
            }
            Err(err) => (
                false,
                String::new(),
                Some(format!("Could not read WARP status: {err}")),
            ),
        }
    } else if app_installed {
        (
            false,
            String::new(),
            Some(
                "Cloudflare WARP is installed, but warp-cli is missing from PATH. Open the app once, then refresh."
                    .into(),
            ),
        )
    } else {
        (
            false,
            String::new(),
            Some(
                if brew_available {
                    "Cloudflare WARP is not installed. Click Install WARP (Homebrew)."
                } else if winget_bin().is_some() {
                    "Cloudflare WARP is not installed. Click Install WARP (winget)."
                } else {
                    "Cloudflare WARP is not installed. Install from one.one.one.one, then Connect."
                }
                .into(),
            ),
        )
    };

    let installed = app_installed || cli_found;
    WarpStatus {
        installed,
        cli_found,
        connected,
        status_text,
        app_path: warp_app_path(),
        cli_path: cli.map(|p| p.display().to_string()),
        // UI uses this as "auto-install tools ready" (brew on macOS, winget on Windows).
        brew_available: can_auto_install,
        hint,
        download_url: DOWNLOAD_URL.to_string(),
        // Only Homebrew on macOS needs an in-app login password.
        needs_password: brew_available && !installed,
    }
}

fn looks_like_sudo_password_error(text: &str) -> bool {
    let lower = text.to_lowercase();
    lower.contains("password")
        || lower.contains("a terminal is required")
        || lower.contains("sudo: a password is required")
        || lower.contains("operation not permitted")
        || lower.contains("need to be root")
        || lower.contains("superuser")
        || lower.contains("interactive authentication")
}

/// Cache sudo credentials from the Mac login password (stdin). Never log `password`.
fn cache_sudo_password(password: &str) -> Result<(), String> {
    let mut child = cli_env::command("sudo")
        .args(["-S", "-v"])
        .stdin(Stdio::piped())
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("Could not start sudo: {e}"))?;
    if let Some(mut stdin) = child.stdin.take() {
        // sudo -S reads the password then a newline.
        writeln!(stdin, "{password}").map_err(|e| format!("Could not send password: {e}"))?;
    }
    let output = child
        .wait_with_output()
        .map_err(|e| format!("sudo failed: {e}"))?;
    if !output.status.success() {
        return Err("Password was rejected. Try again.".into());
    }
    Ok(())
}

/// Short-lived askpass script so nested `sudo` from brew has no TTY prompt.
fn write_askpass_script(password: &str) -> Result<PathBuf, String> {
    let path = std::env::temp_dir().join(format!(
        "oxidesync-askpass-{}.sh",
        std::process::id()
    ));
    // Escape for single-quoted shell string.
    let escaped = password.replace('\'', "'\"'\"'");
    let script = format!("#!/bin/sh\nprintf '%s\\n' '{escaped}'\n");
    std::fs::write(&path, script).map_err(|e| format!("askpass write failed: {e}"))?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let mut perms = std::fs::metadata(&path)
            .map_err(|e| format!("askpass meta failed: {e}"))?
            .permissions();
        perms.set_mode(0o700);
        std::fs::set_permissions(&path, perms)
            .map_err(|e| format!("askpass chmod failed: {e}"))?;
    }
    Ok(path)
}

fn scrub_secret(text: &str, password: Option<&str>) -> String {
    let mut out = text.to_string();
    if let Some(p) = password {
        if !p.is_empty() {
            out = out.replace(p, "********");
        }
    }
    out
}

pub async fn warp_status() -> Json<WarpStatus> {
    // Ensure privacy defaults exist so Settings shows privacy on for new installs.
    let _ = crate::egress_config::ensure_privacy_defaults();
    Json(current_warp_status())
}

/// Start Cloudflare WARP install in the background (survives Settings close / tab change).
pub async fn warp_install(
    Json(body): Json<InstallWarpRequest>,
) -> Result<Json<WarpActionResult>, (StatusCode, Json<WarpActionResult>)> {
    let before = current_warp_status();
    if before.installed && before.cli_found {
        set_install_job(
            InstallPhase::Success,
            "Cloudflare WARP is already installed",
            before.cli_path.clone(),
            false,
        );
        return Ok(Json(WarpActionResult {
            ok: true,
            message: "Cloudflare WARP is already installed".into(),
            detail: before.cli_path.clone(),
            status: before,
            needs_password: false,
        }));
    }

    if let Ok(job) = INSTALL_JOB.lock() {
        if job.phase == InstallPhase::Running {
            return Ok(Json(WarpActionResult {
                ok: true,
                message: "WARP install already running in the background".into(),
                detail: Some(job.message.clone()),
                status: before,
                needs_password: false,
            }));
        }
    }

    let password = body
        .password
        .as_deref()
        .map(str::trim)
        .filter(|p| !p.is_empty())
        .map(|p| p.to_string());

    let brew = brew_bin();
    let winget = winget_bin();

    if brew.is_none() && winget.is_none() {
        let _ = open::that(DOWNLOAD_URL);
        let status = current_warp_status();
        set_install_job(
            InstallPhase::Failed,
            "No auto-installer found — opened Cloudflare WARP download page",
            Some(DOWNLOAD_URL.into()),
            false,
        );
        return Err((
            StatusCode::FAILED_DEPENDENCY,
            Json(WarpActionResult {
                ok: false,
                message: "No auto-installer found — opened Cloudflare WARP download page".into(),
                detail: Some(DOWNLOAD_URL.into()),
                status,
                needs_password: false,
            }),
        ));
    }

    // Homebrew on macOS needs an in-app password; winget uses Windows UAC instead.
    if brew.is_some() && password.is_none() {
        let status = current_warp_status();
        set_install_job(
            InstallPhase::Failed,
            "Enter your login password to install Cloudflare WARP",
            Some("Homebrew needs admin rights. The password stays in this request only.".into()),
            true,
        );
        return Err((
            StatusCode::UNAUTHORIZED,
            Json(WarpActionResult {
                ok: false,
                message: "Enter your login password to install Cloudflare WARP".into(),
                detail: Some(
                    "Homebrew needs admin rights. The password stays in this request only."
                        .into(),
                ),
                status,
                needs_password: true,
            }),
        ));
    }

    let via = if brew.is_some() { "Homebrew" } else { "winget" };
    set_install_job(
        InstallPhase::Running,
        format!("Installing Cloudflare WARP via {via} in the background…"),
        None,
        false,
    );

    let password_for_job = password.clone();
    tokio::task::spawn_blocking(move || {
        let finish = |phase: InstallPhase, message: String, detail: Option<String>, needs_pw: bool| {
            set_install_job(phase, message, detail, needs_pw);
        };

        if let Some(brew) = brew {
            let pw = password_for_job.as_deref().unwrap_or("");
            if let Err(e) = cache_sudo_password(pw) {
                finish(
                    InstallPhase::Failed,
                    scrub_secret(&e, Some(pw)),
                    None,
                    true,
                );
                return;
            }

            let askpass = match write_askpass_script(pw) {
                Ok(p) => p,
                Err(e) => {
                    finish(InstallPhase::Failed, e, None, false);
                    return;
                }
            };

            let output = {
                let mut cmd = cli_env::command(&brew);
                cmd.args(["install", "--cask", "cloudflare-warp"]);
                cmd.env("NONINTERACTIVE", "1");
                cmd.env("HOMEBREW_NO_AUTO_UPDATE", "1");
                cmd.env("SUDO_ASKPASS", &askpass);
                cmd.stdin(Stdio::null());
                cmd.output()
            };
            let _ = std::fs::remove_file(&askpass);

            match output {
                Ok(output) => {
                    let raw = format!(
                        "{}{}",
                        String::from_utf8_lossy(&output.stdout),
                        String::from_utf8_lossy(&output.stderr)
                    );
                    let text = scrub_secret(&raw, Some(pw));
                    std::thread::sleep(Duration::from_millis(800));
                    let status = current_warp_status();
                    if status.installed || status.cli_found || output.status.success() {
                        let _ = run_warp_cli(&["registration", "new"]);
                        finish(
                            InstallPhase::Success,
                            "Cloudflare WARP installed via Homebrew".into(),
                            Some(text.chars().take(800).collect()),
                            false,
                        );
                    } else {
                        let needs_pw = looks_like_sudo_password_error(&text);
                        finish(
                            InstallPhase::Failed,
                            if needs_pw {
                                "Password required or was rejected. Enter it above and try again."
                                    .into()
                            } else {
                                "Homebrew install did not finish cleanly".into()
                            },
                            Some(text.chars().take(1200).collect()),
                            true,
                        );
                    }
                }
                Err(e) => {
                    let msg = format!("Could not run brew: {e}");
                    let needs_pw = looks_like_sudo_password_error(&msg);
                    finish(
                        InstallPhase::Failed,
                        scrub_secret(&msg, Some(pw)),
                        None,
                        needs_pw,
                    );
                }
            }
            return;
        }

        let Some(winget) = winget else {
            finish(
                InstallPhase::Failed,
                "No auto-installer available".into(),
                None,
                false,
            );
            return;
        };

        let output = Command::new(&winget)
            .args([
                "install",
                "--id",
                WINGET_PACKAGE_ID,
                "-e",
                "--accept-package-agreements",
                "--accept-source-agreements",
                "--disable-interactivity",
            ])
            .stdin(Stdio::null())
            .output();

        match output {
            Ok(output) => {
                let text = format!(
                    "{}{}",
                    String::from_utf8_lossy(&output.stdout),
                    String::from_utf8_lossy(&output.stderr)
                );
                std::thread::sleep(Duration::from_millis(1200));
                let status = current_warp_status();
                if status.installed || status.cli_found || output.status.success() {
                    let _ = run_warp_cli(&["registration", "new"]);
                    finish(
                        InstallPhase::Success,
                        "Cloudflare WARP installed via winget".into(),
                        Some(text.chars().take(800).collect()),
                        false,
                    );
                } else {
                    finish(
                        InstallPhase::Failed,
                        "winget install did not finish cleanly — approve UAC if prompted, then retry"
                            .into(),
                        Some(text.chars().take(1200).collect()),
                        false,
                    );
                }
            }
            Err(e) => {
                finish(
                    InstallPhase::Failed,
                    format!("Could not run winget: {e}"),
                    None,
                    false,
                );
            }
        }
    });

    Ok(Json(WarpActionResult {
        ok: true,
        message: "WARP install started in the background — you can leave Settings".into(),
        detail: None,
        status: before,
        needs_password: false,
    }))
}

pub async fn warp_install_status() -> Json<WarpInstallJobStatus> {
    let status = current_warp_status();
    let job = INSTALL_JOB.lock().ok();
    let (phase, message, detail, needs_password, elapsed_sec, running) = if let Some(job) = job {
        let elapsed = job
            .started_at
            .map(|t| t.elapsed().as_secs())
            .unwrap_or(0);
        (
            job.phase,
            job.message.clone(),
            job.detail.clone(),
            job.needs_password,
            elapsed,
            job.phase == InstallPhase::Running,
        )
    } else {
        (InstallPhase::Idle, String::new(), None, false, 0, false)
    };

    let progress = if phase == InstallPhase::Success {
        100
    } else if phase == InstallPhase::Running {
        estimate_install_progress(elapsed_sec)
    } else if phase == InstallPhase::Failed {
        estimate_install_progress(elapsed_sec).min(95)
    } else {
        0
    };

    Json(WarpInstallJobStatus {
        phase: install_phase_str(phase),
        running,
        message,
        detail,
        needs_password,
        elapsed_sec,
        progress,
        status,
    })
}

pub async fn warp_connect() -> Result<Json<WarpActionResult>, (StatusCode, Json<WarpActionResult>)> {
    let status = current_warp_status();
    if !status.cli_found {
        return Err((
            StatusCode::BAD_REQUEST,
            Json(WarpActionResult {
                ok: false,
                message: "Install Cloudflare WARP first".into(),
                detail: status.hint.clone(),
                status,
                needs_password: false,
            }),
        ));
    }

    // Registration may already exist; ignore failure.
    let _ = run_warp_cli(&["registration", "new"]);
    match run_warp_cli(&["connect"]) {
        Ok((code, text)) => {
            tokio::time::sleep(Duration::from_millis(600)).await;
            let status = current_warp_status();
            if status.connected || code == 0 {
                // Turn privacy mode on when user connects WARP.
                let _ = crate::egress_config::set_privacy_egress(true);
                let status = current_warp_status();
                Ok(Json(WarpActionResult {
                    ok: true,
                    message: "Cloudflare WARP connected · privacy mode on".into(),
                    detail: Some(text.chars().take(400).collect()),
                    status,
                    needs_password: false,
                }))
            } else {
                // Open the app so the user can approve the VPN permission sheet.
                let _ = Command::new("open").arg("-a").arg("Cloudflare WARP").status();
                Err((
                    StatusCode::BAD_GATEWAY,
                    Json(WarpActionResult {
                        ok: false,
                        message: "Could not connect — open Cloudflare WARP and allow the VPN, then try again".into(),
                        detail: Some(text.chars().take(600).collect()),
                        status,
                        needs_password: false,
                    }),
                ))
            }
        }
        Err(err) => {
            let status = current_warp_status();
            Err((
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(WarpActionResult {
                    ok: false,
                    message: err,
                    detail: None,
                    status,
                    needs_password: false,
                }),
            ))
        }
    }
}

pub async fn warp_disconnect() -> Result<Json<WarpActionResult>, (StatusCode, Json<WarpActionResult>)>
{
    if find_warp_cli().is_none() {
        let status = current_warp_status();
        return Err((
            StatusCode::BAD_REQUEST,
            Json(WarpActionResult {
                ok: false,
                message: "warp-cli not found".into(),
                detail: None,
                status,
                needs_password: false,
            }),
        ));
    }
    match run_warp_cli(&["disconnect"]) {
        Ok((_code, text)) => {
            tokio::time::sleep(Duration::from_millis(400)).await;
            let status = current_warp_status();
            Ok(Json(WarpActionResult {
                ok: true,
                message: "Cloudflare WARP disconnected".into(),
                detail: Some(text.chars().take(400).collect()),
                status,
                needs_password: false,
            }))
        }
        Err(err) => {
            let status = current_warp_status();
            Err((
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(WarpActionResult {
                    ok: false,
                    message: err,
                    detail: None,
                    status,
                    needs_password: false,
                }),
            ))
        }
    }
}

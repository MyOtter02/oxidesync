//! Install Homebrew + Node on macOS (GUI apps with empty PATH).

use axum::{http::StatusCode, Json};
use serde::{Deserialize, Serialize};
use std::io::Write;
use std::path::PathBuf;
use std::process::{Command, Stdio};
use std::sync::Mutex;

use crate::cli_env;

#[derive(Serialize, Clone)]
pub struct BrewSetupStatus {
    pub brew_available: bool,
    pub brew_path: Option<String>,
    pub node_available: bool,
    pub node_path: Option<String>,
    pub npm_available: bool,
    pub hint: Option<String>,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "snake_case")]
pub enum BrewInstallPhase {
    Idle,
    Running,
    Success,
    Failed,
}

#[derive(Serialize, Clone)]
pub struct BrewInstallJobStatus {
    pub phase: BrewInstallPhase,
    pub message: String,
    pub detail: Option<String>,
    pub needs_password: bool,
    pub status: BrewSetupStatus,
}

#[derive(Deserialize)]
pub struct BrewInstallRequest {
    pub password: Option<String>,
    /// When true, also `brew install node` after Homebrew is ready.
    #[serde(default = "default_true")]
    pub install_node: bool,
}

fn default_true() -> bool {
    true
}

#[derive(Serialize)]
pub struct BrewActionResult {
    pub ok: bool,
    pub message: String,
    pub detail: Option<String>,
    pub status: BrewSetupStatus,
    pub needs_password: bool,
}

struct InstallJob {
    phase: BrewInstallPhase,
    message: String,
    detail: Option<String>,
    needs_password: bool,
}

static INSTALL_JOB: Mutex<InstallJob> = Mutex::new(InstallJob {
    phase: BrewInstallPhase::Idle,
    message: String::new(),
    detail: None,
    needs_password: false,
});

fn brew_bin() -> Option<PathBuf> {
    for p in ["/opt/homebrew/bin/brew", "/usr/local/bin/brew"] {
        let path = PathBuf::from(p);
        if path.is_file() {
            return Some(path);
        }
    }
    None
}

fn looks_like_sudo_password_error(text: &str) -> bool {
    let lower = text.to_lowercase();
    lower.contains("password")
        && (lower.contains("incorrect")
            || lower.contains("sorry")
            || lower.contains("denied")
            || lower.contains("required")
            || lower.contains("askpass"))
}

fn scrub_secret(text: &str, password: Option<&str>) -> String {
    let mut out = text.to_string();
    if let Some(pw) = password {
        if !pw.is_empty() {
            out = out.replace(pw, "••••");
        }
    }
    out
}

fn write_askpass_script(password: &str) -> Result<PathBuf, String> {
    let dir = std::env::temp_dir();
    let path = dir.join(format!(
        "oxidesync-askpass-{}.sh",
        std::process::id()
    ));
    let mut file = std::fs::File::create(&path).map_err(|e| format!("askpass: {e}"))?;
    writeln!(file, "#!/bin/sh").map_err(|e| e.to_string())?;
    writeln!(file, "echo {}", shell_escape(password)).map_err(|e| e.to_string())?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o700));
    }
    Ok(path)
}

fn shell_escape(s: &str) -> String {
    format!("'{}'", s.replace('\'', "'\\''"))
}

fn cache_sudo_password(password: &str) -> Result<(), String> {
    if password.is_empty() {
        return Err("Login password is required to install Homebrew / Node.".into());
    }
    let mut child = Command::new("sudo")
        .args(["-S", "-v"])
        .stdin(Stdio::piped())
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("sudo: {e}"))?;
    if let Some(mut stdin) = child.stdin.take() {
        let _ = writeln!(stdin, "{password}");
    }
    let output = child
        .wait_with_output()
        .map_err(|e| format!("sudo wait: {e}"))?;
    if !output.status.success() {
        let err = String::from_utf8_lossy(&output.stderr);
        return Err(if looks_like_sudo_password_error(&err) {
            "Password was rejected. Try again.".into()
        } else {
            format!("sudo failed: {err}")
        });
    }
    Ok(())
}

fn set_job(
    phase: BrewInstallPhase,
    message: impl Into<String>,
    detail: Option<String>,
    needs_password: bool,
) {
    if let Ok(mut job) = INSTALL_JOB.lock() {
        job.phase = phase;
        job.message = message.into();
        job.detail = detail;
        job.needs_password = needs_password;
    }
}

pub fn current_brew_status() -> BrewSetupStatus {
    let brew = brew_bin();
    let node = cli_env::find_node();
    let npm = {
        let mut ok = false;
        if let Some(n) = &node {
            if let Some(dir) = n.parent() {
                ok = dir.join("npm").is_file();
            }
        }
        ok
    };
    let hint = if cfg!(target_os = "macos") {
        if brew.is_none() {
            Some(
                "Homebrew is missing. Install it to get Node, Playwright, and WARP in one place."
                    .into(),
            )
        } else if node.is_none() {
            Some(
                "Node.js is missing. Use Install Homebrew + Node to run `brew install node`."
                    .into(),
            )
        } else {
            None
        }
    } else if node.is_none() {
        Some(
            "Node.js is missing. Install Node.js 22+ (winget, apt, or nodejs.org), then restart Oxidesync."
                .into(),
        )
    } else {
        None
    };
    BrewSetupStatus {
        brew_available: brew.is_some(),
        brew_path: brew.map(|p| p.display().to_string()),
        node_available: node.is_some(),
        node_path: node.map(|p| p.display().to_string()),
        npm_available: npm,
        hint,
    }
}

pub async fn brew_setup_status() -> Json<BrewSetupStatus> {
    Json(current_brew_status())
}

pub async fn brew_setup_install_status() -> Json<BrewInstallJobStatus> {
    let job = INSTALL_JOB.lock().ok();
    let (phase, message, detail, needs_password) = match job.as_ref() {
        Some(j) => (
            j.phase.clone(),
            j.message.clone(),
            j.detail.clone(),
            j.needs_password,
        ),
        None => (BrewInstallPhase::Idle, String::new(), None, false),
    };
    Json(BrewInstallJobStatus {
        phase,
        message,
        detail,
        needs_password,
        status: current_brew_status(),
    })
}

pub async fn brew_setup_install(
    Json(body): Json<BrewInstallRequest>,
) -> Result<Json<BrewActionResult>, (StatusCode, Json<BrewActionResult>)> {
    let before = current_brew_status();
    let password = body.password.clone().unwrap_or_default();
    let install_node = body.install_node;

    if before.brew_available && before.node_available && install_node {
        return Ok(Json(BrewActionResult {
            ok: true,
            message: "Homebrew and Node are already installed".into(),
            detail: None,
            status: before,
            needs_password: false,
        }));
    }

    if password.trim().is_empty() && !before.brew_available {
        return Err((
            StatusCode::BAD_REQUEST,
            Json(BrewActionResult {
                ok: false,
                message: "Login password required to install Homebrew".into(),
                detail: None,
                status: before,
                needs_password: true,
            }),
        ));
    }

    set_job(
        BrewInstallPhase::Running,
        "Installing Homebrew tools in the background…",
        None,
        false,
    );

    let pw = password.clone();
    tokio::task::spawn_blocking(move || {
        let finish =
            |phase: BrewInstallPhase, message: String, detail: Option<String>, needs_pw: bool| {
                set_job(phase, message, detail, needs_pw);
            };

        if !current_brew_status().brew_available {
            if let Err(e) = cache_sudo_password(&pw) {
                finish(
                    BrewInstallPhase::Failed,
                    scrub_secret(&e, Some(&pw)),
                    None,
                    true,
                );
                return;
            }
            let askpass = match write_askpass_script(&pw) {
                Ok(p) => p,
                Err(e) => {
                    finish(BrewInstallPhase::Failed, e, None, false);
                    return;
                }
            };

            // Official non-interactive Homebrew install.
            let script = r#"NONINTERACTIVE=1 /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)""#;
            let output = {
                let mut cmd = Command::new("/bin/bash");
                cmd.args(["-lc", script]);
                cmd.env("NONINTERACTIVE", "1");
                cmd.env("SUDO_ASKPASS", &askpass);
                cmd.env("PATH", cli_env::enriched_path());
                cmd.stdin(Stdio::null());
                cmd.output()
            };
            let _ = std::fs::remove_file(&askpass);
            match output {
                Ok(out) => {
                    let raw = format!(
                        "{}{}",
                        String::from_utf8_lossy(&out.stdout),
                        String::from_utf8_lossy(&out.stderr)
                    );
                    let text = scrub_secret(&raw, Some(&pw));
                    if !current_brew_status().brew_available && !out.status.success() {
                        let needs_pw = looks_like_sudo_password_error(&text);
                        finish(
                            BrewInstallPhase::Failed,
                            if needs_pw {
                                "Password required or was rejected.".into()
                            } else {
                                "Homebrew install did not finish cleanly".into()
                            },
                            Some(text.chars().take(1200).collect()),
                            needs_pw,
                        );
                        return;
                    }
                }
                Err(e) => {
                    finish(
                        BrewInstallPhase::Failed,
                        format!("Could not run Homebrew installer: {e}"),
                        None,
                        false,
                    );
                    return;
                }
            }
        }

        if install_node && !current_brew_status().node_available {
            let brew = match brew_bin() {
                Some(b) => b,
                None => {
                    finish(
                        BrewInstallPhase::Failed,
                        "Homebrew still missing after install".into(),
                        None,
                        false,
                    );
                    return;
                }
            };
            let output = {
                let mut cmd = cli_env::command(&brew);
                cmd.args(["install", "node"]);
                cmd.env("NONINTERACTIVE", "1");
                cmd.env("HOMEBREW_NO_AUTO_UPDATE", "1");
                cmd.stdin(Stdio::null());
                cmd.output()
            };
            match output {
                Ok(out) => {
                    let raw = format!(
                        "{}{}",
                        String::from_utf8_lossy(&out.stdout),
                        String::from_utf8_lossy(&out.stderr)
                    );
                    if !current_brew_status().node_available && !out.status.success() {
                        finish(
                            BrewInstallPhase::Failed,
                            "Could not install Node via Homebrew".into(),
                            Some(raw.chars().take(1200).collect()),
                            false,
                        );
                        return;
                    }
                }
                Err(e) => {
                    finish(
                        BrewInstallPhase::Failed,
                        format!("brew install node failed: {e}"),
                        None,
                        false,
                    );
                    return;
                }
            }
        }

        let status = current_brew_status();
        finish(
            BrewInstallPhase::Success,
            if status.node_available {
                "Homebrew + Node ready — you can install Playwright / WARP next".into()
            } else {
                "Homebrew ready".into()
            },
            None,
            false,
        );
    });

    Ok(Json(BrewActionResult {
        ok: true,
        message: "Homebrew install started in the background".into(),
        detail: None,
        status: before,
        needs_password: false,
    }))
}

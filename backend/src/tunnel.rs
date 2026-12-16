use std::path::Path;
use std::process::Stdio;
use std::time::Duration;

use regex::Regex;
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::{Child, Command};
use tokio::sync::oneshot;
use tokio::task::JoinHandle;

use crate::frontend_proxy;
use crate::state::AppState;

pub(crate) struct ActiveTunnel {
    pub public_url: String,
    child: Child,
    _log_drain: JoinHandle<()>,
}

fn tunnel_addr() -> String {
    std::env::var("TUNNEL_TARGET").unwrap_or_else(|_| "127.0.0.1:8080".to_string())
}

fn tunnel_is_alive(child: &mut Child) -> bool {
    matches!(child.try_wait(), Ok(None))
}

fn store_authtoken(state: &AppState, token: Option<String>) {
    if let Some(t) = token.map(|s| s.trim().to_string()).filter(|s| !s.is_empty()) {
        if let Ok(mut guard) = state.ngrok_authtoken.lock() {
            *guard = Some(t);
        }
    }
}

fn saved_authtoken(state: &AppState) -> Option<String> {
    state.ngrok_authtoken.lock().ok().and_then(|g| g.clone())
}

fn sync_public_urls(state: &AppState, url: &str) {
    for mut room in state.rooms.iter_mut() {
        room.public_url = Some(url.to_string());
    }
}

/// Ensure the shared ngrok tunnel is running.
pub async fn ensure_shared(state: &AppState) -> Option<String> {
    if std::env::var("TUNNEL_DISABLE").is_ok() {
        return None;
    }

    let mut guard = state.shared_tunnel.lock().await;

    if let Some(tunnel) = guard.as_mut() {
        if tunnel_is_alive(&mut tunnel.child) {
            return Some(tunnel.public_url.clone());
        }
        tracing::warn!("Shared ngrok tunnel died, restarting");
        let _ = tunnel.child.kill().await;
        *guard = None;
    }

    drop(guard);
    match start_shared(state, None).await {
        Ok(url) => Some(url),
        Err(e) => {
            tracing::warn!("Shared tunnel restart failed: {e}");
            None
        }
    }
}

/// Start (or reuse) one shared ngrok tunnel for all rooms.
pub async fn start_shared(
    state: &AppState,
    authtoken: Option<String>,
) -> Result<String, String> {
    if std::env::var("TUNNEL_DISABLE").is_ok() {
        return Err("Tunnel disabled".into());
    }

    store_authtoken(state, authtoken);

    let _start_guard = state.tunnel_start_lock.lock().await;

    {
        let mut guard = state.shared_tunnel.lock().await;
        if let Some(tunnel) = guard.as_mut() {
            if tunnel_is_alive(&mut tunnel.child) {
                return Ok(tunnel.public_url.clone());
            }
            let _ = tunnel.child.kill().await;
            *guard = None;
        }
    }

    let authtoken = saved_authtoken(state)
        .or_else(|| std::env::var("NGROK_AUTHTOKEN").ok())
        .ok_or_else(|| {
            "ngrok authtoken missing — enter your key in the app or set NGROK_AUTHTOKEN"
                .to_string()
        })?;

    frontend_proxy::wait_for_frontend().await?;

    let addr = tunnel_addr();
    let ngrok_bin = crate::ngrok_bin::resolve_ngrok_bin()?;

    kill_stale_ngrok_agents(&ngrok_bin).await;

    let (public_url, child, log_drain) = match spawn_ngrok_tunnel(&ngrok_bin, &authtoken, &addr).await
    {
        Ok(result) => result,
        Err(first_err) => {
            tracing::warn!("Ngrok start failed, retrying after cleanup: {first_err}");
            kill_stale_ngrok_agents(&ngrok_bin).await;
            spawn_ngrok_tunnel(&ngrok_bin, &authtoken, &addr).await?
        }
    };

    let mut guard = state.shared_tunnel.lock().await;
    *guard = Some(ActiveTunnel {
        public_url: public_url.clone(),
        child,
        _log_drain: log_drain,
    });

    sync_public_urls(state, &public_url);
    tracing::info!("Shared ngrok tunnel online: {public_url}");
    Ok(public_url)
}

async fn spawn_ngrok_tunnel(
    ngrok_bin: &Path,
    authtoken: &str,
    addr: &str,
) -> Result<(String, Child, JoinHandle<()>), String> {
    let mut child = Command::new(ngrok_bin)
        .args([
            "http",
            addr,
            &format!("--authtoken={authtoken}"),
            "--log=stderr",
            "--log-format=logfmt",
            "--inspect=false",
        ])
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .kill_on_drop(true)
        .spawn()
        .map_err(|e| {
            format!(
                "Could not start ngrok ({}) — {}",
                ngrok_bin.display(),
                e
            )
        })?;

    let stderr = child
        .stderr
        .take()
        .ok_or_else(|| "ngrok stderr unavailable".to_string())?;

    match read_tunnel_url(stderr, &mut child).await {
        Ok((url, log_drain)) => Ok((url, child, log_drain)),
        Err(e) => {
            let _ = child.kill().await;
            Err(e)
        }
    }
}

async fn kill_stale_ngrok_agents(ngrok_bin: &Path) {
    let name = ngrok_bin
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_else(|| "ngrok".into());

    #[cfg(unix)]
    {
        let _ = Command::new("pkill")
            .args(["-f", &format!("{name} http")])
            .status()
            .await;
        tokio::time::sleep(Duration::from_millis(400)).await;
    }

    #[cfg(windows)]
    {
        let _ = Command::new("taskkill")
            .args(["/F", "/IM", &name])
            .status()
            .await;
        tokio::time::sleep(Duration::from_millis(400)).await;
    }
}

fn extract_logfmt_value(line: &str, key: &str) -> Option<String> {
    let quoted = format!(r#"{key}=""#);
    if let Some(start) = line.find(&quoted) {
        let rest = &line[start + quoted.len()..];
        let end = rest.find('"')?;
        return Some(rest[..end].replace("\\n", "\n").replace("\\r", ""));
    }

    let bare = format!("{key}=");
    if let Some(start) = line.find(&bare) {
        let rest = &line[start + bare.len()..];
        let end = rest.find(' ').unwrap_or(rest.len());
        return Some(rest[..end].to_string());
    }

    None
}

fn collect_ngrok_error(line: &str, errors: &mut Vec<String>) {
    if line.starts_with("ERROR:") {
        let msg = line.trim_start_matches("ERROR:").trim();
        if !msg.is_empty() {
            errors.push(msg.to_string());
        }
        return;
    }

    if line.contains("lvl=eror") || line.contains("lvl=crit") {
        if let Some(err) = extract_logfmt_value(line, "err") {
            if !err.is_empty() {
                errors.push(err);
                return;
            }
        }
        if let Some(msg) = extract_logfmt_value(line, "msg") {
            if !msg.is_empty() && msg != "no more state changes" {
                errors.push(msg);
            }
        }
    }
}

fn summarize_ngrok_errors(errors: &[String]) -> String {
    if errors.is_empty() {
        return "Tunnel URL not found — check ngrok authtoken and that no other ngrok session is running"
            .to_string();
    }

    let mut unique = Vec::new();
    for err in errors {
        let trimmed = err.trim();
        if trimmed.is_empty() {
            continue;
        }
        if unique.iter().any(|existing: &String| existing.contains(trimmed) || trimmed.contains(existing)) {
            continue;
        }
        unique.push(trimmed.to_string());
    }

    unique.join(" — ")
}

async fn read_tunnel_url(
    stderr: impl tokio::io::AsyncRead + Unpin + Send + 'static,
    _child: &mut Child,
) -> Result<(String, JoinHandle<()>), String> {
    let url_re = Regex::new(r"url=(https://[^\s]+)").map_err(|e| e.to_string())?;
    let host_re = Regex::new(
        r"https://[a-zA-Z0-9][a-zA-Z0-9-]*\.(ngrok-free\.app|ngrok-free\.dev|ngrok\.io|ngrok\.app|ngrok\.dev)",
    )
    .map_err(|e| e.to_string())?;

    let (tx, rx) = oneshot::channel::<Result<String, String>>();

    let log_drain = tokio::spawn(async move {
        let mut lines = BufReader::new(stderr).lines();
        let mut errors = Vec::new();
        let mut tx = Some(tx);

        while let Ok(Some(line)) = lines.next_line().await {
            collect_ngrok_error(&line, &mut errors);

            let url = url_re
                .captures(&line)
                .and_then(|c| c.get(1))
                .map(|m| m.as_str().to_string())
                .or_else(|| host_re.find(&line).map(|m| m.as_str().to_string()));

            if let Some(url) = url {
                if let Some(sender) = tx.take() {
                    let _ = sender.send(Ok(url));
                }
            }
        }

        if let Some(sender) = tx.take() {
            let _ = sender.send(Err(summarize_ngrok_errors(&errors)));
        }
    });

    let url = tokio::time::timeout(Duration::from_secs(45), rx)
        .await
        .map_err(|_| "Timeout waiting for ngrok URL — is the backend running?".to_string())?
        .map_err(|_| "ngrok log stream closed unexpectedly".to_string())??;

    Ok((url, log_drain))
}

fn has_authtoken(state: &AppState) -> bool {
    saved_authtoken(state).is_some() || std::env::var("NGROK_AUTHTOKEN").is_ok()
}

/// Stop the shared ngrok tunnel (e.g. when the last room is closed).
pub async fn stop_shared(state: &AppState) {
    let _start_guard = state.tunnel_start_lock.lock().await;
    let mut guard = state.shared_tunnel.lock().await;
    if let Some(mut tunnel) = guard.take() {
        let _ = tunnel.child.kill().await;
        tracing::info!("Shared ngrok tunnel stopped");
    }
}

fn has_active_rooms(state: &AppState) -> bool {
    !state.rooms.is_empty()
}

/// Keep ngrok alive while at least one room exists.
pub fn spawn_watchdog(state: AppState) {
    tokio::spawn(async move {
        if std::env::var("TUNNEL_DISABLE").is_ok() {
            return;
        }

        let mut ticker = tokio::time::interval(Duration::from_secs(30));
        loop {
            ticker.tick().await;
            if !has_authtoken(&state) || !has_active_rooms(&state) {
                continue;
            }
            let _ = ensure_shared(&state).await;
        }
    });
}

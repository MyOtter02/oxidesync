//! Shared privacy egress settings (SOCKS/HTTP proxy + privacy flag).
//! Used by TV Chromium resolve and desktop `/upstream-json`.

use std::path::{Path, PathBuf};

fn repo_root() -> Option<PathBuf> {
    if let Ok(root) = std::env::var("OXIDESYNC_ROOT") {
        let p = PathBuf::from(root);
        if p.is_dir() {
            return Some(p);
        }
    }
    let backend = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    backend.parent().map(|p| p.to_path_buf())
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

/// `(egress_proxy, privacy_egress)` from env + config.local.json.
pub fn read_egress_settings() -> (Option<String>, bool) {
    let root = repo_root().unwrap_or_else(|| PathBuf::from("."));
    if let Ok(env_proxy) = std::env::var("OXIDESYNC_EGRESS_PROXY") {
        let trimmed = env_proxy.trim().to_string();
        if !trimmed.is_empty() {
            let privacy = read_config_json(&root)
                .get("privacyEgress")
                .and_then(|v| v.as_bool())
                .unwrap_or(true)
                || matches!(
                    std::env::var("OXIDESYNC_PRIVACY_EGRESS")
                        .ok()
                        .as_deref()
                        .map(str::trim),
                    Some("1") | Some("true") | Some("TRUE")
                );
            return (Some(trimmed), privacy);
        }
    }
    let json = read_config_json(&root);
    let proxy = json
        .get("egressProxy")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|s| s.to_string());
    // Default ON for new installs (Cloudflare WARP / privacy path).
    let mut privacy = json
        .get("privacyEgress")
        .and_then(|v| v.as_bool())
        .unwrap_or(true);
    if let Ok(env_privacy) = std::env::var("OXIDESYNC_PRIVACY_EGRESS") {
        match env_privacy.trim() {
            "1" | "true" | "TRUE" => privacy = true,
            "0" | "false" | "FALSE" => privacy = false,
            _ => {}
        }
    }
    (proxy, privacy)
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

/// Ensure `privacyEgress` exists (default true) for new configs.
pub fn ensure_privacy_defaults() -> bool {
    let root = repo_root().unwrap_or_else(|| PathBuf::from("."));
    let mut json = read_config_json(&root);
    let Some(obj) = json.as_object_mut() else {
        return true;
    };
    if obj.get("privacyEgress").and_then(|v| v.as_bool()).is_some() {
        return obj
            .get("privacyEgress")
            .and_then(|v| v.as_bool())
            .unwrap_or(true);
    }
    obj.insert("privacyEgress".into(), serde_json::Value::Bool(true));
    write_config_json(&root, &json);
    true
}

pub fn set_privacy_egress(enabled: bool) -> Result<(), String> {
    let root = repo_root().ok_or_else(|| "oxidesync root not found".to_string())?;
    let mut json = read_config_json(&root);
    let obj = json
        .as_object_mut()
        .ok_or_else(|| "config.local.json is not an object".to_string())?;
    obj.insert("privacyEgress".into(), serde_json::Value::Bool(enabled));
    write_config_json(&root, &json);
    Ok(())
}

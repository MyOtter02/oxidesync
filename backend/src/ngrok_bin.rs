use std::path::{Path, PathBuf};

/// Resolve the ngrok executable: NGROK_BIN env → bundled assets → PATH.
pub fn resolve_ngrok_bin() -> Result<PathBuf, String> {
    if let Ok(path) = std::env::var("NGROK_BIN") {
        let p = PathBuf::from(path.trim());
        if p.is_file() {
            return Ok(p);
        }
        return Err(format!("NGROK_BIN points to missing file: {}", p.display()));
    }

    if let Some(path) = bundled_asset_path() {
        return Ok(path);
    }

    if let Some(path) = find_on_path() {
        return Ok(path);
    }

    Err(
        "ngrok not found — bundled binary missing. Set NGROK_BIN or place files in backend/assets/"
            .into(),
    )
}

fn bundled_asset_path() -> Option<PathBuf> {
    // Compile-time path — kun gyldig ved dev/kørsel fra source (ikke i pakket .app).
    let assets = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("assets");

    for name in candidate_names() {
        let path = assets.join(name);
        if path.is_file() {
            ensure_executable(&path).ok()?;
            return Some(path);
        }
    }

    None
}

fn candidate_names() -> &'static [&'static str] {
    #[cfg(all(target_os = "macos", target_arch = "aarch64"))]
    {
        &["ngrok-darwin-arm64", "ngrok"]
    }
    #[cfg(all(target_os = "macos", target_arch = "x86_64"))]
    {
        &["ngrok-darwin-amd64", "ngrok"]
    }
    #[cfg(target_os = "windows")]
    {
        &["ngrok.exe"]
    }
    #[cfg(all(not(target_os = "macos"), not(target_os = "windows")))]
    {
        &["ngrok"]
    }
}

fn find_on_path() -> Option<PathBuf> {
    let path_var = std::env::var_os("PATH")?;
    let name = if cfg!(windows) { "ngrok.exe" } else { "ngrok" };

    for dir in std::env::split_paths(&path_var) {
        let candidate = dir.join(name);
        if candidate.is_file() {
            return Some(candidate);
        }
    }

    None
}

#[cfg(unix)]
fn ensure_executable(path: &Path) -> Result<(), String> {
    use std::os::unix::fs::PermissionsExt;

    let meta = std::fs::metadata(path).map_err(|e| e.to_string())?;
    let mut perms = meta.permissions();
    if perms.mode() & 0o111 == 0 {
        perms.set_mode(perms.mode() | 0o755);
        std::fs::set_permissions(path, perms).map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[cfg(windows)]
fn ensure_executable(_path: &Path) -> Result<(), String> {
    Ok(())
}

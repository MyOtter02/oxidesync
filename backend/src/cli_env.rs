//! Resolve Node/npm for GUI apps (Tauri) that inherit a minimal PATH.

use std::env;
use std::ffi::OsString;
use std::path::{Path, PathBuf};
use std::process::Command;

fn which(name: &str) -> Option<PathBuf> {
    let path = env::var_os("PATH")?;
    for dir in env::split_paths(&path) {
        let candidate = dir.join(name);
        if candidate.is_file() {
            return Some(candidate);
        }
    }
    None
}

fn nvm_node() -> Option<PathBuf> {
    let home = env::var_os("HOME")?;
    let versions = PathBuf::from(home).join(".nvm/versions/node");
    let entries = std::fs::read_dir(versions).ok()?;
    let mut best: Option<PathBuf> = None;
    for entry in entries.flatten() {
        let node = entry.path().join("bin/node");
        if node.is_file() {
            best = Some(node);
        }
    }
    best
}

/// Absolute path to a usable `node` binary (public for setup / status).
pub fn find_node() -> Option<PathBuf> {
    if let Ok(p) = env::var("NODE_BIN") {
        let path = PathBuf::from(p);
        if path.is_file() {
            return Some(path);
        }
    }
    if let Some(p) = which("node") {
        return Some(p);
    }
    for candidate in [
        "/opt/homebrew/bin/node",
        "/usr/local/bin/node",
        "/usr/bin/node",
    ] {
        let path = PathBuf::from(candidate);
        if path.is_file() {
            return Some(path);
        }
    }
    nvm_node()
}

fn find_npm() -> Option<PathBuf> {
    if let Ok(p) = env::var("NPM_BIN") {
        let path = PathBuf::from(p);
        if path.is_file() {
            return Some(path);
        }
    }
    if let Some(p) = which("npm") {
        return Some(p);
    }
    if let Some(node) = find_node() {
        if let Some(dir) = node.parent() {
            let npm = dir.join("npm");
            if npm.is_file() {
                return Some(npm);
            }
        }
    }
    for candidate in ["/opt/homebrew/bin/npm", "/usr/local/bin/npm"] {
        let path = PathBuf::from(candidate);
        if path.is_file() {
            return Some(path);
        }
    }
    None
}

/// PATH with Homebrew / Node dirs first — required for `#!/usr/bin/env node` scripts.
pub fn enriched_path() -> OsString {
    let mut dirs: Vec<PathBuf> = Vec::new();

    if let Some(node) = find_node() {
        if let Some(parent) = node.parent() {
            dirs.push(parent.to_path_buf());
        }
    }
    for extra in [
        "/opt/homebrew/bin",
        "/opt/homebrew/sbin",
        "/usr/local/bin",
        "/usr/bin",
        "/bin",
        "/usr/sbin",
        "/sbin",
    ] {
        dirs.push(PathBuf::from(extra));
    }
    if let Some(path) = env::var_os("PATH") {
        for dir in env::split_paths(&path) {
            if !dirs.iter().any(|d| d == &dir) {
                dirs.push(dir);
            }
        }
    }

    env::join_paths(&dirs).unwrap_or_else(|_| OsString::from("/usr/bin:/bin"))
}

fn apply_env(cmd: &mut Command) {
    cmd.env("PATH", enriched_path());
    if let Some(node) = find_node() {
        cmd.env("NODE_BIN", &node);
    }
}

/// `Command` with a GUI-safe PATH.
pub fn command(program: impl AsRef<std::ffi::OsStr>) -> Command {
    let mut cmd = Command::new(program);
    apply_env(&mut cmd);
    cmd
}

/// Run an npm CLI with resolved binary + PATH.
pub fn npm_command() -> Result<Command, String> {
    let npm = find_npm().ok_or_else(|| {
        "npm not found. Install Node.js from https://nodejs.org or set NPM_BIN.".to_string()
    })?;
    Ok(command(npm))
}

fn find_npx() -> Option<PathBuf> {
    if let Ok(p) = env::var("NPX_BIN") {
        let path = PathBuf::from(p);
        if path.is_file() {
            return Some(path);
        }
    }
    if let Some(p) = which("npx") {
        return Some(p);
    }
    if let Some(node) = find_node() {
        if let Some(dir) = node.parent() {
            let npx = dir.join("npx");
            if npx.is_file() {
                return Some(npx);
            }
        }
    }
    for candidate in ["/opt/homebrew/bin/npx", "/usr/local/bin/npx"] {
        let path = PathBuf::from(candidate);
        if path.is_file() {
            return Some(path);
        }
    }
    None
}

/// Run npx with a GUI-safe PATH (used for Playwright Chromium install).
pub fn npx_command() -> Result<Command, String> {
    let npx = find_npx().ok_or_else(|| {
        "npx not found. Install Node.js from https://nodejs.org or set NPX_BIN.".to_string()
    })?;
    Ok(command(npx))
}

/// Run a Node shebang script via absolute `node` (avoids `env: node: No such file`).
pub fn node_script(script: &Path) -> Result<Command, String> {
    let node = find_node().ok_or_else(|| {
        "Node.js not found. Install from https://nodejs.org (or Homebrew), or set NODE_BIN."
            .to_string()
    })?;
    // Prefer the path as given when it already points at a real package file.
    // Canonicalize can be useful for symlinks, but never rewrite a good
    // `@webos-tools/cli/bin/*.js` path into a flattened `.bin` copy.
    let resolved = if script.exists() {
        script.to_path_buf()
    } else {
        std::fs::canonicalize(script).unwrap_or_else(|_| script.to_path_buf())
    };
    let mut cmd = Command::new(node);
    cmd.arg(&resolved);
    // Help nested CLI deps resolve if npm layout is incomplete after packaging.
    if let Some(cli_nm) = resolved
        .parent()
        .and_then(|bin| bin.parent())
        .map(|pkg| pkg.join("node_modules"))
    {
        if cli_nm.is_dir() {
            let extra = cli_nm.display().to_string();
            let path = match std::env::var_os("NODE_PATH") {
                Some(existing) => {
                    let mut joined = OsString::from(extra);
                    joined.push(":");
                    joined.push(existing);
                    joined
                }
                None => OsString::from(extra),
            };
            cmd.env("NODE_PATH", path);
        }
    }
    apply_env(&mut cmd);
    Ok(cmd)
}

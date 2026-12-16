use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::process::{Output, Stdio};

use regex::Regex;
use reqwest::Client;
use serde::Deserialize;
use tokio::process::Command;
use url::Url;

use crate::models::VideoQualityOption;

#[derive(Debug, Clone)]
pub struct ResolvedVideo {
    pub url: String,
    pub title: String,
    pub is_hls: bool,
    pub is_embed: bool,
    pub source: String,
    pub qualities: Vec<VideoQualityOption>,
}

#[derive(Debug, Clone)]
struct MediaCandidate {
    url: String,
    source: &'static str,
    score: i32,
}

#[derive(Debug, Deserialize)]
struct YtDlpFormat {
    format_id: Option<String>,
    url: Option<String>,
    height: Option<u32>,
    vcodec: Option<String>,
    acodec: Option<String>,
}

#[derive(Debug, Deserialize)]
struct YtDlpJson {
    url: Option<String>,
    title: Option<String>,
    ext: Option<String>,
    protocol: Option<String>,
    formats: Option<Vec<YtDlpFormat>>,
}

const FORMAT: &str =
    "best[height<=1080]/best[height<=720]/best[ext=mp4][protocol=https]/best";

const TIKTOK_FORMAT: &str =
    "best[ext=mp4][vcodec!=none][acodec!=none]/best[height<=1080]/best";

const KNOWN_VIDEO_HOSTS: &[&str] = &[
    "youtube.com",
    "youtu.be",
    "vimeo.com",
    "dailymotion.com",
    "twitch.tv",
    "tiktok.com",
    "facebook.com",
    "twitter.com",
    "x.com",
    "streamable.com",
    "rumble.com",
    "bitchute.com",
    "odysee.com",
    "archive.org",
];

fn is_known_video_host(url: &str) -> bool {
    let lower = url.to_lowercase();
    KNOWN_VIDEO_HOSTS.iter().any(|host| lower.contains(host))
}

fn is_direct_media_url(url: &str) -> bool {
    let lower = url.to_lowercase();
    [".m3u8", ".mp4", ".webm", ".mkv", ".mov", ".ogv"]
        .iter()
        .any(|ext| lower.contains(ext))
}

fn yt_dlp_binary() -> Result<PathBuf, String> {
    if let Ok(path) = std::env::var("YT_DLP_PATH") {
        let p = PathBuf::from(&path);
        if p.is_file() {
            return Ok(p);
        }
    }

    let mut candidates: Vec<PathBuf> = Vec::new();

    for rel in ["bin/yt-dlp", "../bin/yt-dlp", "../../bin/yt-dlp"] {
        candidates.push(PathBuf::from(rel));
    }

    if let Ok(cwd) = std::env::current_dir() {
        if let Some(parent) = cwd.parent() {
            candidates.push(parent.join("bin").join("yt-dlp"));
        }
    }

    if let Ok(exe) = std::env::current_exe() {
        for ancestor in exe.ancestors().take(5) {
            candidates.push(ancestor.join("bin").join("yt-dlp"));
        }
    }

    candidates.extend([
        PathBuf::from("/opt/homebrew/bin/yt-dlp"),
        PathBuf::from("/usr/local/bin/yt-dlp"),
        PathBuf::from("yt-dlp"),
    ]);

    for candidate in candidates {
        if candidate.is_file() {
            return Ok(candidate);
        }
    }

    Err(
        "yt-dlp not found — run WatchParty.command (downloads standalone) or: brew install yt-dlp"
            .into(),
    )
}

fn needs_impersonation_retry(stderr: &str) -> bool {
    let lower = stderr.to_lowercase();
    lower.contains("cloudflare")
        || lower.contains("anti-bot")
        || lower.contains("impersonat")
        || lower.contains("403")
}

fn format_yt_dlp_error(stderr: &str) -> String {
    let msg = stderr.trim();
    if msg.is_empty() {
        return "Could not find video on this page".into();
    }

    if needs_impersonation_retry(msg) && msg.contains("unavailable") {
        return "Cloudflare-blocked site — restart via WatchParty.command to download standalone yt-dlp"
            .into();
    }

    msg.lines().last().unwrap_or(msg).to_string()
}

fn resolve_relative(base: &str, href: &str) -> Option<String> {
    let href = href.trim();
    if href.is_empty() || href.starts_with('#') || href.starts_with("javascript:") {
        return None;
    }

    if href.starts_with("http://") || href.starts_with("https://") {
        return Some(href.to_string());
    }

    Url::parse(base)
        .ok()
        .and_then(|u| u.join(href).ok())
        .map(|u| u.to_string())
}

/// Generic catalog-style stream embeds: `…/embed/movie/{id}` or `…/embed/tv/{id}`.
fn is_stream_embed(url: &str) -> bool {
    let lower = url.to_lowercase();
    if !(lower.starts_with("https://") || lower.starts_with("http://")) {
        return false;
    }
    lower.contains("/embed/movie/") || lower.contains("/embed/tv/")
}

fn stream_embed_title(url: &str) -> String {
    let movie_re =
        Regex::new(r"(?i)/embed/movie/(\d+)").expect("stream movie regex");
    let tv_re = Regex::new(r"(?i)/embed/tv/(\d+)").expect("stream tv regex");

    if let Some(caps) = movie_re.captures(url) {
        return format!("Movie {}", caps.get(1).unwrap().as_str());
    }

    if let Some(caps) = tv_re.captures(url) {
        let id = caps.get(1).unwrap().as_str();
        let season = Regex::new(r"(?i)[?&](?:s|season)=(\d+)")
            .ok()
            .and_then(|re| re.captures(url))
            .and_then(|c| c.get(1))
            .map(|m| m.as_str())
            .unwrap_or("1");
        let episode = Regex::new(r"(?i)[?&](?:e|episode)=(\d+)")
            .ok()
            .and_then(|re| re.captures(url))
            .and_then(|c| c.get(1))
            .map(|m| m.as_str())
            .unwrap_or("1");
        return format!("Series {id} S{season}E{episode}");
    }

    "Stream video".into()
}

fn resolve_stream_embed(url: &str) -> Option<ResolvedVideo> {
    if !is_stream_embed(url) {
        return None;
    }

    let host = url::Url::parse(url)
        .ok()
        .and_then(|u| u.host_str().map(|h| h.to_string()))
        .unwrap_or_else(|| "stream".into());

    Some(ResolvedVideo {
        url: url.to_string(),
        title: stream_embed_title(url),
        is_hls: false,
        is_embed: true,
        source: host,
        qualities: Vec::new(),
    })
}

fn extract_url_from_input(input: &str) -> String {
    let trimmed = input.trim();
    if let Ok(re) = Regex::new(r#"(?i)src=["']([^"']+)["']"#) {
        if let Some(caps) = re.captures(trimmed) {
            if let Some(m) = caps.get(1) {
                return m.as_str().to_string();
            }
        }
    }
    if let Ok(re) = Regex::new(r#"https?://[^\s"'<>]+"#) {
        if let Some(m) = re.find(trimmed) {
            return m.as_str().to_string();
        }
    }
    trimmed.to_string()
}

/// Accept already-resolved stream embed URLs.
/// TMDB → embed conversion belongs to the active frontend stream plugin.
fn parse_stream_embed_from_input(input: &str) -> Option<ResolvedVideo> {
    let trimmed = input.trim();
    if trimmed.is_empty() {
        return None;
    }
    let url = extract_url_from_input(trimmed);
    resolve_stream_embed(&url)
}

fn extract_youtube_video_id(url: &str) -> Option<String> {
    static ID_RE: std::sync::OnceLock<Regex> = std::sync::OnceLock::new();
    let id_re = ID_RE.get_or_init(|| Regex::new(r"^[a-zA-Z0-9_-]{11}$").expect("youtube id regex"));

    let patterns = [
        r"(?i)youtu\.be/([a-zA-Z0-9_-]{11})",
        r"(?i)[?&]v=([a-zA-Z0-9_-]{11})",
        r"(?i)/embed/([a-zA-Z0-9_-]{11})",
        r"(?i)/shorts/([a-zA-Z0-9_-]{11})",
        r"(?i)/live/([a-zA-Z0-9_-]{11})",
    ];

    for pattern in patterns {
        let re = Regex::new(pattern).ok()?;
        if let Some(caps) = re.captures(url) {
            let id = caps.get(1)?.as_str();
            if id_re.is_match(id) {
                return Some(id.to_string());
            }
        }
    }

    None
}

fn resolve_youtube_embed(url: &str) -> Option<ResolvedVideo> {
    let id = extract_youtube_video_id(url)?;
    Some(ResolvedVideo {
        url: format!("https://www.youtube.com/watch?v={id}"),
        title: format!("YouTube {id}"),
        is_hls: false,
        is_embed: true,
        source: "youtube".to_string(),
        qualities: Vec::new(),
    })
}

fn extract_tiktok_video_id(url: &str) -> Option<String> {
    let patterns = [
        r"(?i)/embed/v\d+/(\d{10,25})",
        r"(?i)/player/v\d+/(\d{10,25})",
        r"(?i)/video/(\d{10,25})",
    ];

    for pattern in patterns {
        let re = Regex::new(pattern).ok()?;
        if let Some(caps) = re.captures(url) {
            return Some(caps[1].to_string());
        }
    }

    None
}

fn is_tiktok_url(url: &str) -> bool {
    url.to_lowercase().contains("tiktok.com")
}

fn resolve_tiktok_embed(url: &str) -> Option<ResolvedVideo> {
    let id = extract_tiktok_video_id(url)?;
    Some(ResolvedVideo {
        url: format!("https://www.tiktok.com/embed/v2/{id}"),
        title: format!("TikTok {id}"),
        is_hls: false,
        is_embed: true,
        source: "tiktok".to_string(),
        qualities: Vec::new(),
    })
}

fn formats_are_tiktok(formats: &[YtDlpFormat]) -> bool {
    formats.iter().any(|f| {
        f.url
            .as_deref()
            .map(|url| url.to_lowercase().contains("tiktok"))
            .unwrap_or(false)
    })
}

fn extract_progressive_qualities(formats: &[YtDlpFormat]) -> Vec<VideoQualityOption> {
    let mut seen_heights = HashSet::new();
    let mut progressive: Vec<&YtDlpFormat> = formats
        .iter()
        .filter(|f| {
            let url = f.url.as_deref().unwrap_or("");
            url.starts_with("http")
                && !is_hls_stream_url(url)
                && f.vcodec.as_deref().unwrap_or("none") != "none"
                && f.acodec.as_deref().unwrap_or("none") != "none"
                && f.height.unwrap_or(0) > 0
        })
        .collect();
    progressive.sort_by_key(|f| std::cmp::Reverse(f.height.unwrap_or(0)));

    let mut qualities = Vec::new();
    for format in progressive {
        let height = format.height.unwrap();
        if seen_heights.insert(height) {
            qualities.push(VideoQualityOption {
                id: format
                    .format_id
                    .clone()
                    .unwrap_or_else(|| height.to_string()),
                label: format!("{height}p"),
                url: format.url.clone().unwrap(),
                is_hls: false,
            });
        }
    }
    qualities
}

fn video_url_score(url: &str) -> i32 {
    let lower = url.to_lowercase();
    let mut score = 0;

    if is_stream_embed(url) {
        score += 200;
    }

    if lower.contains("/embed/") || lower.contains("/player/") || lower.contains("iframe") {
        score += 40;
    }

    for host in [
        "youtube.com",
        "youtu.be",
        "vimeo.com",
        "dailymotion.com",
        "twitch.tv",
        "streamable.com",
        "facebook.com",
        "twitter.com",
        "x.com",
        "tiktok.com",
        "rumble.com",
        "bitchute.com",
        "odysee.com",
        "archive.org",
    ] {
        if lower.contains(host) {
            score += 50;
            break;
        }
    }

    for ext in [".mp4", ".webm", ".m3u8", ".mkv", ".mov", ".ogv"] {
        if lower.contains(ext) {
            score += 30;
            break;
        }
    }

    if lower.contains("video") || lower.contains("stream") || lower.contains("watch") {
        score += 10;
    }

    score
}

fn extract_attr_values(html: &str, pattern: &Regex) -> Vec<String> {
    pattern
        .captures_iter(html)
        .filter_map(|cap| cap.get(1).map(|m| m.as_str().to_string()))
        .collect()
}

/// Scan page HTML for iframe/video/source embeds and meta video URLs.
fn scan_page_for_media(page_url: &str, html: &str) -> Vec<MediaCandidate> {
    let iframe_src = Regex::new(
        r#"(?i)<iframe[^>]+(?:src|data-src)=["']([^"']+)["']"#,
    )
    .expect("iframe regex");
    let video_src =
        Regex::new(r#"(?i)<video[^>]+src=["']([^"']+)["']"#).expect("video regex");
    let source_src =
        Regex::new(r#"(?i)<source[^>]+src=["']([^"']+)["']"#).expect("source regex");
    let og_video = Regex::new(
        r#"(?i)<meta[^>]+(?:property|name)=["'](?:og:video(?::url)?|twitter:player:stream)["'][^>]+content=["']([^"']+)["']"#,
    )
    .expect("og video regex");
    let og_video_rev = Regex::new(
        r#"(?i)<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["'](?:og:video(?::url)?|twitter:player:stream)["']"#,
    )
    .expect("og video rev regex");
    let video_link = Regex::new(
        r#"(?i)<link[^>]+(?:type=["']video/[^"']+["'])[^>]+href=["']([^"']+)["']"#,
    )
    .expect("video link regex");

    let mut seen = HashSet::new();
    let mut candidates = Vec::new();

    let mut push = |raw: String, source: &'static str, base_score: i32| {
        let Some(url) = resolve_relative(page_url, &raw) else {
            return;
        };
        if !url.starts_with("http://") && !url.starts_with("https://") {
            return;
        }
        if seen.contains(&url) {
            return;
        }
        seen.insert(url.clone());
        candidates.push(MediaCandidate {
            score: base_score + video_url_score(&url),
            url,
            source,
        });
    };

    for src in extract_attr_values(html, &iframe_src) {
        push(src, "iframe", 100);
    }
    for src in extract_attr_values(html, &video_src) {
        push(src, "video_tag", 80);
    }
    for src in extract_attr_values(html, &source_src) {
        push(src, "source_tag", 70);
    }
    for src in extract_attr_values(html, &og_video) {
        push(src, "meta", 60);
    }
    for src in extract_attr_values(html, &og_video_rev) {
        push(src, "meta", 60);
    }
    for href in extract_attr_values(html, &video_link) {
        push(href, "link", 50);
    }

    candidates.sort_by(|a, b| b.score.cmp(&a.score));
    candidates
}

async fn fetch_page_html(page_url: &str) -> Result<String, String> {
    let client = Client::builder()
        .redirect(reqwest::redirect::Policy::limited(5))
        .build()
        .map_err(|e| e.to_string())?;

    let resp = client
        .get(page_url)
        .header(
            reqwest::header::USER_AGENT,
            "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Safari/537.36",
        )
        .header(reqwest::header::ACCEPT, "text/html,application/xhtml+xml")
        .send()
        .await
        .map_err(|e| format!("Could not fetch page: {e}"))?;

    if !resp.status().is_success() {
        return Err(format!("The page responded with HTTP {}", resp.status()));
    }

    resp.text()
        .await
        .map_err(|e| format!("Could not read page: {e}"))
}

fn is_hls_stream_url(url: &str) -> bool {
    url.contains("hls_playlist") || url.contains(".m3u8")
}

fn extract_qualities(formats: &[YtDlpFormat]) -> Vec<VideoQualityOption> {
    if formats_are_tiktok(formats) {
        let progressive = extract_progressive_qualities(formats);
        if !progressive.is_empty() {
            return progressive;
        }
    }

    let mut seen_heights = HashSet::new();
    let mut qualities = Vec::new();

    let mut hls_formats: Vec<&YtDlpFormat> = formats
        .iter()
        .filter(|f| {
            f.url
                .as_ref()
                .map(|url| is_hls_stream_url(url))
                .unwrap_or(false)
                && f.height.unwrap_or(0) > 0
        })
        .collect();
    hls_formats.sort_by_key(|f| std::cmp::Reverse(f.height.unwrap_or(0)));

    for format in hls_formats {
        let height = format.height.unwrap();
        if seen_heights.insert(height) {
            qualities.push(VideoQualityOption {
                id: format
                    .format_id
                    .clone()
                    .unwrap_or_else(|| height.to_string()),
                label: format!("{height}p"),
                url: format.url.clone().unwrap(),
                is_hls: true,
            });
        }
    }

    if qualities.is_empty() {
        let mut progressive: Vec<&YtDlpFormat> = formats
            .iter()
            .filter(|f| {
                let url = f.url.as_deref().unwrap_or("");
                url.starts_with("http")
                    && !is_hls_stream_url(url)
                    && f.vcodec.as_deref().unwrap_or("none") != "none"
                    && f.acodec.as_deref().unwrap_or("none") != "none"
                    && f.height.unwrap_or(0) > 0
            })
            .collect();
        progressive.sort_by_key(|f| std::cmp::Reverse(f.height.unwrap_or(0)));

        for format in progressive {
            let height = format.height.unwrap();
            if seen_heights.insert(height) {
                qualities.push(VideoQualityOption {
                    id: format
                        .format_id
                        .clone()
                        .unwrap_or_else(|| height.to_string()),
                    label: format!("{height}p"),
                    url: format.url.clone().unwrap(),
                    is_hls: false,
                });
            }
        }
    }

    qualities
}

fn build_resolved_from_json(json: &YtDlpJson, source: &str) -> Option<ResolvedVideo> {
    let title = json.title.clone().unwrap_or_else(|| "Video".into());
    let qualities = json
        .formats
        .as_ref()
        .map(|formats| extract_qualities(formats))
        .unwrap_or_default();

    if let Some(best) = qualities.first() {
        return Some(ResolvedVideo {
            url: best.url.clone(),
            title,
            is_hls: best.is_hls,
            is_embed: false,
            source: source.to_string(),
            qualities,
        });
    }

    let url = json.url.as_ref()?;
    if !url.starts_with("http://") && !url.starts_with("https://") {
        return None;
    }

    let is_hls = is_hls_stream_url(url)
        || json.ext.as_deref() == Some("m3u8")
        || json
            .protocol
            .as_deref()
            .map(|p| p.contains("m3u8"))
            .unwrap_or(false);

    Some(ResolvedVideo {
        url: url.clone(),
        title,
        is_hls,
        is_embed: false,
        source: source.to_string(),
        qualities: Vec::new(),
    })
}

async fn run_yt_dlp_json(yt_dlp: &Path, target_url: &str, impersonate: bool) -> Result<Output, String> {
    let mut cmd = Command::new(yt_dlp);
    cmd.args([
        "-J",
        "--no-playlist",
        "--no-warnings",
        "--no-check-certificates",
        "--socket-timeout",
        "15",
        "--retries",
        "2",
    ]);

    if impersonate {
        cmd.args([
            "--impersonate",
            "chrome",
            "--extractor-args",
            "generic:impersonate=chrome",
        ]);
    }

    cmd.arg(target_url)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());

    cmd.output()
        .await
        .map_err(|e| format!("Could not run yt-dlp ({}): {e}", yt_dlp.display()))
}

async fn run_yt_dlp(yt_dlp: &Path, target_url: &str, impersonate: bool) -> Result<Output, String> {
    let format = if is_tiktok_url(target_url) {
        TIKTOK_FORMAT
    } else {
        FORMAT
    };

    let mut cmd = Command::new(yt_dlp);
    cmd.args([
        "-j",
        "--no-playlist",
        "--no-warnings",
        "--no-check-certificates",
        "--socket-timeout",
        "15",
        "--retries",
        "2",
        "-f",
        format,
    ]);

    if impersonate {
        cmd.args([
            "--impersonate",
            "chrome",
            "--extractor-args",
            "generic:impersonate=chrome",
        ]);
    }

    cmd.arg(target_url)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());

    cmd.output()
        .await
        .map_err(|e| format!("Could not run yt-dlp ({}): {e}", yt_dlp.display()))
}

fn parse_yt_dlp_output(stdout: &[u8], source: &str) -> Result<ResolvedVideo, String> {
    let json: YtDlpJson =
        serde_json::from_slice(stdout).map_err(|_| "Unexpected response from yt-dlp".to_string())?;

    build_resolved_from_json(&json, source)
        .ok_or_else(|| "No direct video URL found".to_string())
}

async fn try_yt_dlp(yt_dlp: &Path, target_url: &str, source: &str) -> Result<ResolvedVideo, String> {
    let use_impersonate = is_tiktok_url(target_url);
    let plain_json = run_yt_dlp_json(yt_dlp, target_url, use_impersonate).await?;
    if plain_json.status.success() {
        if let Ok(json) = serde_json::from_slice::<YtDlpJson>(&plain_json.stdout) {
            if let Some(resolved) = build_resolved_from_json(&json, source) {
                return Ok(resolved);
            }
        }
    }

    let plain_err = String::from_utf8_lossy(&plain_json.stderr);
    let needs_retry = needs_impersonation_retry(&plain_err);

    if !needs_retry {
        let plain = run_yt_dlp(yt_dlp, target_url, false).await?;
        if plain.status.success() {
            return parse_yt_dlp_output(&plain.stdout, source);
        }
        let fallback_err = String::from_utf8_lossy(&plain.stderr);
        return Err(format_yt_dlp_error(if fallback_err.trim().is_empty() {
            &plain_err
        } else {
            &fallback_err
        }));
    }

    let json_impersonate = run_yt_dlp_json(yt_dlp, target_url, true).await?;
    if json_impersonate.status.success() {
        if let Ok(json) = serde_json::from_slice::<YtDlpJson>(&json_impersonate.stdout) {
            if let Some(resolved) = build_resolved_from_json(&json, source) {
                return Ok(resolved);
            }
        }
    }

    let with_impersonate = run_yt_dlp(yt_dlp, target_url, true).await?;
    if with_impersonate.status.success() {
        return parse_yt_dlp_output(&with_impersonate.stdout, source);
    }

    let stderr = String::from_utf8_lossy(&with_impersonate.stderr);
    Err(format_yt_dlp_error(if stderr.trim().is_empty() {
        &plain_err
    } else {
        &stderr
    }))
}

/// Extract a playable video URL from a webpage using HTML scan + yt-dlp.
pub async fn resolve_page_url(page_url: &str) -> Result<ResolvedVideo, String> {
    let page_url = page_url.trim();
    if !page_url.starts_with("http://") && !page_url.starts_with("https://") {
        return Err("Link must start with http:// or https://".into());
    }

    if let Some(resolved) = parse_stream_embed_from_input(page_url) {
        return Ok(resolved);
    }

    if let Some(resolved) = resolve_stream_embed(page_url) {
        return Ok(resolved);
    }

    if let Some(resolved) = resolve_youtube_embed(page_url) {
        tracing::info!("Fast resolve via YouTube embed: {page_url}");
        return Ok(resolved);
    }

    if is_tiktok_url(page_url) {
        let yt_dlp = yt_dlp_binary()?;
        tracing::info!("Fast resolve via yt-dlp (TikTok): {page_url}");
        match try_yt_dlp(&yt_dlp, page_url, "tiktok").await {
            Ok(resolved) => return Ok(resolved),
            Err(e) => {
                tracing::debug!("TikTok yt-dlp failed for {page_url}: {e}");
                if let Some(resolved) = resolve_tiktok_embed(page_url) {
                    tracing::info!("Fallback TikTok embed for {page_url}");
                    return Ok(resolved);
                }
                return Err(e);
            }
        }
    }

    let yt_dlp = yt_dlp_binary()?;
    let mut errors: Vec<String> = Vec::new();

    // Fast path: skip HTML fetch for known video hosts and direct media URLs.
    if is_known_video_host(page_url) || is_direct_media_url(page_url) {
        tracing::info!("Fast resolve via yt-dlp: {page_url}");
        match try_yt_dlp(&yt_dlp, page_url, "page").await {
            Ok(resolved) => return Ok(resolved),
            Err(e) => {
                tracing::debug!("Fast yt-dlp failed for {page_url}: {e}");
                errors.push(e);
            }
        }
    }

    // 1. Scan page HTML for iframe/video embeds.
    match fetch_page_html(page_url).await {
        Ok(html) => {
            let candidates = scan_page_for_media(page_url, &html);
            tracing::info!(
                "Scanned {page_url}: found {} embed(s)",
                candidates.len()
            );

            for candidate in candidates {
                if let Some(resolved) = resolve_stream_embed(&candidate.url) {
                    tracing::info!("Resolved stream embed from {}", candidate.url);
                    return Ok(resolved);
                }

                if let Some(resolved) = resolve_tiktok_embed(&candidate.url) {
                    tracing::info!("Resolved TikTok embed from {}", candidate.url);
                    return Ok(resolved);
                }

                match try_yt_dlp(&yt_dlp, &candidate.url, candidate.source).await {
                    Ok(resolved) => {
                        tracing::info!(
                            "Resolved via {} from {}",
                            candidate.source,
                            candidate.url
                        );
                        return Ok(resolved);
                    }
                    Err(e) => {
                        tracing::debug!(
                            "yt-dlp failed for {} ({}): {e}",
                            candidate.source,
                            candidate.url
                        );
                        errors.push(format!("{}: {e}", candidate.url));
                    }
                }
            }
        }
        Err(e) => {
            tracing::debug!("Page fetch failed, trying yt-dlp directly: {e}");
            errors.push(e);
        }
    }

    // 2. Fallback: resolve the original page URL directly.
    match try_yt_dlp(&yt_dlp, page_url, "page").await {
        Ok(resolved) => Ok(resolved),
        Err(e) => {
            errors.push(e);
            Err(if errors.is_empty() {
                "Could not find video on this page".into()
            } else {
                errors.last().cloned().unwrap_or_else(|| {
                    "Could not find video — no iframe or video tag found".into()
                })
            })
        }
    }
}

//! Read-only Letterboxd sync helpers.
//! Proxies public diary RSS + watched films pages. Never posts or updates Letterboxd.

use axum::{
    extract::Query,
    http::StatusCode,
    response::IntoResponse,
    Json,
};
use regex::Regex;
use serde::Deserialize;
use serde_json::{json, Value};
use std::sync::OnceLock;
use std::time::Duration;

#[derive(Debug, Deserialize)]
pub struct LetterboxdUserQuery {
    /// Letterboxd username (public profile).
    pub u: String,
    /// Optional films page (1-based). Omit to fetch all pages (up to a cap).
    pub page: Option<u32>,
}

fn sanitize_username(raw: &str) -> Option<String> {
    let u = raw.trim().trim_start_matches('@').to_lowercase();
    if u.is_empty() || u.len() > 40 {
        return None;
    }
    if !u
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
    {
        return None;
    }
    Some(u)
}

fn http_client() -> reqwest::Client {
    reqwest::Client::builder()
        .timeout(Duration::from_secs(25))
        .redirect(reqwest::redirect::Policy::limited(5))
        .user_agent(
            "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 \
             (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
        )
        .build()
        .unwrap_or_else(|_| reqwest::Client::new())
}

async fn fetch_letterboxd_text(
    client: &reqwest::Client,
    url: &str,
    accept: &str,
) -> Result<(u16, String), (StatusCode, Json<Value>)> {
    let res = client
        .get(url)
        .header("Accept", accept)
        .header("Accept-Language", "en-US,en;q=0.9")
        .send()
        .await
        .map_err(|e| {
            (
                StatusCode::BAD_GATEWAY,
                Json(json!({ "error": format!("Could not reach Letterboxd: {e}") })),
            )
        })?;

    let status = res.status().as_u16();
    let body = res.text().await.unwrap_or_default();
    Ok((status, body))
}

/// GET /api/letterboxd/rss?u=username — proxies public diary RSS as XML text.
pub async fn letterboxd_rss(
    Query(q): Query<LetterboxdUserQuery>,
) -> Result<impl IntoResponse, (StatusCode, Json<Value>)> {
    let username = sanitize_username(&q.u).ok_or_else(|| {
        (
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": "Invalid Letterboxd username" })),
        )
    })?;

    let url = format!("https://letterboxd.com/{username}/rss/");
    let client = http_client();
    let (status, body) =
        fetch_letterboxd_text(&client, &url, "application/rss+xml, application/xml, text/xml, */*")
            .await?;

    if status == 404 || body.to_lowercase().contains("page not found") {
        return Err((
            StatusCode::NOT_FOUND,
            Json(json!({ "error": format!("Letterboxd user “{username}” not found") })),
        ));
    }

    if status != 200 {
        return Err((
            StatusCode::BAD_GATEWAY,
            Json(json!({
                "error": format!("Letterboxd returned {status}"),
                "detail": body.chars().take(180).collect::<String>(),
            })),
        ));
    }

    if !body.contains("<rss") && !body.contains("<RSS") {
        return Err((
            StatusCode::BAD_GATEWAY,
            Json(json!({
                "error": "Letterboxd did not return an RSS feed. Check the username."
            })),
        ));
    }

    Ok(Json(json!({
        "username": username,
        "xml": body,
    })))
}

fn decode_entities(s: &str) -> String {
    s.replace("&amp;", "&")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&nbsp;", " ")
}

fn item_name_re() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        Regex::new(r#"data-item-name="([^"]+)""#).expect("item-name regex")
    })
}

fn item_slug_re() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        Regex::new(r#"data-item-slug="([^"]+)""#).expect("item-slug regex")
    })
}

fn item_link_re() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        Regex::new(r#"data-target-link="([^"]+)""#).expect("item-link regex")
    })
}

fn page_link_re(username: &str, section: &str) -> Regex {
    Regex::new(&format!(
        r#"href="/{}/{}/page/(\d+)/""#,
        regex::escape(username),
        regex::escape(section)
    ))
    .expect("page-link regex")
}

fn rated_re() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| Regex::new(r#"\brated-(\d{1,2})\b"#).expect("rated regex"))
}

fn title_year_re() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| Regex::new(r#"^(.*)\s+\((\d{4})\)\s*$"#).expect("title-year regex"))
}

#[derive(Clone)]
struct ParsedFilm {
    title: String,
    year: Option<i32>,
    slug: String,
    link: String,
    /// Letterboxd stars 0.5–5 when present (from rated-N class).
    rating: Option<f64>,
}

fn parse_title_year(raw_name: &str) -> (String, Option<i32>) {
    match title_year_re().captures(raw_name) {
        Some(caps) => {
            let t = caps
                .get(1)
                .map(|m| m.as_str().trim().to_string())
                .unwrap_or_else(|| raw_name.to_string());
            let y = caps.get(2).and_then(|m| m.as_str().parse::<i32>().ok());
            (t, y)
        }
        None => (raw_name.to_string(), None),
    }
}

/// Letterboxd `rated-N` is half-stars (rated-10 = 5★).
fn stars_from_rated_class(n: u32) -> Option<f64> {
    if (1..=10).contains(&n) {
        Some(n as f64 / 2.0)
    } else {
        None
    }
}

fn parse_films_html(html: &str) -> Vec<ParsedFilm> {
    let mut out = Vec::new();
    let mut seen = std::collections::HashSet::new();

    for caps in item_slug_re().captures_iter(html) {
        let full = caps.get(0).expect("slug match");
        let slug = caps
            .get(1)
            .map(|m| m.as_str().to_string())
            .unwrap_or_default();
        if slug.is_empty() || !seen.insert(slug.clone()) {
            continue;
        }

        let start = full.start().saturating_sub(500);
        let end = (full.end() + 700).min(html.len());
        let window = &html[start..end];

        let Some(name_caps) = item_name_re().captures(window) else {
            continue;
        };
        let raw_name = decode_entities(name_caps.get(1).map(|m| m.as_str()).unwrap_or(""));
        if raw_name.is_empty() {
            continue;
        }
        let (title, year) = parse_title_year(&raw_name);

        let link = item_link_re()
            .captures(window)
            .and_then(|c| c.get(1).map(|m| m.as_str().to_string()))
            .map(|l| {
                if l.starts_with("http") {
                    l
                } else {
                    format!("https://letterboxd.com{l}")
                }
            })
            .unwrap_or_else(|| format!("https://letterboxd.com/film/{slug}/"));

        let rating = rated_re()
            .captures(window)
            .and_then(|c| c.get(1)?.as_str().parse::<u32>().ok())
            .and_then(stars_from_rated_class);

        out.push(ParsedFilm {
            title,
            year,
            slug,
            link,
            rating,
        });
    }
    out
}

fn detect_max_page(html: &str, username: &str, section: &str) -> u32 {
    let mut max = 1u32;
    for caps in page_link_re(username, section).captures_iter(html) {
        if let Some(n) = caps.get(1).and_then(|m| m.as_str().parse::<u32>().ok()) {
            max = max.max(n);
        }
    }
    max.min(40)
}

fn films_to_json(films: &[ParsedFilm]) -> Vec<Value> {
    films
        .iter()
        .map(|f| {
            json!({
                "title": f.title,
                "year": f.year,
                "slug": f.slug,
                "link": f.link,
                "rating": f.rating,
            })
        })
        .collect()
}

async fn fetch_film_grid(
    client: &reqwest::Client,
    username: &str,
    section: &str,
    single_page: Option<u32>,
) -> Result<Value, (StatusCode, Json<Value>)> {
    let base = if section == "films" {
        format!("https://letterboxd.com/{username}/films/")
    } else {
        format!("https://letterboxd.com/{username}/{section}/")
    };
    let page_base = if section == "films" {
        format!("https://letterboxd.com/{username}/films/page")
    } else {
        format!("https://letterboxd.com/{username}/{section}/page")
    };

    if let Some(page) = single_page {
        let url = if page <= 1 {
            base.clone()
        } else {
            format!("{page_base}/{page}/")
        };
        let (status, body) =
            fetch_letterboxd_text(client, &url, "text/html,application/xhtml+xml").await?;
        if status == 404 {
            return Err((
                StatusCode::NOT_FOUND,
                Json(json!({ "error": format!("Letterboxd user “{username}” not found") })),
            ));
        }
        if status != 200 || body.contains("Just a moment") {
            return Err((
                StatusCode::BAD_GATEWAY,
                Json(json!({
                    "error": format!("Letterboxd blocked the {section} page request. Try again in a moment."),
                    "status": status,
                })),
            ));
        }
        let films = parse_films_html(&body);
        let max_page = detect_max_page(&body, username, section);
        return Ok(json!({
            "username": username,
            "page": page,
            "total_pages": max_page,
            "films": films_to_json(&films),
        }));
    }

    let (status, body) =
        fetch_letterboxd_text(client, &base, "text/html,application/xhtml+xml").await?;

    if status == 404 || body.to_lowercase().contains("page not found") {
        return Err((
            StatusCode::NOT_FOUND,
            Json(json!({ "error": format!("Letterboxd user “{username}” not found") })),
        ));
    }
    if status != 200 || body.contains("Just a moment") {
        return Err((
            StatusCode::BAD_GATEWAY,
            Json(json!({
                "error": format!("Letterboxd blocked the {section} page request. Try again in a moment."),
                "status": status,
            })),
        ));
    }

    let mut all = parse_films_html(&body);
    let max_page = detect_max_page(&body, username, section);
    let mut pages_fetched = 1u32;
    let mut truncated = false;

    for page in 2..=max_page {
        tokio::time::sleep(Duration::from_millis(1200)).await;
        let url = format!("{page_base}/{page}/");
        let (st, html) =
            fetch_letterboxd_text(client, &url, "text/html,application/xhtml+xml").await?;
        if st != 200 || html.contains("Just a moment") || !html.contains("data-item-name=") {
            truncated = true;
            break;
        }
        let more = parse_films_html(&html);
        if more.is_empty() {
            break;
        }
        let before = all.len();
        let mut seen: std::collections::HashSet<String> =
            all.iter().map(|f| f.slug.clone()).collect();
        for film in more {
            if seen.insert(film.slug.clone()) {
                all.push(film);
            }
        }
        if all.len() == before {
            break;
        }
        pages_fetched += 1;
    }

    Ok(json!({
        "username": username,
        "page": 1,
        "total_pages": max_page,
        "pages_fetched": pages_fetched,
        "truncated": truncated,
        "films": films_to_json(&all),
    }))
}

/// GET /api/letterboxd/films?u=username&page=optional
/// Proxies the public watched-films grid (https://letterboxd.com/{u}/films/).
pub async fn letterboxd_films(
    Query(q): Query<LetterboxdUserQuery>,
) -> Result<impl IntoResponse, (StatusCode, Json<Value>)> {
    let username = sanitize_username(&q.u).ok_or_else(|| {
        (
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": "Invalid Letterboxd username" })),
        )
    })?;

    let client = http_client();
    let single_page = q.page.filter(|p| *p >= 1);
    let payload = fetch_film_grid(&client, &username, "films", single_page).await?;
    Ok(Json(payload))
}

/// GET /api/letterboxd/ratings?u=username&page=optional
/// Proxies the public ratings grid (https://letterboxd.com/{u}/films/ratings/).
pub async fn letterboxd_ratings(
    Query(q): Query<LetterboxdUserQuery>,
) -> Result<impl IntoResponse, (StatusCode, Json<Value>)> {
    let username = sanitize_username(&q.u).ok_or_else(|| {
        (
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": "Invalid Letterboxd username" })),
        )
    })?;

    let client = http_client();
    let single_page = q.page.filter(|p| *p >= 1);
    // Letterboxd path is /{u}/films/ratings/ — use section "films/ratings".
    let payload = fetch_film_grid(&client, &username, "films/ratings", single_page).await?;
    Ok(Json(payload))
}

fn review_block_re() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        Regex::new(
            r#"(?is)<li[^>]*class="[^"]*film-detail[^"]*"[^>]*>(.*?)</li>"#,
        )
        .expect("review-block regex")
    })
}

fn review_body_re() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        Regex::new(
            r#"(?is)<div[^>]*class="[^"]*(?:js-review-body|body-text)[^"]*"[^>]*>(.*?)</div>"#,
        )
        .expect("review-body regex")
    })
}

fn review_film_href_re() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        Regex::new(r#"href="(/film/([^"/]+)/[^"]*)""#).expect("review-film-href regex")
    })
}

fn strip_html_text(html: &str) -> String {
    let with_breaks = Regex::new(r"(?is)<br\s*/?>")
        .ok()
        .map(|re| re.replace_all(html, "\n").into_owned())
        .unwrap_or_else(|| html.to_string());
    let no_tags = Regex::new(r"(?is)<[^>]+>")
        .ok()
        .map(|re| re.replace_all(&with_breaks, " ").into_owned())
        .unwrap_or(with_breaks);
    decode_entities(&no_tags)
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .trim()
        .to_string()
}

#[derive(Clone)]
struct ParsedReview {
    title: String,
    year: Option<i32>,
    slug: String,
    link: String,
    rating: Option<f64>,
    review_text: String,
}

fn parse_reviews_html(html: &str) -> Vec<ParsedReview> {
    let mut out = Vec::new();
    let mut seen = std::collections::HashSet::new();

    for block in review_block_re().captures_iter(html) {
        let chunk = block.get(1).map(|m| m.as_str()).unwrap_or("");
        let Some(href_caps) = review_film_href_re().captures(chunk) else {
            continue;
        };
        let slug = href_caps
            .get(2)
            .map(|m| m.as_str().to_string())
            .unwrap_or_default();
        if slug.is_empty() || !seen.insert(slug.clone()) {
            continue;
        }

        let body_html = review_body_re()
            .captures(chunk)
            .and_then(|c| c.get(1).map(|m| m.as_str().to_string()))
            .unwrap_or_default();
        let review_text = strip_html_text(&body_html);
        if review_text.is_empty() {
            continue;
        }

        let raw_name = item_name_re()
            .captures(chunk)
            .and_then(|c| c.get(1).map(|m| decode_entities(m.as_str())))
            .or_else(|| {
                // Headline link text fallback.
                Regex::new(r#"(?is)<a[^>]*href="/film/[^"]+"/[^>]*>(.*?)</a>"#)
                    .ok()
                    .and_then(|re| {
                        re.captures(chunk)
                            .and_then(|c| c.get(1).map(|m| strip_html_text(m.as_str())))
                    })
            })
            .unwrap_or_else(|| slug.replace('-', " "));
        let (title, year) = parse_title_year(&raw_name);
        let rating = rated_re()
            .captures(chunk)
            .and_then(|c| c.get(1)?.as_str().parse::<u32>().ok())
            .and_then(stars_from_rated_class);
        let path = href_caps
            .get(1)
            .map(|m| m.as_str().to_string())
            .unwrap_or_else(|| format!("/film/{slug}/"));
        let link = if path.starts_with("http") {
            path
        } else {
            format!("https://letterboxd.com{path}")
        };

        out.push(ParsedReview {
            title,
            year,
            slug,
            link,
            rating,
            review_text,
        });
    }
    out
}

/// GET /api/letterboxd/reviews?u=username&page=optional
/// Proxies written reviews (https://letterboxd.com/{u}/films/reviews/).
pub async fn letterboxd_reviews(
    Query(q): Query<LetterboxdUserQuery>,
) -> Result<impl IntoResponse, (StatusCode, Json<Value>)> {
    let username = sanitize_username(&q.u).ok_or_else(|| {
        (
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": "Invalid Letterboxd username" })),
        )
    })?;

    let client = http_client();
    let single_page = q.page.filter(|p| *p >= 1);
    let section = "films/reviews";
    let base = format!("https://letterboxd.com/{username}/{section}/");
    let page_base = format!("https://letterboxd.com/{username}/{section}/page");

    let fetch_page = |page: u32| {
        let url = if page <= 1 {
            base.clone()
        } else {
            format!("{page_base}/{page}/")
        };
        let client = client.clone();
        async move {
            fetch_letterboxd_text(&client, &url, "text/html,application/xhtml+xml").await
        }
    };

    if let Some(page) = single_page {
        let (status, body) = fetch_page(page).await?;
        if status == 404 {
            return Err((
                StatusCode::NOT_FOUND,
                Json(json!({ "error": format!("Letterboxd user “{username}” not found") })),
            ));
        }
        if status != 200 || body.contains("Just a moment") {
            return Err((
                StatusCode::BAD_GATEWAY,
                Json(json!({
                    "error": "Letterboxd blocked the reviews page request. Try again in a moment.",
                    "status": status,
                })),
            ));
        }
        let reviews = parse_reviews_html(&body);
        let max_page = detect_max_page(&body, &username, section);
        return Ok(Json(json!({
            "username": username,
            "page": page,
            "total_pages": max_page,
            "reviews": reviews.iter().map(|r| json!({
                "title": r.title,
                "year": r.year,
                "slug": r.slug,
                "link": r.link,
                "rating": r.rating,
                "review_text": r.review_text,
            })).collect::<Vec<_>>(),
        })));
    }

    let (status, body) = fetch_page(1).await?;
    if status == 404 || body.to_lowercase().contains("page not found") {
        return Err((
            StatusCode::NOT_FOUND,
            Json(json!({ "error": format!("Letterboxd user “{username}” not found") })),
        ));
    }
    if status != 200 || body.contains("Just a moment") {
        return Err((
            StatusCode::BAD_GATEWAY,
            Json(json!({
                "error": "Letterboxd blocked the reviews page request. Try again in a moment.",
                "status": status,
            })),
        ));
    }

    let mut all = parse_reviews_html(&body);
    let max_page = detect_max_page(&body, &username, section);
    let mut truncated = false;
    for page in 2..=max_page.min(15) {
        tokio::time::sleep(Duration::from_millis(1200)).await;
        let (st, html) = fetch_page(page).await?;
        if st != 200 || html.contains("Just a moment") {
            truncated = true;
            break;
        }
        let more = parse_reviews_html(&html);
        if more.is_empty() {
            break;
        }
        let mut seen: std::collections::HashSet<String> =
            all.iter().map(|r| r.slug.clone()).collect();
        let before = all.len();
        for review in more {
            if seen.insert(review.slug.clone()) {
                all.push(review);
            }
        }
        if all.len() == before {
            break;
        }
    }

    Ok(Json(json!({
        "username": username,
        "truncated": truncated,
        "reviews": all.iter().map(|r| json!({
            "title": r.title,
            "year": r.year,
            "slug": r.slug,
            "link": r.link,
            "rating": r.rating,
            "review_text": r.review_text,
        })).collect::<Vec<_>>(),
    })))
}

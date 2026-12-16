use axum::{
    extract::{Path, Query},
    http::StatusCode,
    response::IntoResponse,
    Json,
};
use serde::Deserialize;
use serde_json::Value;

const TMDB_API: &str = "https://api.themoviedb.org/3";
const TMDB_IMAGE: &str = "https://image.tmdb.org/t/p";

fn tmdb_key() -> Result<String, (StatusCode, Json<Value>)> {
    std::env::var("TMDB_API_KEY")
        .or_else(|_| std::env::var("TMDB_READ_ACCESS_TOKEN"))
        .map_err(|_| {
            (
                StatusCode::SERVICE_UNAVAILABLE,
                Json(serde_json::json!({
                    "error": "Set TMDB_API_KEY (or TMDB_READ_ACCESS_TOKEN) to enable solo catalog"
                })),
            )
        })
}

fn is_bearer(key: &str) -> bool {
    key.starts_with("eyJ") || key.len() > 40
}

async fn tmdb_get(path: &str, query: &[(String, String)]) -> Result<Value, (StatusCode, Json<Value>)> {
    let key = tmdb_key()?;
    let client = reqwest::Client::new();
    let url = format!("{TMDB_API}{path}");

    let mut req = client.get(&url);
    if is_bearer(&key) {
        req = req.bearer_auth(&key).query(query);
    } else {
        let mut params: Vec<(String, String)> = vec![("api_key".into(), key)];
        params.extend(query.iter().cloned());
        req = req.query(&params);
    }

    let res = req.send().await.map_err(|e| {
        (
            StatusCode::BAD_GATEWAY,
            Json(serde_json::json!({ "error": format!("TMDB request failed: {e}") })),
        )
    })?;

    let status = res.status();
    let body = res.text().await.unwrap_or_default();
    if !status.is_success() {
        return Err((
            StatusCode::BAD_GATEWAY,
            Json(serde_json::json!({
                "error": format!("TMDB returned {status}"),
                "detail": body.chars().take(240).collect::<String>(),
            })),
        ));
    }

    serde_json::from_str(&body).map_err(|e| {
        (
            StatusCode::BAD_GATEWAY,
            Json(serde_json::json!({ "error": format!("Invalid TMDB JSON: {e}") })),
        )
    })
}

fn year_from_date(date: Option<&str>) -> Option<i32> {
    date.and_then(|d| d.get(0..4)?.parse().ok())
}

fn map_item(raw: &Value) -> Option<Value> {
    let media_type = raw
        .get("media_type")
        .and_then(|v| v.as_str())
        .or_else(|| {
            if raw.get("title").is_some() {
                Some("movie")
            } else if raw.get("name").is_some() {
                Some("tv")
            } else {
                None
            }
        })?;

    if media_type != "movie" && media_type != "tv" {
        return None;
    }

    let id = raw.get("id")?.as_u64()?;
    let title = raw
        .get(if media_type == "movie" {
            "title"
        } else {
            "name"
        })
        .and_then(|v| v.as_str())
        .unwrap_or("Untitled");
    let overview = raw
        .get("overview")
        .and_then(|v| v.as_str())
        .unwrap_or("");
    let poster_path = raw.get("poster_path").and_then(|v| v.as_str());
    let backdrop_path = raw.get("backdrop_path").and_then(|v| v.as_str());
    let vote = raw
        .get("vote_average")
        .and_then(|v| v.as_f64())
        .unwrap_or(0.0);
    let date = raw
        .get(if media_type == "movie" {
            "release_date"
        } else {
            "first_air_date"
        })
        .and_then(|v| v.as_str());

    Some(serde_json::json!({
        "id": id,
        "media_type": media_type,
        "title": title,
        "overview": overview,
        "poster_url": poster_path.map(|p| format!("{TMDB_IMAGE}/w500{p}")),
        "backdrop_url": backdrop_path.map(|p| format!("{TMDB_IMAGE}/w1280{p}")),
        "rating": (vote * 10.0).round() / 10.0,
        "year": year_from_date(date),
    }))
}

fn map_list(data: Value) -> Value {
    let results = data
        .get("results")
        .and_then(|v| v.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(map_item)
                .collect::<Vec<_>>()
        })
        .unwrap_or_default();

    serde_json::json!({
        "page": data.get("page").and_then(|v| v.as_u64()).unwrap_or(1),
        "total_pages": data.get("total_pages").and_then(|v| v.as_u64()).unwrap_or(1),
        "results": results,
    })
}

#[derive(Deserialize)]
pub struct SearchQuery {
    pub q: String,
    pub page: Option<u32>,
}

#[derive(Deserialize)]
pub struct GenreQuery {
    pub id: u32,
    pub media: Option<String>,
    pub page: Option<u32>,
}

#[derive(Deserialize)]
pub struct DiscoverQuery {
    pub media: Option<String>,
    pub page: Option<u32>,
    pub sort: Option<String>,
    pub genre: Option<u32>,
    pub year: Option<u32>,
}

/// Interleave anime series + movies into a Top 10 list.
fn mix_anime_top10(series: &Value, movies: &Value) -> Value {
    let empty_arr: Vec<Value> = Vec::new();
    let s = series.as_array().unwrap_or(&empty_arr);
    let m = movies.as_array().unwrap_or(&empty_arr);
    let mut out = Vec::new();
    let mut i = 0usize;
    let mut j = 0usize;
    while out.len() < 10 && (i < s.len() || j < m.len()) {
        if i < s.len() {
            out.push(s[i].clone());
            i += 1;
        }
        if out.len() >= 10 {
            break;
        }
        if j < m.len() {
            out.push(m[j].clone());
            j += 1;
        }
    }
    Value::Array(out)
}

/// GET /api/catalog/home — rows for the solo browse home.
pub async fn catalog_home() -> Result<impl IntoResponse, (StatusCode, Json<Value>)> {
    let page = [("page".into(), "1".into())];
    let anime_q = anime_discover("popularity.desc");
    let (
        trending_all,
        trending_movies,
        trending_tv,
        now_playing,
        popular,
        top_rated,
        tv_popular,
        anime_tv,
        anime_movies,
    ) = tokio::try_join!(
        tmdb_get("/trending/all/week", &page),
        tmdb_get("/trending/movie/week", &page),
        tmdb_get("/trending/tv/week", &page),
        tmdb_get("/movie/now_playing", &page),
        tmdb_get("/movie/popular", &page),
        tmdb_get("/movie/top_rated", &page),
        tmdb_get("/tv/popular", &page),
        tmdb_get("/discover/tv", &anime_q),
        tmdb_get("/discover/movie", &anime_q),
    )?;

    let genres = tmdb_get("/genre/movie/list", &[]).await.ok();
    let genre_list = genres
        .as_ref()
        .and_then(|g| g.get("genres"))
        .cloned()
        .unwrap_or_else(|| serde_json::json!([]));

    let empty = || serde_json::json!([]);
    let top10_trending = map_list(trending_all)
        .get("results")
        .cloned()
        .unwrap_or_else(empty);
    // SoloHero lazy-loads title logos client-side — skip N /images round-trips here.
    let top10_movies = map_list(trending_movies)
        .get("results")
        .cloned()
        .unwrap_or_else(empty);
    let top10_tv = map_list(trending_tv)
        .get("results")
        .cloned()
        .unwrap_or_else(empty);
    let anime_series = map_list(anime_tv)
        .get("results")
        .cloned()
        .unwrap_or_else(empty);
    let anime_films = map_list(anime_movies)
        .get("results")
        .cloned()
        .unwrap_or_else(empty);
    let top10_anime = mix_anime_top10(&anime_series, &anime_films);

    Ok(Json(serde_json::json!({
        "genres": genre_list,
        "hero": top10_movies.as_array().and_then(|r| r.first()).cloned(),
        "top10": {
            "trending": top10_trending,
            "movies": top10_movies,
            "tv": top10_tv,
            "anime": top10_anime,
        },
        "rows": [
            { "id": "in_cinemas", "title": "In Cinemas", "ranked": false, "items": map_list(now_playing).get("results").cloned().unwrap_or_else(empty) },
            { "id": "popular", "title": "Popular This Week", "ranked": false, "items": map_list(popular).get("results").cloned().unwrap_or_else(empty) },
            { "id": "top_rated", "title": "Top Rated", "ranked": false, "items": map_list(top_rated).get("results").cloned().unwrap_or_else(empty) },
            { "id": "tv_popular", "title": "Popular TV", "ranked": false, "items": map_list(tv_popular).get("results").cloned().unwrap_or_else(empty) },
        ]
    })))
}

/// GET /api/catalog/search?q=
pub async fn catalog_search(
    Query(q): Query<SearchQuery>,
) -> Result<impl IntoResponse, (StatusCode, Json<Value>)> {
    let query = q.q.trim();
    if query.is_empty() {
        return Ok(Json(serde_json::json!({ "results": [] })));
    }
    let page = q.page.unwrap_or(1).to_string();
    let data = tmdb_get(
        "/search/multi",
        &[("query".into(), query.to_string()), ("page".into(), page)],
    )
    .await?;
    Ok(Json(map_list(data)))
}

/// GET /api/catalog/genre?id=&media=movie
pub async fn catalog_genre(
    Query(q): Query<GenreQuery>,
) -> Result<impl IntoResponse, (StatusCode, Json<Value>)> {
    let media = match q.media.as_deref() {
        Some("tv") => "tv",
        _ => "movie",
    };
    let page = q.page.unwrap_or(1).to_string();
    let path = format!("/discover/{media}");
    let data = tmdb_get(
        &path,
        &[
            ("with_genres".into(), q.id.to_string()),
            ("sort_by".into(), "popularity.desc".into()),
            ("page".into(), page),
        ],
    )
    .await?;
    Ok(Json(map_list(data)))
}

fn discover_sort(media: &str, sort: Option<&str>) -> String {
    match sort.unwrap_or("popular") {
        "rating" => "vote_average.desc".into(),
        "newest" => {
            if media == "tv" {
                "first_air_date.desc".into()
            } else {
                "primary_release_date.desc".into()
            }
        }
        "revenue" if media == "movie" => "revenue.desc".into(),
        // TMDB discover has no dedicated trending sort — popularity is closest.
        "trending" | "popular" => "popularity.desc".into(),
        _ => "popularity.desc".into(),
    }
}

fn anime_discover(sort_by: &str) -> Vec<(String, String)> {
    vec![
        ("with_genres".into(), "16".into()),
        ("with_original_language".into(), "ja".into()),
        ("sort_by".into(), sort_by.into()),
        ("include_adult".into(), "false".into()),
        ("vote_count.gte".into(), "20".into()),
        ("page".into(), "1".into()),
    ]
}

/// GET /api/catalog/anime — Japanese animation rows for the Anime tab.
pub async fn catalog_anime() -> Result<impl IntoResponse, (StatusCode, Json<Value>)> {
    let popular_tv_q = anime_discover("popularity.desc");
    let top_tv_q = anime_discover("vote_average.desc");
    let popular_movies_q = anime_discover("popularity.desc");
    let top_movies_q = anime_discover("vote_average.desc");

    let (popular_tv, top_tv, popular_movies, top_movies) = tokio::try_join!(
        tmdb_get("/discover/tv", &popular_tv_q),
        tmdb_get("/discover/tv", &top_tv_q),
        tmdb_get("/discover/movie", &popular_movies_q),
        tmdb_get("/discover/movie", &top_movies_q),
    )?;

    Ok(Json(serde_json::json!({
        "popular_tv": map_list(popular_tv).get("results").cloned().unwrap_or(serde_json::json!([])),
        "top_rated_tv": map_list(top_tv).get("results").cloned().unwrap_or(serde_json::json!([])),
        "popular_movies": map_list(popular_movies).get("results").cloned().unwrap_or(serde_json::json!([])),
        "top_rated_movies": map_list(top_movies).get("results").cloned().unwrap_or(serde_json::json!([])),
    })))
}

/// GET /api/catalog/discover?media=movie&sort=popular&genre=&year=&page=
pub async fn catalog_discover(
    Query(q): Query<DiscoverQuery>,
) -> Result<impl IntoResponse, (StatusCode, Json<Value>)> {
    let media = match q.media.as_deref() {
        Some("tv") => "tv",
        _ => "movie",
    };
    let page = q.page.unwrap_or(1).max(1);
    let sort = discover_sort(media, q.sort.as_deref());
    let path = format!("/discover/{media}");

    let mut params: Vec<(String, String)> = vec![
        ("sort_by".into(), sort),
        ("page".into(), page.to_string()),
        ("include_adult".into(), "false".into()),
        ("vote_count.gte".into(), "50".into()),
    ];

    if let Some(genre) = q.genre {
        params.push(("with_genres".into(), genre.to_string()));
    }
    if let Some(year) = q.year {
        if media == "tv" {
            params.push(("first_air_date_year".into(), year.to_string()));
        } else {
            params.push(("primary_release_year".into(), year.to_string()));
        }
    }

    let data = tmdb_get(&path, &params).await?;
    let mut mapped = map_list(data.clone());
    if let Some(obj) = mapped.as_object_mut() {
        if let Some(total) = data.get("total_results").cloned() {
            obj.insert("total_results".into(), total);
        }
        let genres = tmdb_get(
            &format!("/genre/{media}/list"),
            &[],
        )
        .await
        .ok()
        .and_then(|g| g.get("genres").cloned())
        .unwrap_or_else(|| serde_json::json!([]));
        obj.insert("genres".into(), genres);
    }
    Ok(Json(mapped))
}

fn tmdb_profile_url(path: Option<&str>) -> Option<String> {
    path.map(|p| format!("{TMDB_IMAGE}/w185{p}"))
}

fn tmdb_logo_url(path: Option<&str>) -> Option<String> {
    path.map(|p| format!("{TMDB_IMAGE}/w154{p}"))
}

fn tmdb_title_logo_url(path: Option<&str>) -> Option<String> {
    path.map(|p| format!("{TMDB_IMAGE}/w500{p}"))
}

/// Prefer English title logos, then language-agnostic, by vote_average.
fn pick_title_logo(images: &Value) -> Option<String> {
    let logos = images.get("logos")?.as_array()?;
    let mut ranked: Vec<(&Value, f64)> = logos
        .iter()
        .filter(|l| l.get("file_path").and_then(|p| p.as_str()).is_some())
        .map(|l| {
            let lang = l.get("iso_639_1").and_then(|v| v.as_str());
            let lang_score = match lang {
                Some("en") => 3.0,
                None => 2.0,
                Some("") => 2.0,
                _ => 0.0,
            };
            let votes = l
                .get("vote_average")
                .and_then(|v| v.as_f64())
                .unwrap_or(0.0);
            (l, lang_score * 1000.0 + votes)
        })
        .collect();
    ranked.sort_by(|a, b| b.1.partial_cmp(&a.1).unwrap_or(std::cmp::Ordering::Equal));
    let path = ranked.first()?.0.get("file_path")?.as_str();
    tmdb_title_logo_url(path)
}

fn pick_trailer(videos: &Value) -> Option<(String, String)> {
    let results = videos.get("results")?.as_array()?;
    let youtube: Vec<&Value> = results
        .iter()
        .filter(|v| {
            v.get("site").and_then(|s| s.as_str()) == Some("YouTube")
                && v.get("key").and_then(|k| k.as_str()).is_some()
        })
        .collect();

    let prefer = |type_name: &str, official_only: bool| -> Option<&Value> {
        youtube.iter().copied().find(|v| {
            let matches_type = v.get("type").and_then(|t| t.as_str()) == Some(type_name);
            let official_ok =
                !official_only || v.get("official").and_then(|o| o.as_bool()) == Some(true);
            matches_type && official_ok
        })
    };

    let pick = prefer("Trailer", true)
        .or_else(|| prefer("Trailer", false))
        .or_else(|| prefer("Teaser", true))
        .or_else(|| prefer("Teaser", false))
        .or_else(|| youtube.first().copied())?;

    let key = pick.get("key")?.as_str()?.to_string();
    let name = pick
        .get("name")
        .and_then(|n| n.as_str())
        .unwrap_or("Trailer")
        .to_string();
    Some((key, name))
}

#[derive(Debug, Deserialize)]
pub struct RecommendationsQuery {
    pub page: Option<u32>,
}

/// GET /api/catalog/{media}/{id}/recommendations — TMDB “because you watched”.
pub async fn catalog_recommendations(
    Path((media, id)): Path<(String, u32)>,
    Query(q): Query<RecommendationsQuery>,
) -> Result<impl IntoResponse, (StatusCode, Json<Value>)> {
    let media = match media.as_str() {
        "movie" | "tv" => media,
        _ => {
            return Err((
                StatusCode::BAD_REQUEST,
                Json(serde_json::json!({ "error": "media must be movie or tv" })),
            ))
        }
    };

    let page = q.page.unwrap_or(1).max(1);
    let data = tmdb_get(
        &format!("/{media}/{id}/recommendations"),
        &[("page".into(), page.to_string())],
    )
    .await?;

    // Force media_type onto each result (TMDB omits it on this endpoint).
    let mut mapped = map_list(data);
    if let Some(results) = mapped
        .get_mut("results")
        .and_then(|v| v.as_array_mut())
    {
        for item in results.iter_mut() {
            if let Some(obj) = item.as_object_mut() {
                obj.insert("media_type".into(), Value::String(media.clone()));
            }
        }
    }
    Ok(Json(mapped))
}

/// GET /api/catalog/{media}/{id}/similar — TMDB similar titles.
pub async fn catalog_similar(
    Path((media, id)): Path<(String, u32)>,
    Query(q): Query<RecommendationsQuery>,
) -> Result<impl IntoResponse, (StatusCode, Json<Value>)> {
    let media = match media.as_str() {
        "movie" | "tv" => media,
        _ => {
            return Err((
                StatusCode::BAD_REQUEST,
                Json(serde_json::json!({ "error": "media must be movie or tv" })),
            ))
        }
    };

    let page = q.page.unwrap_or(1).max(1);
    let data = tmdb_get(
        &format!("/{media}/{id}/similar"),
        &[("page".into(), page.to_string())],
    )
    .await?;

    let mut mapped = map_list(data);
    if let Some(results) = mapped
        .get_mut("results")
        .and_then(|v| v.as_array_mut())
    {
        for item in results.iter_mut() {
            if let Some(obj) = item.as_object_mut() {
                obj.insert("media_type".into(), Value::String(media.clone()));
            }
        }
    }
    Ok(Json(mapped))
}

/// GET /api/catalog/{media}/{id}
pub async fn catalog_detail(
    Path((media, id)): Path<(String, u32)>,
) -> Result<impl IntoResponse, (StatusCode, Json<Value>)> {
    let media = match media.as_str() {
        "movie" | "tv" => media,
        _ => {
            return Err((
                StatusCode::BAD_REQUEST,
                Json(serde_json::json!({ "error": "media must be movie or tv" })),
            ))
        }
    };

    let detail = tmdb_get(
        &format!("/{media}/{id}"),
        &[
            (
                "append_to_response".into(),
                "external_ids,videos,credits,images".into(),
            ),
            ("include_image_language".into(), "en,null".into()),
        ],
    )
    .await?;

    let mut item = map_item(&detail).ok_or_else(|| {
        (
            StatusCode::NOT_FOUND,
            Json(serde_json::json!({ "error": "Not found" })),
        )
    })?;

    if let Some(obj) = item.as_object_mut() {
        if let Some(logo) = detail.get("images").and_then(pick_title_logo) {
            obj.insert("logo_url".into(), Value::String(logo));
        }
        if let Some(imdb) = detail
            .pointer("/external_ids/imdb_id")
            .and_then(|v| v.as_str())
        {
            obj.insert("imdb_id".into(), Value::String(imdb.to_string()));
        }
        if media == "tv" {
            if let Some(seasons) = detail.get("number_of_seasons").and_then(|v| v.as_u64()) {
                obj.insert("seasons".into(), Value::from(seasons));
            }
            if let Some(episodes) = detail.get("number_of_episodes").and_then(|v| v.as_u64()) {
                obj.insert("episodes".into(), Value::from(episodes));
            }
            if let Some(runtime) = detail
                .get("episode_run_time")
                .and_then(|v| v.as_array())
                .and_then(|a| a.first())
                .and_then(|v| v.as_u64())
            {
                obj.insert("runtime".into(), Value::from(runtime));
            }
        } else if let Some(runtime) = detail.get("runtime").and_then(|v| v.as_u64()) {
            obj.insert("runtime".into(), Value::from(runtime));
        }
        if let Some(genres) = detail.get("genres") {
            obj.insert("genres".into(), genres.clone());
        }

        if let Some(tagline) = detail.get("tagline").and_then(|v| v.as_str()) {
            if !tagline.is_empty() {
                obj.insert("tagline".into(), Value::String(tagline.to_string()));
            }
        }
        if let Some(status) = detail.get("status").and_then(|v| v.as_str()) {
            obj.insert("status".into(), Value::String(status.to_string()));
        }
        let release = if media == "movie" {
            detail.get("release_date").and_then(|v| v.as_str())
        } else {
            detail.get("first_air_date").and_then(|v| v.as_str())
        };
        obj.insert(
            "release_date".into(),
            release
                .map(|s| Value::String(s.to_string()))
                .unwrap_or(Value::Null),
        );
        if let Some(lang) = detail.get("original_language").and_then(|v| v.as_str()) {
            obj.insert("original_language".into(), Value::String(lang.to_string()));
        }
        let original_title = if media == "movie" {
            detail.get("original_title").and_then(|v| v.as_str())
        } else {
            detail.get("original_name").and_then(|v| v.as_str())
        };
        if let Some(ot) = original_title {
            obj.insert("original_title".into(), Value::String(ot.to_string()));
        }
        if let Some(vc) = detail.get("vote_count").and_then(|v| v.as_u64()) {
            obj.insert("vote_count".into(), Value::from(vc));
        }
        if let Some(pop) = detail.get("popularity").and_then(|v| v.as_f64()) {
            obj.insert("popularity".into(), Value::from(pop));
        }
        if let Some(home) = detail.get("homepage").and_then(|v| v.as_str()) {
            if !home.is_empty() {
                obj.insert("homepage".into(), Value::String(home.to_string()));
            }
        }
        if let Some(budget) = detail.get("budget").and_then(|v| v.as_u64()) {
            if budget > 0 {
                obj.insert("budget".into(), Value::from(budget));
            }
        }
        if let Some(revenue) = detail.get("revenue").and_then(|v| v.as_u64()) {
            if revenue > 0 {
                obj.insert("revenue".into(), Value::from(revenue));
            }
        }
        if let Some(countries) = detail.get("origin_country") {
            obj.insert("origin_country".into(), countries.clone());
        }
        if let Some(langs) = detail.get("spoken_languages").and_then(|v| v.as_array()) {
            let mapped: Vec<Value> = langs
                .iter()
                .filter_map(|l| {
                    let name = l
                        .get("english_name")
                        .and_then(|v| v.as_str())
                        .or_else(|| l.get("iso_639_1").and_then(|v| v.as_str()))?;
                    Some(serde_json::json!({
                        "english_name": name,
                        "iso_639_1": l.get("iso_639_1").and_then(|v| v.as_str()).unwrap_or(""),
                    }))
                })
                .collect();
            obj.insert("spoken_languages".into(), Value::Array(mapped));
        }

        if let Some((key, name)) = detail.get("videos").and_then(pick_trailer) {
            obj.insert("trailer_key".into(), Value::String(key));
            obj.insert("trailer_name".into(), Value::String(name));
        }

        if let Some(cast) = detail.pointer("/credits/cast").and_then(|v| v.as_array()) {
            let mapped: Vec<Value> = cast
                .iter()
                .take(12)
                .filter_map(|c| {
                    Some(serde_json::json!({
                        "id": c.get("id")?.as_u64()?,
                        "name": c.get("name").and_then(|v| v.as_str()).unwrap_or(""),
                        "character": c.get("character").and_then(|v| v.as_str()).unwrap_or(""),
                        "profile_url": tmdb_profile_url(c.get("profile_path").and_then(|v| v.as_str())),
                    }))
                })
                .collect();
            obj.insert("cast".into(), Value::Array(mapped));
        }

        if let Some(crew) = detail.pointer("/credits/crew").and_then(|v| v.as_array()) {
            let preferred = ["Director", "Creator", "Executive Producer", "Writer"];
            let mut mapped: Vec<Value> = crew
                .iter()
                .filter(|c| {
                    c.get("job")
                        .and_then(|v| v.as_str())
                        .map(|j| preferred.contains(&j))
                        .unwrap_or(false)
                })
                .take(8)
                .filter_map(|c| {
                    Some(serde_json::json!({
                        "id": c.get("id")?.as_u64()?,
                        "name": c.get("name").and_then(|v| v.as_str()).unwrap_or(""),
                        "job": c.get("job").and_then(|v| v.as_str()).unwrap_or(""),
                        "profile_url": tmdb_profile_url(c.get("profile_path").and_then(|v| v.as_str())),
                    }))
                })
                .collect();
            if mapped.is_empty() {
                mapped = crew
                    .iter()
                    .take(4)
                    .filter_map(|c| {
                        Some(serde_json::json!({
                            "id": c.get("id")?.as_u64()?,
                            "name": c.get("name").and_then(|v| v.as_str()).unwrap_or(""),
                            "job": c.get("job").and_then(|v| v.as_str()).unwrap_or(""),
                            "profile_url": tmdb_profile_url(c.get("profile_path").and_then(|v| v.as_str())),
                        }))
                    })
                    .collect();
            }
            obj.insert("crew".into(), Value::Array(mapped));
        }

        if let Some(companies) = detail
            .get("production_companies")
            .and_then(|v| v.as_array())
        {
            let mapped: Vec<Value> = companies
                .iter()
                .filter_map(|c| {
                    Some(serde_json::json!({
                        "id": c.get("id")?.as_u64()?,
                        "name": c.get("name").and_then(|v| v.as_str()).unwrap_or(""),
                        "logo_url": tmdb_logo_url(c.get("logo_path").and_then(|v| v.as_str())),
                    }))
                })
                .collect();
            obj.insert("production_companies".into(), Value::Array(mapped));
        }

        if let Some(networks) = detail.get("networks").and_then(|v| v.as_array()) {
            let mapped: Vec<Value> = networks
                .iter()
                .filter_map(|n| {
                    Some(serde_json::json!({
                        "id": n.get("id")?.as_u64()?,
                        "name": n.get("name").and_then(|v| v.as_str()).unwrap_or(""),
                        "logo_url": tmdb_logo_url(n.get("logo_path").and_then(|v| v.as_str())),
                    }))
                })
                .collect();
            obj.insert("networks".into(), Value::Array(mapped));
        }
    }

    Ok(Json(item))
}

/// GET /api/catalog/tv/{id}/season/{season}
pub async fn catalog_tv_season(
    Path((id, season)): Path<(u32, u32)>,
) -> Result<impl IntoResponse, (StatusCode, Json<Value>)> {
    let data = tmdb_get(&format!("/tv/{id}/season/{season}"), &[]).await?;
    let episodes = data
        .get("episodes")
        .and_then(|v| v.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|ep| {
                    Some(serde_json::json!({
                        "episode_number": ep.get("episode_number")?.as_u64()?,
                        "name": ep.get("name").and_then(|v| v.as_str()).unwrap_or(""),
                        "overview": ep.get("overview").and_then(|v| v.as_str()).unwrap_or(""),
                        "still_url": ep.get("still_path").and_then(|v| v.as_str()).map(|p| format!("{TMDB_IMAGE}/w300{p}")),
                        "rating": ep.get("vote_average").and_then(|v| v.as_f64()).unwrap_or(0.0),
                    }))
                })
                .collect::<Vec<_>>()
        })
        .unwrap_or_default();

    Ok(Json(serde_json::json!({
        "season_number": season,
        "name": data.get("name").and_then(|v| v.as_str()).unwrap_or(""),
        "episodes": episodes,
    })))
}

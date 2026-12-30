mod auth;
mod billing;
use novels::editions;
mod novels;
mod providers;
mod profile;
mod preferences;
mod studio;
mod words;

use axum::{
    extract::{DefaultBodyLimit, Request},
    http::{header, HeaderValue, Method, StatusCode},
    middleware::{self, Next},
    response::{IntoResponse, Response},
    routing::{get, post},
    Json, Router,
};
use rusqlite::Connection;
use serde_json::{json, Value};
use std::{env, path::PathBuf, sync::Arc, time::Duration};
use tokio::sync::Semaphore;
use tower_http::services::{ServeDir, ServeFile};

#[derive(Clone)]
struct App {
    db: PathBuf,
    passwords: Arc<Semaphore>,
    secure_cookie: bool,
}

#[derive(Debug)]
struct Error(StatusCode, String);

impl Error {
    fn bad(message: &str) -> Self {
        Self(StatusCode::BAD_REQUEST, message.into())
    }
    fn unauthorized() -> Self {
        Self(
            StatusCode::UNAUTHORIZED,
            "Please sign in to your studio.".into(),
        )
    }
    fn missing() -> Self {
        Self(StatusCode::NOT_FOUND, "Novel not found.".into())
    }
    fn conflict() -> Self {
        Self(
            StatusCode::CONFLICT,
            "A newer version exists. Reload the saved version or download your draft.".into(),
        )
    }
    fn internal(error: impl std::fmt::Display) -> Self {
        eprintln!("Storage or service error: {error}");
        Self(
            StatusCode::INTERNAL_SERVER_ERROR,
            "The studio could not complete this request.".into(),
        )
    }
}
impl From<rusqlite::Error> for Error {
    fn from(err: rusqlite::Error) -> Self {
        Self::internal(err)
    }
}
impl IntoResponse for Error {
    fn into_response(self) -> Response {
        (self.0, Json(json!({"error": self.1}))).into_response()
    }
}
type Result<T> = std::result::Result<T, Error>;

impl App {
    async fn query<T: Send + 'static>(
        &self,
        f: impl FnOnce(&mut Connection) -> Result<T> + Send + 'static,
    ) -> Result<T> {
        let path = self.db.clone();
        tokio::task::spawn_blocking(move || {
            let mut conn = Connection::open(path)?;
            conn.busy_timeout(Duration::from_secs(5))?;
            conn.pragma_update(None, "foreign_keys", true)?;
            f(&mut conn)
        })
        .await
        .map_err(Error::internal)?
    }
}

async fn api_headers(req: Request, next: Next) -> Response {
    if req.method() != Method::GET
        && req
            .headers()
            .get("x-crosstales")
            .and_then(|h| h.to_str().ok())
            != Some("1")
    {
        return Error(
            StatusCode::FORBIDDEN,
            "Send this request from your studio.".into(),
        )
        .into_response();
    }
    let mut response = next.run(req).await;
    response
        .headers_mut()
        .insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    response
}

#[derive(serde::Deserialize)]
struct Feedback {
    idea: String,
}
async fn feedback(
    axum::extract::State(app): axum::extract::State<App>,
    Json(input): Json<Feedback>,
) -> Result<Json<Value>> {
    let idea = input.idea.trim().to_owned();
    if !(5..=2000).contains(&idea.chars().count()) {
        return Err(Error::bad(
            "Write a suggestion between 5 and 2000 characters.",
        ));
    }
    app.query(move |conn| {
        let tx = conn.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
        let recent: i64 = tx.query_row(
            "SELECT COUNT(*) FROM feedback WHERE created>CAST(strftime('%s','now') AS INTEGER)-60",
            [],
            |r| r.get(0),
        )?;
        if recent >= 20 {
            return Err(Error(
                StatusCode::TOO_MANY_REQUESTS,
                "Please try again in a minute.".into(),
            ));
        }
        tx.execute(
            "INSERT OR IGNORE INTO feedback(idea,created) VALUES(?,strftime('%s','now'))",
            [idea],
        )?;
        tx.commit()?;
        Ok(Json(json!({"ok":true})))
    })
    .await
}

#[tokio::main]
async fn main() -> std::result::Result<(), Box<dyn std::error::Error>> {
    let db = PathBuf::from(
        env::var("CROSSTALES_DB").unwrap_or_else(|_| "data/crosstales.sqlite3".into()),
    );
    if let Some(dir) = db.parent().filter(|p| !p.as_os_str().is_empty()) {
        std::fs::create_dir_all(dir)?;
    }
    Connection::open(&db)?.execute_batch(include_str!("../schema.sql"))?;
    let state = App {
        db,
        secure_cookie: env::var("CROSSTALES_HTTPS").as_deref() == Ok("1"),
        passwords: Arc::new(Semaphore::new(4)),
    };
    let api = Router::new()
        .route("/health", get(|| async { Json(json!({"status":"ok"})) }))
        .route("/session", get(auth::session))
        .route("/preferences", axum::routing::put(preferences::save))
        .route("/account", get(profile::details).put(profile::save))
        .route("/account/security", post(auth::security))
        .route("/account/username", get(profile::username))
        .route("/account/friends", get(profile::friends).post(profile::connect))
        .route("/account/shelf", get(novels::recovery::list).post(novels::recovery::restore))
        .route("/membership", get(editions::usage))
        .route("/membership/style", axum::routing::put(editions::style))
        .route("/membership/checkout", post(billing::checkout))
        .route("/membership/verify", post(billing::verify))
        .route("/membership/portal", post(billing::portal))
        .route("/novels/{id}/maps", get(editions::maps).put(editions::save_maps))
        .route("/novels/{id}/drafts/{chapter}", get(editions::drafts))
        .route("/novels/{id}/insights", get(editions::insights))
        .route("/novels/{id}/guests", get(novels::sharing::guests).put(novels::sharing::share))
        .route("/novels/{id}/guests/{note}", axum::routing::delete(novels::sharing::clear_note))
        .route("/shared", get(novels::sharing::shelf))
        .route("/shared/{id}", get(novels::sharing::open).post(novels::sharing::note))
        .route("/studio/{kind}", get(studio::list).put(studio::save))
        .route("/studio/{kind}/{id}/{revision}", axum::routing::delete(studio::remove))
        .route("/words", post(words::read))
        .route("/words/{word}", get(words::look_up))
        .route("/onboarding", post(novels::onboard).put(novels::save_step))
        .route("/home", get(novels::home).put(novels::layout))
        .route("/home/pause", axum::routing::put(novels::pause))
        .route("/home/sessions", get(novels::sessions))
        .route("/feedback", post(feedback))
        .route("/signup", post(auth::signup))
        .route("/signin", post(auth::signin))
        .route("/signout", post(auth::signout))
        .route("/auth/options", get(providers::options))
        .route("/auth/google", get(providers::google))
        .route("/auth/google/callback", get(providers::callback))
        .route("/auth/forgot", post(providers::forgot))
        .route("/auth/reset", post(providers::reset))
        .route("/novels", get(novels::list).post(novels::create))
        .route(
            "/novels/{id}",
            get(novels::read).put(novels::save).delete(novels::remove),
        )
        .fallback(|| async {
            (
                StatusCode::NOT_FOUND,
                Json(json!({"error":"Unknown API route."})),
            )
        })
        .layer(DefaultBodyLimit::max(12 * 1024 * 1024))
        .layer(middleware::from_fn(api_headers))
        .with_state(state);
    let dist = PathBuf::from(env::var("CROSSTALES_DIST").unwrap_or_else(|_| "dist".into()));
    let static_files = ServeDir::new(&dist).fallback(ServeFile::new(dist.join("index.html")));
    let app = Router::new()
        .nest("/api", api)
        .fallback_service(static_files);
    let address = env::var("CROSSTALES_ADDR").unwrap_or_else(|_| "127.0.0.1:8787".into());
    let listener = tokio::net::TcpListener::bind(address).await?;
    println!(
        "CrosSTales is listening at http://{}",
        listener.local_addr()?
    );
    axum::serve(listener, app).await?;
    Ok(())
}

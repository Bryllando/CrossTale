use super::*;
use argon2::{
    password_hash::{PasswordHasher, SaltString},
    Argon2,
};
use axum::{
    extract::{Query, State},
    http::HeaderMap,
    response::Redirect,
};
use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use rand_core::OsRng;
use rusqlite::{params, OptionalExtension};
use serde::Deserialize;
use sha2::{Digest, Sha256};
use url::Url;
use uuid::Uuid;

fn setting(k: &str) -> Option<String> {
    env::var(k).ok().filter(|s| !s.trim().is_empty())
}
fn origin() -> String {
    setting("CROSSTALES_ORIGIN")
        .unwrap_or_else(|| "http://127.0.0.1:8787".into())
        .trim_end_matches('/')
        .to_owned()
}
fn configured(k: &str) -> Result<String> {
    setting(k).ok_or_else(|| {
        Error(
            StatusCode::SERVICE_UNAVAILABLE,
            "This service has not been configured on this installation.".into(),
        )
    })
}
fn client() -> Result<reqwest::Client> {
    reqwest::Client::builder()
        .timeout(Duration::from_secs(12))
        .build()
        .map_err(Error::internal)
}
pub async fn options() -> Json<Value> {
    Json(
        json!({"google":setting("GOOGLE_CLIENT_ID").is_some() && setting("GOOGLE_CLIENT_SECRET").is_some(),"emailReset":setting("RESEND_API_KEY").is_some() && setting("CROSSTALES_FROM").is_some()}),
    )
}

pub async fn google(State(app): State<App>) -> Result<Response> {
    let id = configured("GOOGLE_CLIENT_ID")?;
    configured("GOOGLE_CLIENT_SECRET")?;
    let state = Uuid::new_v4().simple().to_string();
    let verifier = format!("{}{}", Uuid::new_v4().simple(), Uuid::new_v4().simple());
    let callback = format!("{}/api/auth/google/callback", origin());
    let mut url = Url::parse("https://accounts.google.com/o/oauth2/v2/auth").unwrap();
    url.query_pairs_mut().extend_pairs([
        ("client_id", id.as_str()),
        ("response_type", "code"),
        ("scope", "openid email profile"),
        ("redirect_uri", &callback),
        ("state", &state),
        ("code_challenge_method", "S256"),
        (
            "code_challenge",
            &URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes())),
        ),
    ]);
    let cookie = format!(
        "ct_oauth={state}.{verifier}; HttpOnly; SameSite=Lax; Max-Age=600; Path=/api/auth/google{}",
        if app.secure_cookie { "; Secure" } else { "" }
    );
    Ok(([(header::SET_COOKIE, cookie)], Redirect::to(url.as_str())).into_response())
}
#[derive(Deserialize)]
pub struct Callback {
    state: Option<String>,
    code: Option<String>,
}
#[derive(Deserialize)]
struct GoogleToken {
    access_token: String,
}
#[derive(Deserialize)]
struct GoogleUser {
    sub: String,
    email: String,
    email_verified: bool,
    name: Option<String>,
}
pub async fn callback(
    State(app): State<App>,
    headers: HeaderMap,
    Query(q): Query<Callback>,
) -> Result<Response> {
    let Some(code) = q.code else {
        return Ok(Redirect::to("/signin").into_response());
    };
    let cookie = headers
        .get(header::COOKIE)
        .and_then(|h| h.to_str().ok())
        .and_then(|s| {
            s.split(';')
                .find_map(|v| v.trim().strip_prefix("ct_oauth="))
        })
        .and_then(|s| s.split_once('.'));
    let (state, verifier) = cookie.ok_or_else(Error::unauthorized)?;
    if q.state.as_deref() != Some(state) {
        return Err(Error::unauthorized());
    }
    let http = client()?;
    let token: GoogleToken = http
        .post("https://oauth2.googleapis.com/token")
        .form(&[
            ("client_id", configured("GOOGLE_CLIENT_ID")?),
            ("client_secret", configured("GOOGLE_CLIENT_SECRET")?),
            (
                "redirect_uri",
                format!("{}/api/auth/google/callback", origin()),
            ),
            ("grant_type", "authorization_code".into()),
            ("code", code),
            ("code_verifier", verifier.into()),
        ])
        .send()
        .await
        .map_err(Error::internal)?
        .error_for_status()
        .map_err(|_| Error::unauthorized())?
        .json()
        .await
        .map_err(Error::internal)?;
    let profile: GoogleUser = http
        .get("https://openidconnect.googleapis.com/v1/userinfo")
        .bearer_auth(token.access_token)
        .send()
        .await
        .map_err(Error::internal)?
        .error_for_status()
        .map_err(|_| Error::unauthorized())?
        .json()
        .await
        .map_err(Error::internal)?;
    if !profile.email_verified {
        return Err(Error::bad("Verify your Google email before signing in."));
    }
    let secure = app.secure_cookie;
    let session = app
        .query(move |conn| {
            let tx = conn.transaction()?;
            let existing: Option<i64> = tx
                .query_row(
                    "SELECT author FROM google_accounts WHERE subject=?",
                    [&profile.sub],
                    |r| r.get(0),
                )
                .optional()?;
            let id = if let Some(id) = existing {
                id
            } else {
                let email = profile.email.to_lowercase();
                let name = profile
                    .name
                    .unwrap_or_else(|| email.split('@').next().unwrap_or("Author").to_owned());
                let added = tx.execute(
                    "INSERT OR IGNORE INTO authors(email,name,password_hash) VALUES(?,?,'google')",
                    params![email, name],
                )?;
                if added == 0 {
                    return Err(Error(
                        StatusCode::CONFLICT,
                        "This email already has an account. Sign in with your password.".into(),
                    ));
                }
                let id = tx.last_insert_rowid();
                tx.execute(
                    "INSERT INTO google_accounts(subject,author) VALUES(?,?)",
                    params![profile.sub, id],
                )?;
                id
            };
            let cookie = auth::start_session(&tx, id, secure)?;
            tx.commit()?;
            Ok(cookie)
        })
        .await?;
    let mut response = Redirect::to("/library").into_response();
    response.headers_mut().append(
        header::SET_COOKIE,
        HeaderValue::from_str(&session).map_err(Error::internal)?,
    );
    response.headers_mut().append(
        header::SET_COOKIE,
        HeaderValue::from_static(
            "ct_oauth=; HttpOnly; SameSite=Lax; Path=/api/auth/google; Max-Age=0",
        ),
    );
    Ok(response)
}
#[derive(Deserialize)]
pub struct Email {
    email: String,
}
pub async fn forgot(State(app): State<App>, Json(input): Json<Email>) -> Result<Json<Value>> {
    let key = configured("RESEND_API_KEY")?;
    let from = configured("CROSSTALES_FROM")?;
    let email = input.email.trim().to_lowercase();
    let target = email.clone();
    let token=app.query(move |conn| {
        let tx=conn.transaction()?;
        tx.execute("DELETE FROM password_resets WHERE expires <= CAST(strftime('%s','now') AS INTEGER)",[])?;
        let id:Option<i64>=tx.query_row("SELECT id FROM authors WHERE email=? AND NOT EXISTS(SELECT 1 FROM password_resets r WHERE r.author=authors.id AND r.expires>CAST(strftime('%s','now') AS INTEGER)+1740)",[target],|r|r.get(0)).optional()?;
        let Some(id)=id else{return Ok(None)};
        let token=Uuid::new_v4().simple().to_string();
        tx.execute("INSERT INTO password_resets VALUES(?,?,CAST(strftime('%s','now') AS INTEGER)+1800)",params![Sha256::digest(token.as_bytes()).to_vec(),id])?;
        tx.commit()?;Ok(Some(token))
    }).await?;
    if let Some(t) = token {
        let link = format!("{}/reset-password#{}", origin(), t);
        client()?.post("https://api.resend.com/emails").bearer_auth(key).json(&json!({"from":from,"to":[email],"subject":"Reset your CrosSTales password","text":format!("Open this link within 30 minutes to reset your password.\n\n{link}")})).send().await.map_err(Error::internal)?.error_for_status().map_err(Error::internal)?;
    }
    Ok(Json(json!({"ok":true})))
}
#[derive(Deserialize)]
pub struct Reset {
    token: String,
    password: String,
}
pub async fn reset(State(app): State<App>, Json(input): Json<Reset>) -> Result<Json<Value>> {
    if input.password.chars().count() < 8 || input.password.len() > 256 {
        return Err(Error::bad(
            "Use a password of 8 or more characters, up to 256 bytes.",
        ));
    }
    let permit = app
        .passwords
        .clone()
        .try_acquire_owned()
        .map_err(|_| Error(StatusCode::TOO_MANY_REQUESTS, "Try again shortly.".into()))?;
    app.query(move |conn| {
        let _permit=permit;
        let tx=conn.transaction()?;
        let id:i64=tx.query_row("SELECT author FROM password_resets WHERE token=? AND expires>CAST(strftime('%s','now') AS INTEGER)",[Sha256::digest(input.token.as_bytes()).to_vec()],|r|r.get(0)).optional()?.ok_or_else(||Error::bad("This reset link is invalid or expired."))?;
        let hash=Argon2::default().hash_password(input.password.as_bytes(),&SaltString::generate(&mut OsRng)).map_err(Error::internal)?.to_string();
        tx.execute("UPDATE authors SET password_hash=? WHERE id=?",params![hash,id])?;
        tx.execute("DELETE FROM sessions WHERE author=?",[id])?;
        tx.execute("DELETE FROM password_resets WHERE author=?",[id])?;
        tx.commit()?;Ok(Json(json!({"ok":true})))
    }).await
}

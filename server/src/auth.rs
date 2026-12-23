use super::*;
use argon2::{
    password_hash::{PasswordHash, PasswordHasher, PasswordVerifier, SaltString},
    Argon2,
};
use axum::{extract::State, http::HeaderMap};
use rand_core::OsRng;
use rusqlite::{params, OptionalExtension};
use serde::Deserialize;
use sha2::{Digest, Sha256};
use uuid::Uuid;

#[derive(Deserialize)]
pub struct Credentials {
    email: String,
    password: String,
    #[serde(default)]
    name: String,
}

fn token(headers: &HeaderMap) -> Option<Vec<u8>> {
    let cookie = headers.get(header::COOKIE)?.to_str().ok()?;
    let value = cookie
        .split(';')
        .find_map(|s| s.trim().strip_prefix("crosstales_session="))?;
    Some(Sha256::digest(value.as_bytes()).to_vec())
}

pub fn owner(conn: &Connection, headers: &HeaderMap) -> Result<i64> {
    let key = token(headers).ok_or_else(Error::unauthorized)?;
    conn.query_row("SELECT author FROM sessions WHERE token=? AND expires>CAST(strftime('%s','now') AS INTEGER)",
        [key], |r| r.get(0)).optional()?.ok_or_else(Error::unauthorized)
}

pub fn session_cookie(value: &str, age: usize, secure: bool) -> String {
    format!(
        "crosstales_session={value}; HttpOnly; SameSite=Lax; Path=/; Max-Age={age}{}",
        if secure { "; Secure" } else { "" }
    )
}

pub fn start_session(tx: &Connection, id: i64, secure: bool) -> Result<String> {
    let value = Uuid::new_v4().simple().to_string();
    let key = Sha256::digest(value.as_bytes()).to_vec();
    let age = 30 * 24 * 3600;
    tx.execute(
        "DELETE FROM sessions WHERE expires <= CAST(strftime('%s','now') AS INTEGER)",
        [],
    )?;
    tx.execute("INSERT INTO sessions(token,author,expires) VALUES(?,?,CAST(strftime('%s','now') AS INTEGER)+?)", params![key,id,age])?;
    Ok(session_cookie(&value, age, secure))
}

pub async fn session(State(app): State<App>, headers: HeaderMap) -> Result<Json<Value>> {
    app.query(move |db| {
        let id = owner(db, &headers)?;
        let mut user = db.query_row("SELECT name,email,EXISTS(SELECT 1 FROM onboarding WHERE author=authors.id),EXISTS(SELECT 1 FROM novels WHERE author=authors.id) FROM authors WHERE id=?", [id], |r|
            Ok(json!({"name": r.get::<_,String>(0)?, "email": r.get::<_,String>(1)?,"onboarded":r.get::<_,bool>(2)?, "hasNovels":r.get::<_,bool>(3)?})))?;
        user["edition"] = novels::editions::summary(db, id)?;
        user["accountPhoto"]=json!(db.query_row("SELECT photo FROM account_details WHERE author=?",[id],|r|r.get::<_,String>(0)).optional()?.unwrap_or_default());
        if user["onboarded"] == false {
            let draft:Option<(i64,i64,String)>=db.query_row("SELECT revision,step,answers FROM onboarding_drafts WHERE author=?",[id],|r|Ok((r.get(0)?,r.get(1)?,r.get(2)?))).optional()?;
            if let Some((revision,step,answers))=draft {
                user["onboardingDraft"]=json!({"revision":revision,"step":step,"answers":serde_json::from_str::<Value>(&answers).map_err(Error::internal)?});
            }
        }
        Ok(Json(user))
    }).await
}

pub async fn signup(State(app): State<App>, Json(input): Json<Credentials>) -> Result<Response> {
    authenticate(app, input, true).await
}
pub async fn signin(State(app): State<App>, Json(input): Json<Credentials>) -> Result<Response> {
    authenticate(app, input, false).await
}

async fn authenticate(app: App, input: Credentials, register: bool) -> Result<Response> {
    let email = input.email.trim().to_lowercase();
    let name = input.name.trim().to_owned();
    if email.len() > 254
        || email.contains(char::is_whitespace)
        || !email
            .split_once('@')
            .is_some_and(|(a, b)| !a.is_empty() && b.contains('.') && !b.contains('@'))
    {
        return Err(Error::bad("Enter a valid email address."));
    }
    if input.password.is_empty()
        || input.password.len() > 256
        || register && input.password.chars().count() < 8
    {
        return Err(Error::bad(
            "Use a password of at least 8 characters and at most 256 bytes.",
        ));
    }
    if register && (name.is_empty() || name.chars().count() > 80) {
        return Err(Error::bad("Enter a pen name of 1 to 80 characters."));
    }
    let permit = app.passwords.clone().try_acquire_owned().map_err(|_| {
        Error(
            StatusCode::TOO_MANY_REQUESTS,
            "The studio is busy. Please try again shortly.".into(),
        )
    })?;
    let secure = app.secure_cookie;
    app.query(move |conn| {
        let _permit = permit;
        let password = input.password.as_bytes();
        let hash = if register {
            Some(
                Argon2::default()
                    .hash_password(password, &SaltString::generate(&mut OsRng))
                    .map_err(Error::internal)?
                    .to_string(),
            )
        } else {
            None
        };
        let verified = if !register {
            let record = conn
                .query_row(
                    "SELECT id,name,password_hash FROM authors WHERE email=?",
                    [&email],
                    |r| {
                        Ok((
                            r.get::<_, i64>(0)?,
                            r.get::<_, String>(1)?,
                            r.get::<_, String>(2)?,
                        ))
                    },
                )
                .optional()?;
            let denied = || {
                Error(
                    StatusCode::UNAUTHORIZED,
                    "The email or password is incorrect.".into(),
                )
            };
            let (id, name, hash) = record.ok_or_else(denied)?;
            Argon2::default()
                .verify_password(password, &PasswordHash::new(&hash).map_err(|_| denied())?)
                .map_err(|_| denied())?;
            Some((id, name))
        } else {
            None
        };
        let tx = conn.transaction()?;
        let (id, name) = match verified {
            Some(record) => record,
            None => {
                let inserted = tx.execute(
                    "INSERT OR IGNORE INTO authors(email,name,password_hash) VALUES(?,?,?)",
                    params![email, name, hash],
                )?;
                if inserted == 0 {
                    return Err(Error(
                        StatusCode::CONFLICT,
                        "An account already uses this email.".into(),
                    ));
                }
                (tx.last_insert_rowid(), name)
            }
        };
        let cookie = start_session(&tx, id, secure)?;
        tx.commit()?;
        Ok((
            [(header::SET_COOKIE, cookie)],
            Json(json!({"name":name,"email":email})),
        )
            .into_response())
    })
    .await
}

#[derive(Deserialize)]
pub struct Security {
    action: String,
    #[serde(default)]
    current: String,
    #[serde(default)]
    password: String,
    #[serde(default)]
    confirm: String,
}

pub async fn security(
    State(app): State<App>,
    headers: HeaderMap,
    Json(input): Json<Security>,
) -> Result<Json<Value>> {
    let permit = app.passwords.clone().try_acquire_owned().map_err(|_| {
        Error(
            StatusCode::TOO_MANY_REQUESTS,
            "Please try again shortly.".into(),
        )
    })?;
    app.query(move|db|{
        let _permit=permit;
        let user=owner(db,&headers)?;
        let current=token(&headers).ok_or_else(Error::unauthorized)?;
        let action=input.action.as_str();
        // Verify before acquiring a write lock. Check the session again after acquiring it.
        if matches!(action,"password"|"request"|"delete"){
            let hash:String=db.query_row("SELECT password_hash FROM authors WHERE id=?",[user],|r|r.get(0))?;
            let wrong=||Error::bad("Check your current password.");
            if input.current.len()>256{return Err(wrong())}
            Argon2::default().verify_password(input.current.as_bytes(),&PasswordHash::new(&hash).map_err(|_|wrong())?).map_err(|_|wrong())?;
        }
        let new_hash=if action=="password"{
            if input.password.chars().count()<8 || input.password.len()>256 || input.password==input.current{
                return Err(Error::bad("Choose a different password of 8 characters or more (maximum 256 bytes)."))
            }
            Some(Argon2::default().hash_password(input.password.as_bytes(),&SaltString::generate(&mut OsRng)).map_err(Error::internal)?.to_string())
        }else{None};
        let tx=db.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
        if owner(&tx,&headers)?!=user{return Err(Error::unauthorized())}
        match action {
            "sessions"|"password"=>{
                if let Some(hash)=new_hash{
                    tx.execute("UPDATE authors SET password_hash=? WHERE id=?",params![hash,user])?;
                    tx.execute("DELETE FROM password_resets WHERE author=?",[user])?;
                }
                tx.execute("DELETE FROM sessions WHERE author=? AND token<>?",params![user,current])?;
            },
            "request"=>{
                tx.execute("INSERT INTO account_details(author,delete_after) VALUES(?,unixepoch()+604800) ON CONFLICT(author) DO UPDATE SET delete_after=excluded.delete_after WHERE delete_after IS NULL",[user])?;
            },
            "cancel"=>{tx.execute("UPDATE account_details SET delete_after=NULL WHERE author=?",[user])?;},
            "delete"=>{
                if input.confirm!="DELETE" || !tx.query_row("SELECT EXISTS(SELECT 1 FROM account_details WHERE author=? AND delete_after<=unixepoch())",[user],|r|r.get::<_,bool>(0))? {
                    return Err(Error::bad("Wait seven days and confirm deletion."))
                }
                if novels::editions::plan(&tx,user)?!="wanderer"{return Err(Error::bad("Resolve your paid edition before closing this account."))}
                tx.execute("DELETE FROM password_resets WHERE author=?",[user])?;
                tx.execute("DELETE FROM google_accounts WHERE author=?",[user])?;
                tx.execute("DELETE FROM onboarding WHERE author=?",[user])?;
                tx.execute("DELETE FROM authors WHERE id=?",[user])?;
            },
            _=>return Err(Error::bad("Unknown security action."))
        };
        tx.commit()?;
        Ok(Json(json!({"ok":true})))
    }).await
}

pub async fn signout(State(app): State<App>, headers: HeaderMap) -> Result<Response> {
    let secure = app.secure_cookie;
    app.query(move |conn| {
        if let Some(key) = token(&headers) {
            conn.execute("DELETE FROM sessions WHERE token=?", [key])?;
        }
        Ok((
            [(header::SET_COOKIE, session_cookie("", 0, secure))],
            Json(json!({"ok":true})),
        )
            .into_response())
    })
    .await
}

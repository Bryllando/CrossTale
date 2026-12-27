//! Author preferences are merged in a transaction so independent controls can
//! save without overwriting each other or another tab's manuscript data.
use super::*;
use axum::{extract::State, http::HeaderMap};
use rusqlite::{params, OptionalExtension};

pub fn winter_free() -> bool {
    let day = jiff::Timestamp::now()
        .to_zoned(jiff::tz::TimeZone::UTC)
        .date();
    day.month() == 12 || (day.month() == 1 && day.day() <= 6)
}
pub fn theme_allowed(tier: &str, name: &str) -> bool {
    match name {
        "parchment" | "dark" => true,
        "mulled" | "evergreen" => tier != "wanderer" || winter_free(),
        "imperial" => tier == "legend",
        "ivory" | "midnight" | "forest" | "rosewater" | "lavender" | "rosewood" | "ember" => {
            tier != "wanderer"
        }
        _ => false,
    }
}
pub fn premium_desk(desk: &Value) -> bool {
    desk["ink"] == true || desk.get("style").is_some_and(|s| s != "Clean cards")
}
pub fn validate_desk(desk: &Value, tier: &str) -> Result<()> {
    if desk.get("ink").is_some_and(|v| !v.is_boolean())
        || desk.get("style").is_some_and(|v| {
            !matches!(
                v.as_str(),
                Some("Clean cards" | "Ink & wax" | "Writer’s notebook" | "Writer’s desk")
            )
        })
    {
        return Err(Error::bad("Choose a listed desk style."));
    }
    if premium_desk(desk) {
        editions::paid(tier)?;
    }
    Ok(())
}
pub fn get(db: &Connection, author: i64) -> Result<Value> {
    let raw: Option<String> = db
        .query_row(
            "SELECT options FROM studio_preferences WHERE author=?",
            [author],
            |r| r.get(0),
        )
        .optional()?;
    match raw {
        Some(raw) => serde_json::from_str(&raw).map_err(Error::internal),
        None => Ok(json!({})),
    }
}
pub fn effective(db: &Connection, author: i64, tier: &str) -> Result<Value> {
    let mut prefs = get(db, author)?;
    let options = prefs.as_object_mut().unwrap();
    if tier == "wanderer" {
        options.remove("background");
    }
    for slot in ["dayTheme", "nightTheme"] {
        if options.get(slot).is_some_and(|v| !theme_allowed(tier, v.as_str().unwrap_or(""))) {
            options.remove(slot);
        }
    }
    let ink: Option<bool> = db
        .query_row(
            "SELECT json_extract(settings,'$.ink') FROM desks WHERE author=?",
            [author],
            |r| r.get(0),
        )
        .optional()?
        .flatten();
    prefs["ink"] = json!(tier != "wanderer" && ink.unwrap_or_default());
    Ok(prefs)
}

fn valid_option(key: &str, v: &Value) -> bool {
    let range = |lo, hi| v.as_i64().is_some_and(|n| (lo..=hi).contains(&n));
    match key {
        "scrollbars" | "collapse" | "tracking" | "pill" | "detectPaste" | "acrossChapters"
        | "subtractRemoved" | "hideShort" | "autoPause" | "autoEnd" | "tips" | "chime"
        | "promotions" | "reminders" | "follow" => v.is_boolean(),
        "pauseAfter" => range(30, 300),
        "endAfter" => range(60, 900),
        "dim" => range(0, 90),
        "blur" => range(0, 24),
        "position" => matches!(
            v.as_str(),
            Some(
                "top left" | "top center" | "top right" | "center left" | "center"
                    | "center right" | "bottom left" | "bottom center" | "bottom right"
            )
        ),
        "navigation" => matches!(v.as_str(), Some("sidebar" | "top" | "tabs")),
        "designer" => matches!(v.as_str(), Some("classic" | "menu" | "studio")),
        "effects" => matches!(v.as_str(), Some("full" | "subtle" | "off")),
        "tourDone" | "tourQueue" => v.as_array().is_some_and(|a| {
            a.len() <= 32
                && a.iter().all(|t| {
                    t.as_str().is_some_and(|s| {
                        s.len() <= 64 && s.bytes().all(|c| c.is_ascii_lowercase() || c == b'-')
                    })
                })
        }),
        "reminderDay" => v.as_str().is_some_and(|s| s.len() <= 24),
        "background" => v.as_str().is_some_and(|s| {
            s.is_empty()
                || s.len() <= 262144
                    && s.strip_prefix("data:image/webp;base64,UklGR")
                        .is_some_and(|b| {
                            b.len() > 15
                                && b.bytes().all(|c| {
                                    c.is_ascii_alphanumeric() || matches!(c, b'+' | b'/' | b'=')
                                })
                        })
        }),
        _ => false,
    }
}

pub async fn save(
    State(app): State<App>,
    headers: HeaderMap,
    Json(input): Json<Value>,
) -> Result<Json<Value>> {
    app.query(move|db|{
        let tx=db.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
        let author=auth::owner(&tx,&headers)?;
        let tier=editions::plan(&tx,author)?;
        let mut options=get(&tx,author)?;
        let patch=input.as_object().ok_or_else(||Error::bad("Invalid preference changes."))?;
        for (key,value) in patch {
            match key.as_str(){
                "theme"=>{
                    let mut style=editions::summary(&tx,author)?["style"].take();
                    style["theme"]=value.clone();
                    if !editions::allowed_style(&tier,&style){
                        return Err(Error(StatusCode::FORBIDDEN,"This look needs a different edition.".into()));
                    }
                    tx.execute("INSERT INTO bookplates VALUES(?,?) ON CONFLICT(author) DO UPDATE SET preferences=excluded.preferences",params![author,style.to_string()])?;
                }
                "dayTheme"|"nightTheme"=>{
                    if !theme_allowed(&tier,value.as_str().unwrap_or("")){
                        return Err(Error(StatusCode::FORBIDDEN,"This look needs a different edition.".into()));
                    }
                    options[key]=value.clone();
                }
                "ink"|"style"=>{
                    validate_desk(&input,&tier)?;
                    let mut change=json!({});
                    change[key]=value.clone();
                    tx.execute("INSERT INTO desks(author,settings) VALUES(?,?) ON CONFLICT(author) DO UPDATE SET settings=json_patch(desks.settings,excluded.settings)",params![author,change.to_string()])?;
                }
                _=>{
                    if !valid_option(key,value) {return Err(Error::bad("Check your preference values."));}
                    if key=="background" && value!="" { editions::paid(&tier)?; }
                    options[key]=value.clone();
                }
            }
        }
        tx.execute("INSERT INTO studio_preferences VALUES(?,?) ON CONFLICT(author) DO UPDATE SET options=excluded.options",params![author,options.to_string()])?;
        let updated=editions::summary(&tx,author)?;
        tx.commit()?;
        Ok(Json(updated))
    }).await
}

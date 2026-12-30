use super::*;
use axum::{
    extract::{Path, State},
    http::HeaderMap,
};
use rusqlite::params;
use serde::Deserialize;
use uuid::Uuid;

fn kind_ok(kind: &str) -> Result<()> {
    match kind {
        "designs" | "notes" | "author" | "goals" | "words" => Ok(()),
        _ => Err(Error::bad("Unknown studio collection.")),
    }
}

pub async fn list(
    State(app): State<App>,
    headers: HeaderMap,
    Path(kind): Path<String>,
) -> Result<Json<Value>> {
    kind_ok(&kind)?;
    app.query(move |db| {
        let user = auth::owner(db, &headers)?;
        let mut stmt = db.prepare("SELECT item_id,revision,content FROM studio_items WHERE author=? AND kind=? ORDER BY rowid DESC")?;
        let mut rows = stmt.query(params![user,kind])?;
        let mut items = Vec::new();
        while let Some(row) = rows.next()? {
            let mut value: Value = serde_json::from_str(&row.get::<_, String>(2)?).map_err(Error::internal)?;
            value["id"] = json!(row.get::<_,String>(0)?);
            value["revision"] = json!(row.get::<_,i64>(1)?);
            items.push(value);
        }
        Ok(Json(Value::Array(items)))
    }).await
}

#[derive(Deserialize)]
pub struct Change {
    id: String,
    revision: i64,
    #[serde(flatten)]
    item: serde_json::Map<String, Value>,
}

pub async fn save(
    State(app): State<App>,
    headers: HeaderMap,
    Path(kind): Path<String>,
    Json(change): Json<Change>,
) -> Result<Json<Value>> {
    kind_ok(&kind)?;
    let Change { id, revision, item } = change;
    let mut item = Value::Object(item);
    let short = |key: &str, limit: usize| {
        item[key]
            .as_str()
            .is_some_and(|s| s.chars().count() <= limit)
    };
    let named =
        |key: &str| short(key, 240) && !item[key].as_str().unwrap_or_default().trim().is_empty();
    let valid = match kind.as_str() {
        "author" => {
            id == "profile"
                && short("penName", 40)
                && short("bio", 500)
                && item["photo"]
                    .as_str()
                    .is_some_and(|s| s.is_empty() || s.starts_with("data:image/webp;base64,"))
        }
        "notes" => named("title") && short("body", 100000) && short("status", 30),
        "words" => named("word") && short("meaning", 500),
        // Daily and monthly word targets live with the desk settings instead.
        "goals" => {
            let day = |key: &str| {
                item[key].as_str().is_some_and(|s| s.parse::<jiff::civil::Date>().is_ok())
            };
            let for_novel = match item["type"].as_str() {
                Some("daily_time" | "weekly_words" | "weekly_sessions") => Some(false),
                Some("novel_words" | "chapter_count") => Some(true),
                _ => None,
            };
            for_novel.is_some_and(|b| b != (item["novel"] == ""))
                && item["target"].as_u64().is_some_and(|n| (1..=10_000_000).contains(&n))
                && item["start"].as_u64().is_some()
                && day("created")
                && (item["deadline"] == "" || day("deadline"))
                && short("notes", 2000)
        }
        _ => {
            named("title")
                && named("byline")
                && short("font", 80)
                && short("size", 32)
                && short("dedication", 5000)
                && ["width", "height"]
                    .iter()
                    .all(|k| item[*k].as_f64().is_some_and(|v| (2.0..=24.0).contains(&v)))
                && item["chapters"].as_array().is_some_and(|ids| {
                    let mut seen = std::collections::HashSet::new();
                    !ids.is_empty()
                        && ids.iter().all(|v| {
                            v.as_str()
                                .is_some_and(|s| Uuid::parse_str(s).is_ok() && seen.insert(s))
                        })
                })
        }
    };
    if !valid || revision < 0 || (kind != "author" && Uuid::parse_str(&id).is_err()) {
        return Err(Error::bad("Check the fields and try again."));
    }
    let raw = serde_json::to_string(&item).map_err(Error::internal)?;
    if raw.len() > 524288 {
        return Err(Error::bad("This item exceeds 512 KB."));
    }
    app.query(move |db| {
        let user = auth::owner(db, &headers)?;
        let tx = db.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
        if kind == "author" {
            profile::validate_card(&tx, user, &item)?;
        }
        if kind == "designs" {
            if item["illuminated"] == true {
                let tier = crate::novels::editions::plan(&tx, user)?;
                crate::novels::editions::paid(&tier)?;
            }
        }
        if kind == "designs" || (kind == "goals" && item["novel"] != "") {
            let source = item["novel"].as_str().unwrap_or_default();
            let exists: bool = tx.query_row("SELECT EXISTS(SELECT 1 FROM novels WHERE author=? AND id=?)",
                params![user,source], |row| row.get(0))?;
            if !exists { return Err(Error::missing()); }
        }
        let changed = if revision == 0 {
            tx.execute("INSERT INTO studio_items(author,kind,item_id,revision,content) VALUES (?,?,?,1,?) ON CONFLICT DO NOTHING",
                params![user,kind,id,raw])?
        } else {
            tx.execute("UPDATE studio_items SET revision=revision+1,content=? WHERE author=? AND kind=? AND item_id=? AND revision=?",
                params![raw,user,kind,id,revision])?
        };
        if changed == 0 { return Err(Error::conflict()); }
        tx.commit()?;
        item["revision"] = json!(revision+1);
        item["id"] = json!(id);
        Ok(Json(item))
    }).await
}

pub async fn remove(
    State(app): State<App>,
    headers: HeaderMap,
    Path((kind, id, rev)): Path<(String, Uuid, i64)>,
) -> Result<Json<Value>> {
    kind_ok(&kind)?;
    app.query(move |db| {
        let user = auth::owner(db, &headers)?;
        if db.execute(
            "DELETE FROM studio_items WHERE author=? AND kind=? AND item_id=? AND revision=?",
            params![user, kind, id.to_string(), rev],
        )? == 0
        {
            return Err(Error::conflict());
        }
        Ok(Json(json!({"ok":true})))
    })
    .await
}

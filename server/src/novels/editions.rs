use super::*;
use std::sync::OnceLock;

pub fn catalog() -> &'static Value {
    static DATA: OnceLock<Value> = OnceLock::new();
    DATA.get_or_init(|| {
        serde_json::from_str(include_str!("../../../src/editions/plans.json"))
            .expect("edition catalog")
    })
}

pub fn plan(db: &Connection, author: i64) -> Result<String> {
    Ok(db.query_row("SELECT plan FROM editions WHERE author=? AND source=? AND (until IS NULL OR until>unixepoch())",
        params![author,billing::mode()], |r|r.get(0)).optional()?.unwrap_or_else(||"wanderer".into()))
}
fn forbidden(message: &str) -> Error {
    Error(StatusCode::FORBIDDEN, message.into())
}
pub(crate) fn paid(plan: &str) -> Result<()> {
    if plan == "wanderer" {
        return Err(forbidden("This tool is part of Storyteller and Legend."));
    }
    Ok(())
}
pub(crate) fn allowed_style(tier: &str, style: &Value) -> bool {
    let permits = |key: &str, common: &[&str], pro: &[&str], legend: &[&str]| {
        let Some(s) = style[key].as_str() else {
            return false;
        };
        common.contains(&s)
            || (tier != "wanderer" && pro.contains(&s))
            || (tier == "legend" && legend.contains(&s))
    };
    permits("frame", &["plain"], &["laurel", "braid"], &["royal"])
        && permits("banner", &["valley"], &["towers", "night"], &["dragon"])
        && permits(
            "title",
            &["Author"],
            &["Storykeeper", "Cartographer"],
            &["Keeper of Legends"],
        )
        && preferences::theme_allowed(tier, style["theme"].as_str().unwrap_or(""))
}
pub fn summary(db: &Connection, author: i64) -> Result<Value> {
    let tier = plan(db, author)?;
    let mut style: Value = db
        .query_row(
            "SELECT preferences FROM bookplates WHERE author=?",
            [author],
            |r| r.get::<_, String>(0),
        )
        .optional()?
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or(Value::Null);
    if style.is_object() && !preferences::theme_allowed(&tier, style["theme"].as_str().unwrap_or("")) {
        style["theme"] = json!("parchment");
    }
    if !allowed_style(&tier, &style) {
        style = json!({"frame":"plain","banner":"valley","title":"Author","theme":"parchment"});
    }
    let until = db
        .query_row(
            "SELECT until FROM editions WHERE author=? AND source=? AND until>unixepoch()",
            params![author, billing::mode()],
            |r| r.get::<_, i64>(0),
        )
        .optional()?;
    let prefs = preferences::effective(db, author, &tier)?;
    Ok(json!({"plan":tier,"style":style,"mode":billing::mode(),"until":until,
        "preferences":prefs, "winterFree":preferences::winter_free()}))
}

pub async fn style(
    State(app): State<App>,
    headers: HeaderMap,
    Json(input): Json<Value>,
) -> Result<Json<Value>> {
    app.query(move|db|{
        let author=owner(db,&headers)?;
        if input.to_string().len()>512 || !allowed_style(&plan(db,author)?,&input) {
            return Err(forbidden("Choose a style available in your edition."))
        }
        db.execute("INSERT INTO bookplates VALUES(?,?) ON CONFLICT(author) DO UPDATE SET preferences=excluded.preferences",params![author,input.to_string()])?;
        Ok(Json(summary(db,author)?))
    }).await
}

// Legacy loose pins open as one board. Trashed boards do not use a slot.
fn boards(pins: &[Pin]) -> usize {
    let mut legacy = false;
    let mut total = 0;
    for pin in pins {
        if !pin.color.starts_with("crosstales:board:") {
            legacy = true;
            continue;
        }
        #[derive(Deserialize)]
        struct Meta {
            deleted: Option<i64>,
        }
        if !serde_json::from_str::<Meta>(&pin.text)
            .ok()
            .and_then(|m| m.deleted)
            .is_some_and(|n| n > 0)
        {
            total += 1;
        }
    }
    total + usize::from(legacy)
}
fn shelf(db: &Connection, user: i64) -> Result<Vec<Value>> {
    let mut stmt=db.prepare("SELECT id,title,length(CAST(document AS BLOB)),json_array_length(document,'$.chapters'),json_array_length(document,'$.characters'),json_extract(document,'$.pins'),
         (SELECT count(*) FROM json_each(document,'$.chapters') AS c
          WHERE json_extract(c.value,'$.status') IN ('Final','Complete')),json_array_length(document,'$.notes'),json_array_length(document,'$.links')
         FROM novels WHERE author=? ORDER BY changed DESC,rowid DESC")?;
    let mut rows = stmt.query([user])?;
    let mut books = vec![];
    while let Some(row) = rows.next()? {
        let pins =
            serde_json::from_str::<Vec<Pin>>(&row.get::<_, String>(5)?).map_err(Error::internal)?;
        books.push(json!({"id":row.get::<_,String>(0)?,"title":row.get::<_,String>(1)?,"bytes":row.get::<_,usize>(2)?,
            "chapters":row.get::<_,usize>(3)?,"characters":row.get::<_,usize>(4)?,"boards":boards(&pins),"final":row.get::<_,usize>(6)?,"notes":row.get::<_,usize>(7)?,"links":row.get::<_,usize>(8)?}));
    }
    Ok(books)
}
pub async fn usage(State(app): State<App>, headers: HeaderMap) -> Result<Json<Value>> {
    app.query(move |db| {
        let user = owner(db, &headers)?;
        Ok(Json(
            json!({"edition":summary(db,user)?,"books":shelf(db,user)?,"maxBytes":12*1024*1024}),
        ))
    })
    .await
}

// Called inside the same immediate transaction as the write. Over-limit
// books can still be opened, edited, exported and reduced after a downgrade.
pub(super) fn check(
    db: &Connection,
    user: i64,
    next: &Novel,
    old: Option<&Novel>,
) -> Result<String> {
    let tier = plan(db, user)?;
    let limits = &catalog()[&tier];
    let limit = |key: &str| {
        limits[key]
            .as_u64()
            .map(|n| n as usize)
            .unwrap_or(usize::MAX)
    };
    if old.is_none()
        && db.query_row("SELECT count(*) FROM novels WHERE author=?", [user], |r| {
            r.get::<_, usize>(0)
        })? >= limit("novels")
    {
        return Err(forbidden(
            "Novel limit reached. Open Usage & plan to compare editions.",
        ));
    }
    if next.characters.len() > limit("characters").max(old.map_or(0, |n| n.characters.len())) {
        return Err(forbidden(
            "Character limit reached for this novel. Open Usage & plan to compare editions.",
        ));
    }
    if tier != "legend" && !next.pins.is_empty() {
        let prev = old.map_or(0, |n| boards(&n.pins));
        let new = boards(&next.pins);
        if new > prev {
            let total = shelf(db, user)?
                .iter()
                .map(|b| b["boards"].as_u64().unwrap_or(0) as usize)
                .sum::<usize>();
            if total + new - prev > limit("boards") {
                return Err(forbidden(
                    "Moodboard limit reached. Free a board slot or choose another edition.",
                ));
            }
        }
    }
    Ok(tier)
}

// Preserve the first pre-edit text of each UTC day outside the manuscript.
// Manual Versions remain independent of the rolling history.
pub(super) fn archive(
    db: &Connection,
    id: &str,
    old: &Novel,
    next: &Novel,
    tier: &str,
) -> Result<()> {
    let prior: HashMap<_, _> = old.chapters.iter().map(|c| (c.id, c)).collect();
    for c in &next.chapters {
        if let Some(before) = prior.get(&c.id) {
            if before.body != c.body && !before.body.is_empty() {
                db.execute("INSERT OR IGNORE INTO daily_drafts(novel,chapter,day,body) VALUES(?,?,date('now'),?)",params![id,c.id.to_string(),before.body])?;
            }
        }
    }
    db.execute("DELETE FROM daily_drafts WHERE novel=? AND (day<=date('now',?,'floor') OR chapter NOT IN (SELECT json_extract(value,'$.id') FROM json_each(?)))",
        params![id,format!("-{}",catalog()[tier]["history"].as_str().unwrap()),json!(next.all_chapters().map(|c|json!({"id":c.id})).collect::<Vec<_>>()).to_string()])?;
    Ok(())
}
fn owned(db: &Connection, user: i64, id: &str) -> Result<()> {
    db.query_row(
        "SELECT 1 FROM novels WHERE author=? AND id=?",
        params![user, id],
        |_| Ok(()),
    )
    .optional()?
    .ok_or_else(Error::missing)
}
pub async fn drafts(
    State(app): State<App>,
    headers: HeaderMap,
    Path((id, chapter)): Path<(String, String)>,
) -> Result<Json<Value>> {
    app.query(move|db|{
        let user=owner(db,&headers)?;owned(db,user,&id)?;
        let tier=plan(db,user)?;
        let mut stmt=db.prepare("SELECT day,body FROM daily_drafts WHERE novel=? AND chapter=? AND day>date('now',?,'floor') ORDER BY day DESC")?;
        let items=stmt.query_map(params![id,chapter,format!("-{}",catalog()[&tier]["history"].as_str().unwrap())],|r|Ok(json!({"date":r.get::<_,String>(0)?,"body":r.get::<_,String>(1)?})))?.collect::<rusqlite::Result<Vec<_>>>()?;
        Ok(Json(json!(items)))
    }).await
}

fn read_map(db: &Connection, id: &str) -> Result<Value> {
    Ok(db.query_row("SELECT revision,content FROM story_maps WHERE novel=?",[id],|r|Ok((r.get::<_,i64>(0)?,r.get::<_,String>(1)?))).optional()?
        .map(|(revision,data)|json!({"revision":revision,"items":serde_json::from_str::<Value>(&data).unwrap_or_default()}))
        .unwrap_or_else(||json!({"revision":0,"items":[]})))
}
pub async fn maps(
    State(app): State<App>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> Result<Json<Value>> {
    app.query(move |db| {
        let user = owner(db, &headers)?;
        owned(db, user, &id)?;
        paid(&plan(db, user)?)?;
        Ok(Json(read_map(db, &id)?))
    })
    .await
}

#[derive(Serialize, Deserialize)]
struct Entry {
    id: Uuid,
    kind: String,
    title: String,
    description: String,
    chapter: String,
    date: String,
    x: f64,
    y: f64,
}
#[derive(Deserialize)]
pub struct MapEdit {
    revision: i64,
    items: Vec<Entry>,
}
pub async fn save_maps(
    State(app): State<App>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(change): Json<MapEdit>,
) -> Result<Json<Value>> {
    app.query(move|db|{
        let tx=db.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
        let user=owner(&tx,&headers)?;owned(&tx,user,&id)?;paid(&plan(&tx,user)?)?;
        let mut ids=HashSet::new();
        if change.items.len()>5000 || change.items.iter().any(|e| !ids.insert(e.id)||!matches!(e.kind.as_str(),"event"|"place")||e.title.trim().is_empty()||e.title.len()>320||e.description.len()>12000||e.chapter.len()>64||e.date.len()>120||!(0.0..=100.0).contains(&e.x)||!(0.0..=100.0).contains(&e.y)) {
            return Err(Error::bad("Check the entries and map positions."))
        }
        if read_map(&tx,&id)?["revision"]!=change.revision {return Err(Error::conflict())}
        let revision=change.revision+1;
        tx.execute("INSERT INTO story_maps VALUES(?,?,?) ON CONFLICT(novel) DO UPDATE SET revision=excluded.revision,content=excluded.content",
          params![id,revision,serde_json::to_string(&change.items).map_err(Error::internal)?])?;
        tx.commit()?;
        Ok(Json(json!({"revision":revision})))
    }).await
}

pub async fn insights(
    State(app): State<App>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> Result<Json<Value>> {
    app.query(move |db| {
        let user = owner(db, &headers)?;
        paid(&plan(db, user)?)?;
        let raw = db
            .query_row(
                "SELECT document FROM novels WHERE id=? AND author=?",
                params![id, user],
                |r| r.get::<_, String>(0),
            )
            .optional()?
            .ok_or_else(Error::missing)?;
        let doc: Novel = serde_json::from_str(&raw).map_err(Error::internal)?;
        let mut pov = std::collections::BTreeMap::<String, usize>::new();
        let mut chapters = vec![];
        for c in &doc.chapters {
            let count = c.body.split_whitespace().count();
            chapters.push(json!({"title":c.title,"words":count}));
            for scene in c.scenes.iter().flatten() {
                let key = scene.pov.as_deref().unwrap_or("").trim();
                *pov.entry(if key.is_empty() {
                    "Unassigned".into()
                } else {
                    key.into()
                })
                .or_default() += scene.body.split_whitespace().count();
            }
        }
        Ok(Json(json!({"chapters":chapters,"pov":pov})))
    })
    .await
}

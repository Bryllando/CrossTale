use super::auth::owner;
use super::*;
use axum::{
    extract::{Path, Query, State},
    http::HeaderMap,
};
use rusqlite::{params, OptionalExtension};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use uuid::Uuid;

mod desk;
pub mod recovery;
pub mod editions;
pub mod sharing;
pub use desk::{home, layout, pause, sessions};

#[derive(Serialize, Deserialize)]
struct Scene {
    id: Uuid,
    title: String,
    body: String,
    status: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    summary: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    location: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pov: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    purpose: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    conflict: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    outcome: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    notes: Option<String>,
}

#[derive(Serialize, Deserialize)]
#[serde(untagged)]
enum Snapshot {
    Text(String),
    Scenes(Vec<Scene>),
}

#[derive(Serialize, Deserialize)]
struct Chapter {
    id: Uuid,
    title: String,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    description: String,
    body: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    scenes: Option<Vec<Scene>>,
    volume: String,
    status: String,
    #[serde(default)]
    history: Vec<Snapshot>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    parent: Option<Uuid>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    interlude: Option<Side>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    edited: Option<i64>,
}
#[derive(Serialize, Deserialize)]
struct DeletedChapter {
    index: usize,
    chapter: Chapter,
}
#[derive(Serialize, Deserialize)]
struct DeletedBatch {
    deleted: u64,
    items: Vec<DeletedChapter>,
}
/// Which side of its parent chapter an interlude is read on.
#[derive(Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
enum Side {
    Before,
    After,
}
#[derive(Serialize, Deserialize)]
struct Volume {
    title: String,
    number: u16,
}
#[derive(Serialize, Deserialize)]
struct Character {
    id: Uuid,
    name: String,
    role: String,
    bio: String,
}
#[derive(Serialize, Deserialize)]
struct Link {
    id: Uuid,
    from: Uuid,
    to: Uuid,
    label: String,
}
#[derive(Serialize, Deserialize)]
struct Note {
    id: Uuid,
    title: String,
    body: String,
    category: String,
    pinned: bool,
}
#[derive(Serialize, Deserialize)]
struct Pin {
    id: Uuid,
    text: String,
    x: u16,
    y: u16,
    color: String,
}
#[derive(Serialize, Deserialize)]
struct Design {
    author: String,
    theme: String,
    dedication: String,
}
#[derive(Serialize, Deserialize)]
pub struct Novel {
    title: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    cover: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    created: Option<i64>,
    synopsis: String,
    genre: String,
    chapters: Vec<Chapter>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    trash: Vec<DeletedBatch>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    volumes: Vec<Volume>,
    characters: Vec<Character>,
    links: Vec<Link>,
    notes: Vec<Note>,
    pins: Vec<Pin>,
    design: Design,
}
impl Novel {
    fn all_chapters(&self) -> impl Iterator<Item = &Chapter> {
        self.chapters.iter().chain(
            self.trash
                .iter()
                .flat_map(|batch| batch.items.iter().map(|item| &item.chapter)),
        )
    }
}
#[derive(Deserialize)]
pub struct Change {
    revision: i64,
    document: Novel,
    activity: Option<desk::Activity>,
}
#[derive(Deserialize)]
pub struct Version {
    revision: i64,
}

fn named(s: &str) -> bool {
    !s.trim().is_empty() && s.chars().count() <= 240
}
fn valid_scenes(scenes: &[Scene], ids: &mut HashSet<Uuid>) -> bool {
    scenes.iter().all(|s| {
        ids.insert(s.id)
            && named(&s.title)
            && matches!(
                s.status.as_str(),
                "Draft" | "In Progress" | "Done" | "Needs Revision"
            )
            // A character may have been deleted since this scene was written.
            && s.pov.as_deref().is_none_or(|v| v.is_empty() || Uuid::parse_str(v).is_ok())
            && [&s.summary, &s.location, &s.purpose, &s.conflict, &s.outcome, &s.notes]
                .into_iter()
                .flatten()
                .all(|v| v.chars().count() <= 500)
    })
}

fn valid_chapter(c: &Chapter, ids: &mut HashSet<Uuid>) -> bool {
    named(&c.title)
        && c.description.chars().count() <= 150
        && c.history.len() <= 10
        && c.history.iter().all(|snapshot| match snapshot {
            Snapshot::Text(_) => true,
            // Each version can reuse scene IDs from the live manuscript.
            Snapshot::Scenes(scenes) => valid_scenes(scenes, &mut HashSet::new()),
        })
        && c.scenes.as_ref().is_none_or(|scenes| {
            valid_scenes(scenes, ids)
                && c.body
                    == scenes
                        .iter()
                        .map(|s| s.body.as_str())
                        .collect::<Vec<_>>()
                        .join("\n\n")
        })
}

/// Chapters nest three levels deep, and nothing nests under an interlude.
fn well_nested<'a>(chapters: impl Iterator<Item = &'a Chapter>, allow_missing: bool) -> bool {
    let by_id: HashMap<_, _> = chapters.map(|c| (c.id, c)).collect();
    by_id.values().all(|c| {
        let mut parent = c.parent;
        for _ in 0..2 {
            match parent.map(|id| by_id.get(&id)) {
                None => break,
                Some(None) if allow_missing => return true,
                Some(Some(p)) if p.interlude.is_none() => parent = p.parent,
                Some(_) => return false,
            }
        }
        parent.is_none() && (c.interlude.is_none() || c.parent.is_some())
    })
}
fn validate(n: &Novel) -> Result<()> {
    let mut titles = HashSet::new();
    if !well_nested(n.chapters.iter(), false)
        // A deleted chapter's parent may be live, in another batch or gone.
        || n.trash.iter().any(|batch| {
            let mut indices = HashSet::new();
            batch.items.is_empty()
                || batch.items.iter().any(|item| !indices.insert(item.index))
                || !well_nested(batch.items.iter().map(|item| &item.chapter), true)
        })
        || n.volumes.iter().any(|v| {
            v.number == 0 || !named(&v.title) || !titles.insert(v.title.as_str())
        })
    {
        return Err(Error::bad(
            "Check your volumes and how your chapters are nested before saving.",
        ));
    }
    let cast: HashSet<_> = n.characters.iter().map(|c| c.id).collect();
    let mut ids = HashSet::new();
    let unique = n
        .all_chapters()
        .map(|v| v.id)
        .chain(n.characters.iter().map(|v| v.id))
        .chain(n.links.iter().map(|v| v.id))
        .chain(n.notes.iter().map(|v| v.id))
        .chain(n.pins.iter().map(|v| v.id))
        .all(|id| ids.insert(id));
    if !named(&n.title)
        || n.cover.as_ref().is_some_and(|cover| {
            cover.len() > 65_536 || !cover.starts_with("data:image/webp;base64,")
        })
        || !unique
        || n.all_chapters().any(|c| !valid_chapter(c, &mut ids))
        || n.characters.iter().any(|c| !named(&c.name))
        || n.notes.iter().any(|v| !named(&v.title))
        || n.links.iter().any(|l| {
            l.from == l.to || !cast.contains(&l.from) || !cast.contains(&l.to) || !named(&l.label)
        })
        || n.pins.iter().any(|p| p.x > 100 || p.y > 100)
    {
        return Err(Error::bad(
            "Check your titles, scenes, names, and character connections before saving.",
        ));
    }
    Ok(())
}
const NOW: &str = "strftime('%s','now')";

#[derive(Deserialize)]
pub struct Welcome {
    name: String,
    experience: String,
    focus: String,
    document: Novel,
    #[serde(default)]
    answers: Option<Preferences>,
    revision: Option<i64>,
}

#[derive(Serialize, Deserialize)]
struct Preferences {
    writer: String,
    method: String,
    stages: Vec<String>,
    genres: Vec<String>,
    needs: Vec<String>,
    discovery: String,
}

impl Preferences {
    fn validate(&self) -> Result<()> {
        fn single(value: &str, allowed: &[&str]) -> bool {
            value.is_empty() || allowed.contains(&value)
        }
        fn pair(items: &[String]) -> bool {
            items.len() <= 2
                && (items.len() != 2 || items[0] != items[1])
                && items.iter().all(|s| !s.trim().is_empty())
        }
        let genres = [
            "Fantasy",
            "Sci-Fi",
            "Romance",
            "Thriller",
            "Literary",
            "Horror",
            "Historical",
            "Children/YA",
        ];
        let other: Vec<_> = self
            .genres
            .iter()
            .filter(|g| !genres.contains(&g.as_str()))
            .collect();
        if !single(
            &self.writer,
            &["Beginner", "Hobbyist", "Professional", "Student"],
        ) || !single(&self.method, &["Plotter", "Pantser", "Plantser"])
            || !single(
                &self.discovery,
                &[
                    "Google Search",
                    "Social Media",
                    "Friend/Colleague",
                    "Writer Community",
                    "YouTube",
                    "Podcast",
                    "Blog/Article",
                    "Advertisement",
                    "Other",
                ],
            )
            || !pair(&self.stages)
            || self.stages.iter().any(|s| {
                !["New Idea", "Writing", "Editing", "Just Exploring"].contains(&s.as_str())
            })
            || !pair(&self.needs)
            || self.needs.iter().any(|s| {
                !["Characters", "Organization", "Writing", "Importing"].contains(&s.as_str())
            })
            || !pair(&self.genres)
            || other
                .iter()
                .any(|s| s.trim() != s.as_str() || s.chars().count() > 15)
        {
            return Err(Error::bad(
                "Check the selected writing preferences and try again.",
            ));
        }
        Ok(())
    }
}

fn welcome_result(id: &str, created: bool) -> Value {
    json!({"id":id,"destination":if created {format!("/novel/{id}/chapters")} else {"/novels".to_owned()}})
}
#[derive(Serialize, Deserialize)]
struct DraftAnswers {
    name: String,
    title: String,
    other: String,
    #[serde(flatten)]
    preferences: Preferences,
}
#[derive(Deserialize)]
pub struct MapDraft {
    revision: i64,
    step: u8,
    answers: DraftAnswers,
}
fn check_map_revision(db: &Connection, user: i64, expected: i64) -> Result<()> {
    let revision: Option<i64> = db
        .query_row(
            "SELECT revision FROM onboarding_drafts WHERE author=?",
            [user],
            |r| r.get(0),
        )
        .optional()?;
    if revision.unwrap_or(0) != expected {
        return Err(Error(
            StatusCode::CONFLICT,
            "Your map changed in another session. Reload the saved map to continue.".into(),
        ));
    }
    Ok(())
}
pub async fn save_step(
    State(app): State<App>,
    headers: HeaderMap,
    Json(draft): Json<MapDraft>,
) -> Result<Json<Value>> {
    app.query(move |conn|{
        let user=owner(conn,&headers)?;
        let answers=&draft.answers;
        if draft.step>8 || answers.name.chars().count()>80 || (draft.step>=2 && answers.name.trim().is_empty()) || answers.title.chars().count()>240 || answers.other.chars().count()>15 {
            return Err(Error::bad("Check the map step and your answers."))
        }
        answers.preferences.validate()?;
        let tx=conn.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
        if tx.query_row("SELECT EXISTS(SELECT 1 FROM onboarding WHERE author=?)",[user],|r|r.get::<_,bool>(0))?{
            return Err(Error(StatusCode::CONFLICT,"Setup is already complete. Reload to open your library.".into()))
        }
        check_map_revision(&tx,user,draft.revision)?;
        let revision=draft.revision+1;
        tx.execute("INSERT INTO onboarding_drafts(author,revision,step,answers) VALUES(?,?,?,?) ON CONFLICT(author) DO UPDATE SET revision=excluded.revision,step=excluded.step,answers=excluded.answers",params![user,revision,draft.step,serde_json::to_string(answers).map_err(Error::internal)?])?;
        tx.commit()?;
        Ok(Json(json!({"revision":revision})))
    }).await
}
pub async fn onboard(
    State(app): State<App>,
    headers: HeaderMap,
    Json(input): Json<Welcome>,
) -> Result<Json<Value>> {
    app.query(move |conn| {
        let user = owner(conn, &headers)?;
        if input.name.trim().is_empty() || input.name.chars().count() > 80 {
            return Err(Error::bad("Enter a pen name of up to 80 characters."));
        }
        validate(&input.document)?;
        let tx = conn.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
        if let Some((id,created)) = tx
            .query_row(
                "SELECT o.first_novel,COALESCE(p.created_novel,1) AND EXISTS(SELECT 1 FROM novels n WHERE n.id=o.first_novel AND n.author=o.author) FROM onboarding o LEFT JOIN writing_preferences p ON p.author=o.author WHERE o.author=?",
                [user],
                |r| Ok((r.get::<_, String>(0)?,r.get::<_,bool>(1)?)),
            )
            .optional()?
        {
            return Ok(Json(welcome_result(&id,created)));
        }
        if let Some(answers)=&input.answers { answers.validate()?; }
        if let Some(revision)=input.revision {check_map_revision(&tx,user,revision)?;}
        let existing=tx.query_row("SELECT id FROM novels WHERE author=? ORDER BY changed DESC,rowid DESC LIMIT 1",[user],|r|r.get::<_,String>(0)).optional()?;
        let created=existing.is_none();
        let id=existing.unwrap_or_else(||Uuid::new_v4().to_string());
        tx.execute(
            "UPDATE authors SET name=? WHERE id=?",
            params![input.name.trim(), user],
        )?;
        if created {
            editions::check(&tx, user, &input.document, None)?;
            let serialized = serde_json::to_string(&input.document).map_err(Error::internal)?;
            tx.execute(
            &format!("INSERT INTO novels(id,author,changed,title,document) VALUES(?,?,{NOW},?,?)"),
            params![id, user, input.document.title, serialized],
            )?;
        }
        tx.execute(
            "INSERT INTO onboarding VALUES(?,?,?,?)",
            params![user, input.experience, input.focus, id],
        )?;
        tx.execute("INSERT INTO writing_preferences(author,answers,created_novel) VALUES(?,?,?)",params![user,serde_json::to_string(&input.answers).map_err(Error::internal)?,created])?;
        tx.execute("DELETE FROM onboarding_drafts WHERE author=?",[user])?;
        tx.commit()?;
        Ok(Json(welcome_result(&id,created)))
    })
    .await
}

pub async fn list(State(app): State<App>, headers: HeaderMap) -> Result<Json<Value>> {
    app.query(move |conn| {
        let user = owner(conn,&headers)?;
        let mut stmt = conn.prepare("SELECT id,title,changed,json_extract(document,'$.genre'),
            json_array_length(document,'$.chapters'),json_extract(document,'$.synopsis'),revision,
            coalesce(json_array_length(document,'$.volumes'),0),
            json_extract(document,'$.cover'), json_extract(document,'$.created')
            FROM novels WHERE author=? ORDER BY changed DESC, rowid DESC")?;
        let rows = stmt.query_map([user], |r| {
            let mut item = json!({"id":r.get::<_,String>(0)?, "title":r.get::<_,String>(1)?,
                "changed":r.get::<_,i64>(2)?, "genre":r.get::<_,String>(3)?, "chapters":r.get::<_,i64>(4)?,
                "synopsis":r.get::<_,String>(5)?, "revision":r.get::<_,i64>(6)?, "volumes":r.get::<_,i64>(7)?});
            if let Some(cover) = r.get::<_,Option<String>>(8)? { item["cover"]=json!(cover); }
            if let Some(created) = r.get::<_,Option<i64>>(9)? { item["created"]=json!(created); }
            Ok(item)
        })?.collect::<rusqlite::Result<Vec<_>>>()?;
        Ok(Json(json!(rows)))
    }).await
}

pub async fn create(
    State(app): State<App>,
    headers: HeaderMap,
    Json(n): Json<Novel>,
) -> Result<Json<Value>> {
    app.query(move |conn| {
        let user = owner(conn, &headers)?;
        validate(&n)?;
        let id = Uuid::new_v4().to_string();
        let serialized = serde_json::to_string(&n).map_err(Error::internal)?;
        let tx = conn.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
        editions::check(&tx,user,&n,None)?;
        tx.execute(
            &format!("INSERT INTO novels(id,author,changed,title,document) VALUES(?,?,{NOW},?,?)"),
            params![id, user, n.title, serialized],
        )?;
        tx.commit()?;
        Ok(Json(json!({"id":id,"revision":1,"document":n})))
    })
    .await
}
pub async fn read(
    State(app): State<App>,
    headers: HeaderMap,
    Path(id): Path<Uuid>,
) -> Result<Json<Value>> {
    app.query(move |conn| {
        let user = owner(conn,&headers)?;
        let (revision,doc) = conn.query_row("SELECT revision,document FROM novels WHERE id=? AND author=?",params![id.to_string(),user],|r|Ok((r.get::<_,i64>(0)?,r.get::<_,String>(1)?))).optional()?.ok_or_else(Error::missing)?;
        Ok(Json(json!({"id":id,"revision":revision,"document":serde_json::from_str::<Novel>(&doc).map_err(Error::internal)?})))
    }).await
}
fn check_count(conn: &Connection, changed: usize, id: &str, user: i64) -> Result<()> {
    if changed == 1 {
        return Ok(());
    }
    let exists: bool = conn.query_row(
        "SELECT EXISTS(SELECT 1 FROM novels WHERE id=? AND author=?)",
        params![id, user],
        |r| r.get(0),
    )?;
    Err(if exists {
        Error::conflict()
    } else {
        Error::missing()
    })
}
pub async fn save(
    State(app): State<App>,
    headers: HeaderMap,
    Path(id): Path<Uuid>,
    Json(change): Json<Change>,
) -> Result<Json<Value>> {
    app.query(move |conn| {
        let user = owner(conn,&headers)?;
        validate(&change.document)?;
        let doc = serde_json::to_string(&change.document).map_err(Error::internal)?;
        let id = id.to_string();
        let tx=conn.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
        let previous:Option<(i64,String)>=tx.query_row("SELECT revision,document FROM novels WHERE id=? AND author=?",params![id,user],|r|Ok((r.get(0)?,r.get(1)?))).optional()?;
        let (version,old)=previous.ok_or_else(Error::missing)?;
        if version!=change.revision {return Err(Error::conflict())}
        let old:Novel=serde_json::from_str(&old).map_err(Error::internal)?;
        let plan=editions::check(&tx,user,&change.document,Some(&old))?;
        editions::archive(&tx, &id, &old, &change.document, &plan)?;
        recovery::capture(&tx,user,&id,&old,&change.document,&plan)?;
        // Restore is a move, so count only words added since deletion.
        let old_chapters:HashMap<_,_>=old.all_chapters().map(|c|(c.id,c.body.as_str())).collect();
        let mut added=0;
        let mut removed=0;
        let mut last=None;
        for c in &change.document.chapters {
            let before=old_chapters.get(&c.id).copied().unwrap_or("");
            if before!=c.body {
                last=Some(c.id.to_string());
                let before_words=before.split_whitespace().count();
                let after_words=c.body.split_whitespace().count();
                added+=after_words.saturating_sub(before_words);
                removed+=before_words.saturating_sub(after_words);
            }
        }
        tx.execute(&format!("UPDATE novels SET title=?, document=?, revision=revision+1, changed={NOW} WHERE id=? AND author=? AND revision=?"),
            params![change.document.title,doc,id,user,change.revision])?;
        if let Some(chapter)=last {
            if let Some(activity) = change.activity {
                desk::record(&tx, user, &id, &headers, activity, added, removed)?;
            }
            tx.execute("INSERT INTO writing_days(author,day,words,novel,chapter) VALUES(?,date('now'),?,?,?) ON CONFLICT(author,day) DO UPDATE SET words=writing_days.words+excluded.words,novel=excluded.novel,chapter=excluded.chapter",params![user,added,id,chapter])?;
        }
        tx.commit()?;
        Ok(Json(json!({"revision":change.revision+1})))
    }).await
}

const WIDGETS: [&str; 4] = [
    "Last written",
    "Writing streak",
    "Words inked",
    "Level progress",
];

fn basic_home(conn: &Connection, author: i64) -> Result<Value> {
    let (words,today):(i64,i64)=conn.query_row("SELECT COALESCE(SUM(words),0),COALESCE(SUM(CASE WHEN day=date('now') THEN words ELSE 0 END),0) FROM writing_days WHERE author=?",[author],|r|Ok((r.get(0)?,r.get(1)?)))?;
    let mut stmt=conn.prepare("SELECT CAST(julianday(date('now'))-julianday(day) AS INTEGER) FROM writing_days WHERE author=? ORDER BY day DESC")?;
    let mut streak = 0;
    let mut previous = None;
    for day in stmt.query_map([author], |r| r.get::<_, i64>(0))? {
        let ago = day?;
        if previous.map_or(ago > 1, |p| ago != p + 1) {
            break;
        }
        streak += 1;
        previous = Some(ago);
    }
    let last=conn.query_row("SELECT n.id,n.title,json_extract(c.value,'$.id'),json_extract(c.value,'$.title') FROM writing_days d JOIN novels n ON n.id=d.novel AND n.author=d.author JOIN json_each(n.document,'$.chapters') c ON json_extract(c.value,'$.id')=d.chapter WHERE d.author=? ORDER BY d.day DESC LIMIT 1",[author],|r|Ok(json!({"novel":r.get::<_,String>(0)?,"title":r.get::<_,String>(1)?,"chapter":r.get::<_,String>(2)?,"chapterTitle":r.get::<_,String>(3)?}))).optional()?;
    let welcome=conn.query_row("SELECT first_novel,COALESCE(answers,'null') FROM onboarding o LEFT JOIN writing_preferences p ON p.author=o.author WHERE o.author=?",[author],|r|Ok((r.get::<_,String>(0)?,r.get::<_,String>(1)?))).optional()?;
    let layout: Option<String> = conn
        .query_row(
            "SELECT widgets FROM home_layout WHERE author=?",
            [author],
            |r| r.get(0),
        )
        .optional()?;
    let widgets = layout
        .map(|s| serde_json::from_str::<Vec<String>>(&s))
        .transpose()
        .map_err(Error::internal)?
        .unwrap_or_else(|| WIDGETS.iter().map(|s| s.to_string()).collect());
    let (first, profile) = welcome.unwrap_or_default();
    let (novel, cast, manuscript_edit): (bool, bool, bool) = conn.query_row(
            "SELECT EXISTS(SELECT 1 FROM novels WHERE author=?1),
                    EXISTS(SELECT 1 FROM novels WHERE author=?1 AND json_array_length(document,'$.characters')>0),
                    EXISTS(SELECT 1 FROM writing_days WHERE author=?1)", [author],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)))?;
    Ok(
        json!({"words":words,"today":today,"streak":streak,"last":last,"widgets":widgets,"firstNovel":first,"preferences":serde_json::from_str::<Value>(&profile).unwrap_or(Value::Null),
            "milestones":{"profile":!first.is_empty(),"novel":novel,"manuscript":manuscript_edit,"cast":cast}
        }),
    )
}

async fn basic_layout(
    State(app): State<App>,
    headers: HeaderMap,
    Json(widgets): Json<Vec<String>>,
) -> Result<Json<Value>> {
    app.query(move |conn|{
        let author=owner(conn,&headers)?;
        if widgets.len()>4||widgets.iter().collect::<HashSet<_>>().len()!=widgets.len()||widgets.iter().any(|s|!WIDGETS.contains(&s.as_str())) {return Err(Error::bad("Choose valid home widgets."))}
        conn.execute("INSERT INTO home_layout(author,widgets) VALUES(?,?) ON CONFLICT(author) DO UPDATE SET widgets=excluded.widgets",params![author,serde_json::to_string(&widgets).map_err(Error::internal)?])?;
        Ok(Json(json!({"ok":true})))
    }).await
}
pub async fn remove(
    State(app): State<App>,
    headers: HeaderMap,
    Path(id): Path<Uuid>,
    Query(v): Query<Version>,
) -> Result<Json<Value>> {
    app.query(move |conn| {
        let user = owner(conn, &headers)?;
        let id = id.to_string();
        let tx = conn.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
        recovery::shelve(&tx,user,&id,v.revision)?;
        let rows = tx.execute(
            "DELETE FROM novels WHERE id=? AND author=? AND revision=?",
            params![id, user, v.revision],
        )?;
        check_count(&tx, rows, &id, user)?;
        tx.commit()?;
        Ok(Json(json!({"ok":true})))
    })
    .await
}

//! Word meanings come from server/dictionary.sqlite3, a file in the repository
//! that scripts/dictionary.mjs builds and nothing here changes. The words an
//! author keeps are studio items in the private database.
use super::*;
use axum::{
    extract::{Path, State},
    http::HeaderMap,
};
use rusqlite::{params, OpenFlags};
use serde::Deserialize;

fn dictionary() -> Result<Connection> {
    Connection::open_with_flags("server/dictionary.sqlite3", OpenFlags::SQLITE_OPEN_READ_ONLY).map_err(|error| {
        eprintln!("Dictionary error: {error}");
        Error(
            StatusCode::SERVICE_UNAVAILABLE,
            "The dictionary is missing from this installation.".into(),
        )
    })
}

/// Ranks count from 1, the most frequent word in Google Books. "Laugh" is near
/// 4,000, "tavern" near 11,000 and "rapier" near 35,000.
fn level(rank: Option<i64>) -> &'static str {
    match rank {
        Some(..7_000) => "Common",
        Some(..20_000) => "Uncommon",
        _ => "Rare",
    }
}

/// Regular endings, what replaces them, and the kinds of word they belong to.
const ENDINGS: [(&str, &str, &str); 14] = [
    ("ies", "y", "nv"),
    ("es", "", "nv"),
    ("s", "", "nv"),
    ("ied", "y", "v"),
    ("ed", "", "v"),
    ("ed", "e", "v"),
    ("ing", "", "v"),
    ("ing", "e", "v"),
    ("iest", "y", "a"),
    ("ier", "y", "a"),
    ("est", "", "a"),
    ("est", "e", "a"),
    ("er", "", "a"),
    ("er", "e", "a"),
];

struct Base {
    id: i64,
    word: String,
    rank: Option<i64>,
    /// The kinds of word this spelling can be, as in "nv" for noun or verb.
    kinds: String,
}

/// "Woven" is a form of "weave", and "mercenaries" of "mercenary".
fn bases(db: &Connection, text: &str) -> Result<Vec<Base>> {
    let mut found: Vec<Base> = db
        .prepare_cached(
            "SELECT id,shown,rank,'navr' FROM words WHERE word=?1
             UNION ALL SELECT w.id,w.shown,w.rank,f.kind FROM forms f JOIN words w ON w.id=f.word WHERE f.form=?1",
        )?
        .query_map([text], base)?
        .collect::<rusqlite::Result<_>>()?;
    if !found.is_empty() {
        return Ok(found);
    }
    let mut stmt = db.prepare_cached(
        "SELECT id,shown,rank,?2 FROM words w WHERE word=?1 AND EXISTS(
            SELECT 1 FROM senses s JOIN synsets y ON y.id=s.synset WHERE s.word=w.id AND instr(?2,y.kind))",
    )?;
    for (ending, replacement, kinds) in ENDINGS {
        let Some(start) = text.strip_suffix(ending).filter(|s| s.len() > 1) else {
            continue;
        };
        for row in stmt.query_map(params![format!("{start}{replacement}"), kinds], base)? {
            let row = row?;
            if found.iter().all(|b| b.id != row.id) {
                found.push(row);
            }
        }
    }
    Ok(found)
}
fn base(row: &rusqlite::Row) -> rusqlite::Result<Base> {
    Ok(Base { id: row.get(0)?, word: row.get(1)?, rank: row.get(2)?, kinds: row.get(3)? })
}

fn meanings(db: &Connection, base: &Base, limit: i64) -> Result<Vec<(i64, Value)>> {
    let rows = db
        .prepare_cached(
            "SELECT y.id,y.kind,y.meaning,y.example,s.label FROM senses s JOIN synsets y ON y.id=s.synset
             WHERE s.word=? AND instr(?,y.kind) ORDER BY s.nth LIMIT ?",
        )?
        .query_map(params![base.id, base.kinds, limit], |r| {
            let kind = match r.get::<_, String>(1)?.as_str() {
                "n" => "noun",
                "v" => "verb",
                "a" => "adjective",
                _ => "adverb",
            };
            Ok((
                r.get(0)?,
                json!({
                    "kind": kind,
                    "meaning": r.get::<_, String>(2)?,
                    "example": r.get::<_, String>(3)?,
                    "label": r.get::<_, String>(4)?,
                }),
            ))
        })?
        .collect::<rusqlite::Result<_>>()?;
    Ok(rows)
}

/// Words that share a meaning, or have one linked to it. Words that mainly mean
/// this come first. Slurs and obscenities are never suggested.
fn related(db: &Connection, meaning: i64, word: i64, link: &str) -> Result<Vec<String>> {
    let rows = db
        .prepare_cached(
            "SELECT w.shown FROM senses s JOIN words w ON w.id=s.word
             WHERE s.synset IN (SELECT ?1 WHERE ?3='same' UNION ALL SELECT other FROM links WHERE synset=?1 AND kind=?3)
               AND w.id<>?2 AND NOT EXISTS(SELECT 1 FROM senses o WHERE o.word=w.id AND o.label='Offensive')
             GROUP BY w.id ORDER BY instr(w.word,' ')>0,MIN(s.place),w.rank IS NULL,w.rank LIMIT 20",
        )?
        .query_map(params![meaning, word, link], |r| r.get(0))?
        .collect::<rusqlite::Result<_>>()?;
    Ok(rows)
}

pub async fn look_up(
    State(app): State<App>,
    headers: HeaderMap,
    Path(word): Path<String>,
) -> Result<Json<Value>> {
    app.query(move |db| {
        auth::owner(db, &headers)?;
        let db = dictionary()?;
        let mut found = Vec::new();
        for base in bases(&db, &word)? {
            let mut senses = Vec::new();
            for (id, mut sense) in meanings(&db, &base, 100)? {
                for link in ["same", "near", "exact", "wider", "opposite"] {
                    sense[link] = json!(related(&db, id, base.id, link)?);
                }
                senses.push(sense);
            }
            found.push(json!({"word": base.word, "level": level(base.rank), "senses": senses}));
        }
        Ok(Json(json!(found)))
    })
    .await
}

#[derive(Deserialize)]
pub struct Reading {
    words: Vec<String>,
}
/// Picks the words worth learning from a text, in the order they were given.
pub async fn read(
    State(app): State<App>,
    headers: HeaderMap,
    Json(input): Json<Reading>,
) -> Result<Json<Value>> {
    if input.words.len() > 5000 {
        return Err(Error::bad("Paste a shorter text, up to about 5,000 different words."));
    }
    app.query(move |db| {
        auth::owner(db, &headers)?;
        let db = dictionary()?;
        let mut found = Vec::new();
        for text in input.words {
            // A form can have several bases. The best known one decides.
            let Some(base) = bases(&db, &text)?.into_iter().min_by_key(|b| b.rank.unwrap_or(i64::MAX)) else {
                continue;
            };
            if level(base.rank) == "Common" {
                continue;
            }
            if let Some((_, mut sense)) = meanings(&db, &base, 1)?.pop() {
                sense["word"] = json!(base.word);
                sense["level"] = json!(level(base.rank));
                sense["text"] = json!(text);
                found.push(sense);
            }
        }
        Ok(Json(json!(found)))
    })
    .await
}

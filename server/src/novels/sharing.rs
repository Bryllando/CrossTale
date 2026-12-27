use super::*;

const HANDLE: &str = "(SELECT json_extract(content,'$.username') FROM studio_items WHERE kind='author' AND author=";

fn owned(db: &Connection, user: i64, novel: &str) -> Result<()> {
    let mine: bool = db.query_row(
        "SELECT EXISTS(SELECT 1 FROM novels WHERE id=? AND author=?)",
        params![novel, user],
        |r| r.get(0),
    )?;
    mine.then_some(()).ok_or_else(Error::missing)
}

/// Who can open this novel, and the notes its editors left.
pub async fn guests(
    State(app): State<App>,
    headers: HeaderMap,
    Path(id): Path<Uuid>,
) -> Result<Json<Value>> {
    app.query(move |db| {
        let (user, id) = (owner(db, &headers)?, id.to_string());
        owned(db, user, &id)?;
        let guests = db
            .prepare(&format!("SELECT {HANDLE}guest),role FROM book_guests WHERE novel=? ORDER BY rowid"))?
            .query_map([&id], |r| {
                Ok(json!({"username":r.get::<_,Option<String>>(0)?,"role":r.get::<_,String>(1)?}))
            })?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        let notes = db
            .prepare(&format!("SELECT id,chapter,body,created,{HANDLE}guest) FROM book_notes WHERE novel=? ORDER BY id DESC"))?
            .query_map([&id], |r| {
                Ok(json!({"id":r.get::<_,i64>(0)?,"chapter":r.get::<_,String>(1)?,"body":r.get::<_,String>(2)?,
                    "created":r.get::<_,i64>(3)?,"username":r.get::<_,Option<String>>(4)?}))
            })?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        Ok(Json(json!({"guests":guests,"notes":notes})))
    })
    .await
}

#[derive(Deserialize)]
pub struct Invite {
    username: String,
    /// Nothing means stop sharing.
    role: Option<String>,
}
pub async fn share(
    State(app): State<App>,
    headers: HeaderMap,
    Path(id): Path<Uuid>,
    Json(invite): Json<Invite>,
) -> Result<Json<Value>> {
    app.query(move |db| {
        let (user, id) = (owner(db, &headers)?, id.to_string());
        owned(db, user, &id)?;
        match invite.role.as_deref() {
            None => {
                db.execute(
                    "DELETE FROM book_guests WHERE novel=?1 AND guest IN (SELECT author FROM studio_items
                        WHERE kind='author' AND lower(json_extract(content,'$.username'))=lower(?2))",
                    params![id, invite.username],
                )?;
            }
            Some(role @ ("reading" | "editing")) => {
                let shared = db.execute(
                    "INSERT INTO book_guests(novel,guest,role) SELECT ?1,s.author,?3 FROM studio_items s
                        JOIN author_links l ON l.status='friends'
                            AND ((l.sender=?2 AND l.recipient=s.author) OR (l.recipient=?2 AND l.sender=s.author))
                        WHERE s.kind='author' AND lower(json_extract(s.content,'$.username'))=lower(?4)
                        ON CONFLICT(novel,guest) DO UPDATE SET role=excluded.role",
                    params![id, user, role, invite.username],
                )?;
                if shared == 0 {
                    return Err(Error::bad("You can only share a novel with a friend."));
                }
            }
            _ => return Err(Error::bad("Choose reading or editing.")),
        }
        Ok(Json(json!({"ok":true})))
    })
    .await
}

pub async fn clear_note(
    State(app): State<App>,
    headers: HeaderMap,
    Path((id, note)): Path<(Uuid, i64)>,
) -> Result<Json<Value>> {
    app.query(move |db| {
        let (user, id) = (owner(db, &headers)?, id.to_string());
        owned(db, user, &id)?;
        db.execute("DELETE FROM book_notes WHERE novel=? AND id=?", params![id, note])?;
        Ok(Json(json!({"ok":true})))
    })
    .await
}

/// The novels other authors share with this one.
pub async fn shelf(State(app): State<App>, headers: HeaderMap) -> Result<Json<Value>> {
    app.query(move |db| {
        let user = owner(db, &headers)?;
        let books = db
            .prepare(&format!(
                "SELECT n.id,n.title,json_extract(n.document,'$.genre'),json_array_length(n.document,'$.chapters'),
                json_extract(n.document,'$.cover'),g.role,{HANDLE}n.author)
                FROM book_guests g JOIN novels n ON n.id=g.novel WHERE g.guest=? ORDER BY n.changed DESC"
            ))?
            .query_map([user], |r| {
                Ok(json!({"id":r.get::<_,String>(0)?,"title":r.get::<_,String>(1)?,"genre":r.get::<_,String>(2)?,
                    "chapters":r.get::<_,i64>(3)?,"cover":r.get::<_,Option<String>>(4)?,"role":r.get::<_,String>(5)?,
                    "from":r.get::<_,Option<String>>(6)?}))
            })?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        Ok(Json(json!(books)))
    })
    .await
}

fn opened(db: &Connection, guest: i64, novel: &str) -> Result<(String, Novel, Option<String>)> {
    let (role, doc, from) = db
        .query_row(
            &format!(
                "SELECT g.role,n.document,{HANDLE}n.author) FROM book_guests g JOIN novels n ON n.id=g.novel
                WHERE g.guest=? AND g.novel=?"
            ),
            params![guest, novel],
            |r| Ok((r.get(0)?, r.get::<_, String>(1)?, r.get(2)?)),
        )
        .optional()?
        .ok_or_else(Error::missing)?;
    Ok((role, serde_json::from_str(&doc).map_err(Error::internal)?, from))
}

pub async fn open(
    State(app): State<App>,
    headers: HeaderMap,
    Path(id): Path<Uuid>,
) -> Result<Json<Value>> {
    app.query(move |db| {
        let (user, id) = (owner(db, &headers)?, id.to_string());
        let (role, book, from) = opened(db, user, &id)?;
        // Name each field, so plans, characters, history and private notes never leave the author.
        let chapters: Vec<_> = book
            .chapters
            .iter()
            .map(|c| json!({"id":c.id,"title":c.title,"volume":c.volume,"body":c.body}))
            .collect();
        let notes = db
            .prepare("SELECT chapter,body FROM book_notes WHERE novel=? AND guest=? ORDER BY id")?
            .query_map(params![id, user], |r| {
                Ok(json!({"chapter":r.get::<_,String>(0)?,"body":r.get::<_,String>(1)?}))
            })?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        Ok(Json(json!({"title":book.title,"role":role,"from":from,"chapters":chapters,"notes":notes})))
    })
    .await
}

#[derive(Deserialize)]
pub struct Remark {
    chapter: Uuid,
    body: String,
}
pub async fn note(
    State(app): State<App>,
    headers: HeaderMap,
    Path(id): Path<Uuid>,
    Json(remark): Json<Remark>,
) -> Result<Json<Value>> {
    app.query(move |db| {
        let (user, id) = (owner(db, &headers)?, id.to_string());
        let (role, book, _) = opened(db, user, &id)?;
        if role != "editing" {
            return Err(Error(
                StatusCode::FORBIDDEN,
                "Only editors can leave notes on this novel.".into(),
            ));
        }
        let body = remark.body.trim();
        if body.is_empty()
            || body.chars().count() > 2000
            || !book.chapters.iter().any(|c| c.id == remark.chapter)
        {
            return Err(Error::bad("Write a note of up to 2,000 characters on one of the chapters."));
        }
        db.execute(
            "INSERT INTO book_notes(novel,guest,chapter,body) VALUES(?,?,?,?)",
            params![id, user, remark.chapter.to_string(), body],
        )?;
        Ok(Json(json!({"ok":true})))
    })
    .await
}

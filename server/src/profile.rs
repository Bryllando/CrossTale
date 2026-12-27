use super::*;
use axum::{
    extract::{Query, State},
    http::HeaderMap,
};
use rusqlite::{params, OptionalExtension, TransactionBehavior};
use serde::Deserialize;

fn account(db: &Connection, user: i64) -> Result<Value> {
    let mut result=db.query_row("SELECT a.name,coalesce(d.gender,''),coalesce(d.photo,''),coalesce(d.revision,0),d.delete_after,
    EXISTS(SELECT 1 FROM google_accounts WHERE author=a.id),
    (SELECT count(*) FROM sessions WHERE author=a.id AND expires>unixepoch())
    FROM authors a LEFT JOIN account_details d ON a.id=d.author WHERE a.id=?",[user],|r|Ok(json!({
        "name":r.get::<_,String>(0)?, "gender":r.get::<_,String>(1)?, "photo":r.get::<_,String>(2)?,
        "revision":r.get::<_,i64>(3)?, "deleteAfter":r.get::<_,Option<i64>>(4)?,
        "google":r.get::<_,bool>(5)?, "sessions":r.get::<_,i64>(6)?
    })))?;
    let mut stmt=db.prepare("SELECT plan,changed FROM edition_events WHERE author=? AND source=? ORDER BY rowid DESC LIMIT 50")?;
    let events = stmt
        .query_map(params![user, billing::mode()], |r| {
            Ok(json!({"plan":r.get::<_,String>(0)?,"date":r.get::<_,i64>(1)?}))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    result["events"] = json!(events);
    Ok(result)
}

pub async fn details(State(app): State<App>, headers: HeaderMap) -> Result<Json<Value>> {
    app.query(move |db| Ok(Json(account(db, auth::owner(db, &headers)?)?)))
        .await
}

#[derive(Deserialize)]
pub struct Details {
    name: String,
    photo: String,
    gender: String,
    revision: i64,
}

pub async fn save(
    State(app): State<App>,
    headers: HeaderMap,
    Json(d): Json<Details>,
) -> Result<Json<Value>> {
    app.query(move|db|{
        let user=auth::owner(db,&headers)?;
        let name=d.name.trim();
        if name.is_empty() || name.chars().count()>80 || d.gender.chars().count()>40 ||
            d.photo.len()>524288 || !(d.photo.is_empty() || d.photo.starts_with("data:image/webp;base64,")){
            return Err(Error::bad("Check your name and picture. Pictures must fit within 512 KB."))
        }
        let tx=db.transaction_with_behavior(TransactionBehavior::Immediate)?;
        tx.execute("INSERT OR IGNORE INTO account_details(author) VALUES(?)",[user])?;
        if tx.execute("UPDATE account_details SET gender=?, photo=?,revision=revision+1 WHERE author=? AND revision=?",
            params![d.gender,d.photo,user,d.revision])?==0{return Err(Error::conflict())}
        tx.execute("UPDATE authors SET name=? WHERE id=?",params![name,user])?;
        let result=account(&tx,user)?;
        tx.commit()?;
        Ok(Json(result))
    }).await
}

const DESIGNS: [&str; 5] = ["classic", "antique", "scrapbook", "celestial", "botanical"];
const COLORS: [&str; 8] = [
    "chestnut", "oxblood", "forest", "midnight", "plum", "teal", "charcoal", "rose",
];
pub fn validate_card(db: &Connection, user: i64, data: &Value) -> Result<()> {
    let username = data["username"].as_str().unwrap_or("");
    let visibility = data["visibility"].as_str().unwrap_or("private");
    if data.get("username").is_some_and(|v| !v.is_string())
        || data.get("visibility").is_some_and(|v| !v.is_string())
        || data.get("pronouns").is_some_and(|v| !v.is_string())
        || data.get("requests").is_some_and(|v| !v.is_boolean())
        || data.get("genres").is_some_and(|v| !v.is_array())
        || data.get("banner").is_some_and(|v| {
            !v.as_str()
                .is_some_and(|s| s.is_empty() || s.starts_with("data:image/webp;base64,"))
        })
        || data.get("cover").is_some_and(|c| {
            !c["design"].as_str().is_some_and(|d| DESIGNS.contains(&d))
                || !c["color"].as_str().is_some_and(|d| COLORS.contains(&d))
        })
        || (!username.is_empty()
            && (!(3..=30).contains(&username.len())
                || !username
                    .bytes()
                    .all(|b| b.is_ascii_alphanumeric() || b == b'_')
                || data["penName"].as_str().unwrap_or("").trim().is_empty()))
        || !matches!(visibility, "private" | "friends" | "authors")
        || (visibility != "private" && username.is_empty())
        || data["pronouns"].as_str().unwrap_or("").chars().count() > 40
        || data["genres"].as_array().is_some_and(|a| {
            a.len() > 2 || a.iter().any(|s| !s.as_str().is_some_and(|g| g.len() <= 40))
        })
    {
        return Err(Error::bad("Choose a pen name, a username with 3–30 letters, numbers or underscores, and up to two genres."));
    }
    if !username.is_empty() && find(db, username)?.is_some_and(|(id, _)| id != user) {
        return Err(Error(
            StatusCode::CONFLICT,
            "That username is taken. Choose another.".into(),
        ));
    }
    if username.is_empty()
        && db.query_row(
            "SELECT EXISTS(SELECT 1 FROM author_links WHERE sender=?1 OR recipient=?1)",
            [user],
            |r| r.get::<_, bool>(0),
        )?
    {
        return Err(Error::bad(
            "Keep a username while you have connections or blocked authors.",
        ));
    }
    Ok(())
}
fn find(db: &Connection, username: &str) -> Result<Option<(i64, Value)>> {
    let record=db.query_row("SELECT author,content FROM studio_items WHERE kind='author'
        AND json_extract(content,'$.username') <> '' AND lower(json_extract(content,'$.username'))=lower(?)",[username],
        |r|Ok((r.get::<_,i64>(0)?,r.get::<_,String>(1)?))).optional()?;
    record
        .map(|(id, s)| Ok((id, serde_json::from_str(&s).map_err(Error::internal)?)))
        .transpose()
}
#[derive(Deserialize)]
pub struct Handle {
    name: String,
}
/// Lets the form warn early. Saving still checks inside its own transaction.
pub async fn username(
    State(app): State<App>,
    headers: HeaderMap,
    Query(q): Query<Handle>,
) -> Result<Json<Value>> {
    app.query(move |db| {
        let user = auth::owner(db, &headers)?;
        let taken = find(db, &q.name)?.is_some_and(|(id, _)| id != user);
        Ok(Json(json!({ "free": !taken })))
    })
    .await
}
fn visible_card(db: &Connection, author: i64, card: &Value, state: &str) -> Result<Value> {
    let visible =
        card["visibility"] == "authors" || (state == "friends" && card["visibility"] == "friends");
    let mut result = json!({"username":card["username"],"state":state});
    if visible && state != "blocked" {
        // Only share the visible decorations. Account and billing data stay private.
        let edition = novels::editions::summary(db, author)?;
        let style = &edition["style"];
        result["bookplate"] = json!({"banner":style["banner"],"frame":style["frame"],"title":style["title"],"plan":edition["plan"]});
        for k in ["penName", "photo", "pronouns", "genres", "bio"] {
            result[k] = card[k].clone();
        }
    }
    Ok(result)
}
#[derive(Deserialize)]
pub struct Search {
    username: Option<String>,
}

pub async fn friends(
    State(app): State<App>,
    headers: HeaderMap,
    Query(q): Query<Search>,
) -> Result<Json<Value>> {
    app.query(move|db|{
        let user=auth::owner(db,&headers)?;
        let mut stmt=db.prepare("SELECT l.sender,l.status,s.content,s.author FROM author_links l JOIN studio_items s
            ON s.author=CASE WHEN l.sender=?1 THEN l.recipient ELSE l.sender END AND s.kind='author'
            WHERE (l.sender=?1 OR l.recipient=?1) AND (l.status!='blocked' OR l.sender=?1) ORDER BY l.rowid DESC")?;
        let mut cards=vec![];
        let mut rows=stmt.query([user])?;
        while let Some(r)=rows.next()?{
            let data:Value=serde_json::from_str(&r.get::<_,String>(2)?).map_err(Error::internal)?;
            let status=r.get::<_,String>(1)?;
            let state=if status=="pending"{if r.get::<_,i64>(0)?==user{"sent"}else{"incoming"}}else{&status};
            cards.push(visible_card(db,r.get(3)?,&data,state)?)
        }
        if let Some(name)=q.username{
            if let Some(existing)=cards.iter().find(|v|v["username"].as_str().is_some_and(|s|s.eq_ignore_ascii_case(&name))){
                return Ok(Json(json!([existing])))
            }
            if let Some((other,card))=find(db,&name)?{
                if user!=other && card["visibility"]=="authors" && !db.query_row(
                    "SELECT EXISTS(SELECT 1 FROM author_links WHERE sender=? AND recipient=? AND status='blocked')",
                    params![other,user],|r|r.get::<_,bool>(0))?{
                    let state=if card["requests"]==false{"closed"}else{"available"};
                    return Ok(Json(json!([visible_card(db,other,&card,state)?])))
                }
            }
            return Ok(Json(json!([])))
        }
        Ok(Json(json!(cards)))
    }).await
}
#[derive(Deserialize)]
pub struct ConnectionChange {
    username: String,
    action: String,
}

pub async fn connect(
    State(app): State<App>,
    headers: HeaderMap,
    Json(input): Json<ConnectionChange>,
) -> Result<Json<Value>> {
    app.query(move|db|{
        let user=auth::owner(db,&headers)?;
        let tx=db.transaction_with_behavior(TransactionBehavior::Immediate)?;
        let (other,them)=find(&tx,&input.username)?.ok_or_else(||Error::bad("Author unavailable."))?;
        if user==other{return Err(Error::bad("Choose another author."))}
        let pair=params![user,other];
        let changed=match input.action.as_str(){
            "request"=>{
                let eligible=tx.query_row("SELECT EXISTS(SELECT 1 FROM studio_items WHERE author=? AND kind='author'
                AND json_extract(content,'$.visibility')='authors' AND length(json_extract(content,'$.username'))>=3)",[user],|r|r.get::<_,bool>(0))?;
                if !eligible || them["visibility"]!="authors" || them["requests"]==false{return Err(Error::bad("Both profiles must be visible to authors and open to requests."))}
                tx.execute("INSERT INTO author_links SELECT ?1,?2,'pending' WHERE NOT EXISTS(
                    SELECT 1 FROM author_links WHERE (sender=?1 AND recipient=?2) OR (sender=?2 AND recipient=?1))",pair)?
            },
            "accept"=>tx.execute("UPDATE author_links SET status='friends' WHERE sender=?2 AND recipient=?1 AND status='pending'",pair)?,
            "remove"=>tx.execute("DELETE FROM author_links WHERE status!='blocked' AND ((sender=?1 AND recipient=?2) OR (sender=?2 AND recipient=?1))",pair)?,
            "block"=>{
                let has_name=tx.query_row("SELECT EXISTS(SELECT 1 FROM studio_items WHERE author=? AND kind='author' AND length(json_extract(content,'$.username'))>=3)",[user],|r|r.get::<_,bool>(0))?;
                if !has_name{return Err(Error::bad("Choose a username first."))}
                tx.execute("DELETE FROM author_links WHERE status!='blocked' AND ((sender=?1 AND recipient=?2) OR (sender=?2 AND recipient=?1))",pair)?;
                tx.execute("INSERT OR IGNORE INTO author_links VALUES(?1,?2,'blocked')",pair)?
            },
            "unblock"=>tx.execute("DELETE FROM author_links WHERE sender=? AND recipient=? AND status='blocked'",pair)?,
            _=>return Err(Error::bad("Unknown action."))
        };
        if changed==0{return Err(Error::bad("This connection has changed. Refresh and try again."))}
        tx.commit()?;
        Ok(Json(json!({"ok":true})))
    }).await
}

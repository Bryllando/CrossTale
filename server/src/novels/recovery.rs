use super::*;

// Chapters and boards already carry their own trash in the manuscript. Only
// persist objects which would otherwise disappear on save.
#[derive(Serialize, Deserialize)]
enum Saved {
    Book {
        document: String,
        revision: i64,
        map: Option<(i64, String)>,
        drafts: Vec<(String, String, String)>,
    },
    Note(Note),
    Character(Character, Vec<Link>),
    Volume(Volume),
    Scene(Uuid, usize, Scene),
}
fn limits(plan: &str) -> (i64, i64) {
    if plan == "wanderer" {
        (7, 50)
    } else {
        (30, 600)
    }
}

fn trim(db: &Connection, user: i64, plan: &str) -> Result<()> {
    db.execute(
        "DELETE FROM recovered_items WHERE author=? AND expires<=unixepoch()",
        [user],
    )?;
    db.execute("DELETE FROM recovered_items WHERE id IN (SELECT id FROM recovered_items WHERE author=? ORDER BY id DESC LIMIT -1 OFFSET ?)",params![user,limits(plan).1])?;
    Ok(())
}
fn keep(
    db: &Connection,
    user: i64,
    id: &str,
    plan: &str,
    kind: &str,
    title: &str,
    saved: Value,
) -> Result<()> {
    db.execute("INSERT INTO recovered_items(author,novel,kind,title,expires,data) VALUES(?,?,?,?,unixepoch()+?,?)",
        params![user,id,kind,title,limits(plan).0*86400,saved.to_string()])?;
    Ok(())
}

pub(super) fn shelve(db: &Connection, user: i64, id: &str, revision: i64) -> Result<()> {
    let record = db
        .query_row(
            "SELECT title,document FROM novels WHERE author=? AND id=? AND revision=?",
            params![user, id, revision],
            |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)),
        )
        .optional()?;
    let Some((title, document)) = record else {
        return check_count(db, 0, id, user);
    };
    let map = db
        .query_row(
            "SELECT revision,content FROM story_maps WHERE novel=?",
            [id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()?;
    let drafts = db
        .prepare("SELECT chapter,day,body FROM daily_drafts WHERE novel=?")?
        .query_map([id], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    let plan = editions::plan(db, user)?;
    keep(
        db,
        user,
        id,
        &plan,
        "Novel",
        &title,
        json!(Saved::Book {
            document,
            revision,
            map,
            drafts
        }),
    )?;
    trim(db, user, &plan)
}

pub(super) fn capture(
    db: &Connection,
    user: i64,
    id: &str,
    old: &Novel,
    next: &Novel,
    plan: &str,
) -> Result<()> {
    let mut changed = false;
    let mut save = |kind: &str, title: &str, data: Value| {
        changed = true;
        keep(db, user, id, plan, kind, title, data)
    };
    let ids: HashSet<_> = next
        .characters
        .iter()
        .map(|v| v.id)
        .chain(next.notes.iter().map(|n| n.id))
        .collect();
    for n in old.notes.iter().filter(|n| !ids.contains(&n.id)) {
        save("Note", &n.title, json!({"Note":n}))?;
    }
    for c in old.characters.iter().filter(|c| !ids.contains(&c.id)) {
        let links = old
            .links
            .iter()
            .filter(|l| l.from == c.id || l.to == c.id)
            .collect::<Vec<_>>();
        save("Character", &c.name, json!({"Character":[c,links]}))?;
    }
    for v in old.volumes.iter().filter(|v| {
        !next
            .volumes
            .iter()
            .any(|new| new.number == v.number || new.title == v.title)
    }) {
        save("Volume", &v.title, json!({"Volume":v}))?;
    }
    let chapters: HashSet<_> = next.chapters.iter().map(|c| c.id).collect();
    let scenes: HashSet<_> = next
        .all_chapters()
        .flat_map(|c| c.scenes.iter().flatten().map(|s| s.id))
        .collect();
    for c in old.chapters.iter().filter(|c| chapters.contains(&c.id)) {
        for (i, s) in c
            .scenes
            .iter()
            .flatten()
            .enumerate()
            .filter(|(_, s)| !scenes.contains(&s.id))
        {
            save("Scene", &s.title, json!({"Scene":[c.id,i,s]}))?;
        }
    }
    if changed {
        trim(db, user, plan)?
    }
    Ok(())
}

pub async fn list(State(app): State<App>, headers: HeaderMap) -> Result<Json<Value>> {
    app.query(move|db|{
        let user=owner(db,&headers)?;
        let (days,capacity)=limits(&editions::plan(db,user)?);
        db.execute("DELETE FROM recovered_items WHERE author=? AND expires<=unixepoch()",[user])?;
        let mut items=db.prepare("SELECT r.id,r.kind,r.title,r.novel,n.title,r.deleted,r.expires FROM recovered_items r LEFT JOIN novels n ON n.id=r.novel AND n.author=r.author WHERE r.author=? ORDER BY r.id DESC")?.query_map([user],|r|Ok(json!({
            "id":r.get::<_,i64>(0)?, "kind":r.get::<_,String>(1)?, "title":r.get::<_,String>(2)?, "novel":r.get::<_,String>(3)?,
            "source":r.get::<_,Option<String>>(4)?, "deleted":r.get::<_,i64>(5)?, "expires":r.get::<_,i64>(6)?
        })))?.collect::<rusqlite::Result<Vec<_>>>()?;
        let mut stmt=db.prepare("SELECT id,title,json_extract(document,'$.trash'),json_extract(document,'$.pins') FROM novels WHERE author=?")?;
        let mut rows=stmt.query([user])?;
        while let Some(row)=rows.next()?{
            let id:String=row.get(0)?;
            let title:String=row.get(1)?;
            if let Some(raw)=row.get::<_,Option<String>>(2)?{
                for b in serde_json::from_str::<Vec<DeletedBatch>>(&raw).map_err(Error::internal)?{
                    if let Some(first)=b.items.first(){
                        items.push(json!({"id":format!("chapter-{}",b.deleted),"kind":"Chapter","title":first.chapter.title,"count":b.items.len(),"novel":id,"source":title,"deleted":b.deleted/1000}))
                    }
                }
            }
            for p in serde_json::from_str::<Vec<Pin>>(&row.get::<_,String>(3)?).map_err(Error::internal)?{
                if p.color!="crosstales:board:1"{continue}
                if let Ok(data)=serde_json::from_str::<Value>(&p.text){
                    if let Some(when)=data["deleted"].as_u64(){
                        items.push(json!({"id":format!("board-{}",p.id),"kind":"Moodboard","title":data["title"].as_str().unwrap_or("Moodboard"),"novel":id,"source":title,"deleted":when/1000}))
                    }
                }
            }
        }
        Ok(Json(json!({"days":days,"capacity":capacity,"items":items})))
    }).await
}

#[derive(Deserialize)]
pub struct Restore {
    id: i64,
}

pub async fn restore(
    State(app): State<App>,
    headers: HeaderMap,
    Json(req): Json<Restore>,
) -> Result<Json<Value>> {
    app.query(move|db|{
        let user=owner(db,&headers)?;
        let tx=db.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
        let (id,data)=tx.query_row("SELECT novel,data FROM recovered_items WHERE author=? AND id=? AND expires>unixepoch()",params![user,req.id],|r|Ok((r.get::<_,String>(0)?,r.get::<_,String>(1)?))).optional()?.ok_or_else(Error::missing)?;
        let saved:Saved=serde_json::from_str(&data).map_err(Error::internal)?;
        if let Saved::Book{document,revision,map,drafts}=saved {
            let book:Novel=serde_json::from_str(&document).map_err(Error::internal)?;
            validate(&book)?;
            editions::check(&tx,user,&book,None)?;
            tx.execute(&format!("INSERT INTO novels(id,author,revision,changed,title,document) VALUES(?,?,?,{NOW},?,?)"),params![id,user,revision+1,book.title,document])?;
            if let Some((version,content))=map{
                tx.execute("INSERT INTO story_maps VALUES(?,?,?)",params![id,version+1,content])?;
            }
            for (chapter,day,body) in drafts{
                tx.execute("INSERT INTO daily_drafts VALUES(?,?,?,?)",params![id,chapter,day,body])?;
            }
        }else{
            let raw:String=tx.query_row("SELECT document FROM novels WHERE id=? AND author=?",params![id,user],|r|r.get(0)).optional()?.ok_or_else(||Error::bad("Restore the novel first."))?;
            let mut book:Novel=serde_json::from_str(&raw).map_err(Error::internal)?;
            match saved{
                Saved::Character(c,links)=>{
                    book.characters.push(c);
                    let cast:HashSet<_>=book.characters.iter().map(|c|c.id).collect();
                    book.links.extend(links.into_iter().filter(|l|cast.contains(&l.from)&&cast.contains(&l.to)));
                },
                Saved::Note(n)=>book.notes.push(n),
                Saved::Volume(v)=>book.volumes.push(v),
                Saved::Scene(chapter,index,scene)=>{
                    let c=book.chapters.iter_mut().find(|c|c.id==chapter).ok_or_else(||Error::bad("Restore the chapter first."))?;
                    if c.scenes.is_none() && !c.body.is_empty(){return Err(Error::bad("Convert the chapter to scenes before restoring this scene."))}
                    let scenes=c.scenes.get_or_insert_with(Vec::new);
                    scenes.insert(index.min(scenes.len()),scene);
                    c.body=scenes.iter().map(|s|s.body.as_str()).collect::<Vec<_>>().join("\n\n");
                },
                Saved::Book{..}=>unreachable!()
            }
            validate(&book)?;
            let old:Novel=serde_json::from_str(&raw).map_err(Error::internal)?;
            let tier=editions::check(&tx,user,&book,Some(&old))?;
            editions::archive(&tx,&id,&old,&book,&tier)?;
            let document=serde_json::to_string(&book).map_err(Error::internal)?;
            if document.len()>12*1024*1024{return Err(Error::bad("Free some space in this novel first."))}
            tx.execute(&format!("UPDATE novels SET document=?,revision=revision+1,changed={NOW} WHERE id=? AND author=?"),params![document,id,user])?;
        }
        tx.execute("DELETE FROM recovered_items WHERE id=? AND author=?",params![req.id,user])?;
        tx.commit()?;
        Ok(Json(json!({"novel":id})))
    }).await
}

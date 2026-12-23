use super::*;
use jiff::{civil::Date, tz::TimeZone, Timestamp};

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct Activity {
    typed: u64,
    pasted: u64,
    active_ms: u64,
}

// Save only aggregates. In particular, this does not capture keys, copied text,
// focus events or a history of the author's device time zones.
pub(super) fn record(
    db: &Connection,
    author: i64,
    headers: &HeaderMap,
    activity: Activity,
    added: usize,
) -> Result<()> {
    let day = today(&settings(db, author)?, headers);
    let typed = activity.typed.min(added as u64);
    let pasted = activity.pasted.min(added as u64 - typed);
    let ms = activity.active_ms.min(86_400_000);
    db.execute(
        "INSERT INTO writing_activity(author,day,typed,pasted,active_ms,added)
         VALUES(?,?,?,?,?,?) ON CONFLICT(author,day) DO UPDATE SET
         typed=typed+excluded.typed, pasted=pasted+excluded.pasted,
         active_ms=active_ms+excluded.active_ms, added=added+excluded.added",
        params![author, day.to_string(), typed, pasted, ms, added],
    )?;
    Ok(())
}

fn settings(db: &Connection, author: i64) -> Result<Value> {
    let value: Option<String> = db
        .query_row(
            "SELECT settings FROM desks WHERE author=?",
            [author],
            |row| row.get(0),
        )
        .optional()?;
    Ok(match value {
        Some(raw) => serde_json::from_str(&raw).map_err(Error::internal)?,
        None => json!({}),
    })
}

fn today(desk: &Value, headers: &HeaderMap) -> Date {
    let zone = desk["timezone"]
        .as_str()
        .filter(|z| !z.is_empty())
        .or_else(|| headers.get("x-crosstales-time-zone")?.to_str().ok())
        .and_then(|name| TimeZone::get(name).ok())
        .unwrap_or(TimeZone::UTC);
    Timestamp::now().to_zoned(zone).date()
}

#[derive(Deserialize)]
#[serde(untagged)]
pub enum Layout {
    Basic(Vec<String>),
    Desk { desk: Value },
}

pub async fn layout(
    State(app): State<App>,
    headers: HeaderMap,
    Json(input): Json<Layout>,
) -> Result<Json<Value>> {
    let desk = match input {
        Layout::Basic(widgets) => return basic_layout(State(app), headers, Json(widgets)).await,
        Layout::Desk { desk } => desk,
    };
    let serialized = serde_json::to_string(&desk).map_err(Error::internal)?;
    if !desk.is_object()
        || serialized.len() > 262_144
        || desk.get("paused").is_some_and(|v| !v.is_boolean())
        || desk.get("timezone").is_some_and(|v| {
            !v.as_str()
                .is_some_and(|z| z.is_empty() || TimeZone::get(z).is_ok())
        })
    {
        return Err(Error::bad("Check your desk settings and time zone."));
    }
    app.query(move |db| {
        let author = owner(db, &headers)?;
        let tx = db.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
        let was_paused = settings(&tx, author)?["paused"] == true;
        let paused = desk["paused"] == true;
        if paused != was_paused {
            let day = today(&desk, &headers).to_string();
            if paused {
                tx.execute(
                    "INSERT INTO streak_pauses(author,start_day) VALUES(?,?)
                     ON CONFLICT(author,start_day) DO UPDATE SET end_day=NULL",
                    params![author, day],
                )?;
            } else {
                tx.execute(
                    "UPDATE streak_pauses SET end_day=? WHERE author=? AND end_day IS NULL",
                    params![day, author],
                )?;
            }
        }
        tx.execute(
            "INSERT INTO desks(author,settings) VALUES(?,?)
             ON CONFLICT(author) DO UPDATE SET settings=excluded.settings",
            params![author, serialized],
        )?;
        tx.commit()?;
        Ok(Json(json!({"ok":true})))
    })
    .await
}

#[derive(Deserialize)]
pub struct HomeQuery {
    desk: Option<u8>,
}

pub async fn home(
    State(app): State<App>,
    headers: HeaderMap,
    Query(query): Query<HomeQuery>,
) -> Result<Json<Value>> {
    app.query(move |db| {
        let author = owner(db, &headers)?;
        let tx = db.transaction()?;
        let mut data = basic_home(&tx, author)?;
        if query.desk == Some(1) {
            let desk = settings(&tx, author)?;
            progress(&tx, author, today(&desk, &headers), &mut data)?;
            library(&tx, author, &mut data)?;
            data["desk"] = desk;
        }
        Ok(Json(data))
    })
    .await
}

// A paused day preserves the run but cannot earn credit by itself. Today has
// until local midnight to qualify. Old dates retain the zone used when saved.
fn streaks(qualified: &HashSet<Date>, pauses: &[(Date, Date)], today: Date) -> (usize, usize) {
    let Some(first) = qualified.iter().min() else {
        return (0, 0);
    };
    let (mut current, mut best) = (0, 0);
    let mut date = *first;
    while date <= today {
        if qualified.contains(&date) {
            current += 1;
            best = best.max(current);
        } else if date != today
            && !pauses
                .iter()
                .any(|(start, end)| *start <= date && date < *end)
        {
            current = 0;
        }
        let Ok(next) = date.tomorrow() else {
            break;
        };
        date = next;
    }
    (current, best)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pauses_bridge_days_without_earning_credit() {
        let day = |d| Date::new(2026, 12, d).unwrap();
        let days = HashSet::from([day(4), day(5), day(8)]);
        assert_eq!(streaks(&days, &[], day(9)), (1, 2));
        assert_eq!(streaks(&days, &[], day(10)), (0, 2));
        assert_eq!(streaks(&days, &[(day(6), day(8))], day(9)), (3, 3));
        assert_eq!(streaks(&days, &[(day(6), day(7))], day(9)), (1, 2));
    }
}

fn progress(db: &Connection, author: i64, today: Date, data: &mut Value) -> Result<()> {
    let mut rows = db.prepare(
        "SELECT day,typed,pasted,active_ms,added FROM writing_activity WHERE author=? ORDER BY day",
    )?;
    let mut days = rows.query([author])?;
    let mut activity = vec![];
    let mut qualified = HashSet::new();
    let (mut typed, mut pasted, mut ms, mut measured) = (0i64, 0i64, 0i64, 0i64);
    let (mut today_words, mut today_minutes) = (0, 0);
    while let Some(row) = days.next()? {
        let date: Date = row.get::<_, String>(0)?.parse().map_err(Error::internal)?;
        let words: i64 = row.get(1)?;
        let elapsed: i64 = row.get(3)?;
        typed += words;
        pasted += row.get::<_, i64>(2)?;
        ms += elapsed;
        measured += row.get::<_, i64>(4)?;
        if date == today {
            today_words = words;
            today_minutes = elapsed / 60_000;
        }
        if words >= 50 {
            qualified.insert(date);
        }
        activity.push(json!({"day":date.to_string(),"words":words,"minutes":elapsed / 60_000}));
    }
    let mut rows = db.prepare("SELECT start_day,end_day FROM streak_pauses WHERE author=?")?;
    let mut ranges = rows.query([author])?;
    let mut pauses = vec![];
    while let Some(row) = ranges.next()? {
        let start: Date = row.get::<_, String>(0)?.parse().map_err(Error::internal)?;
        let end: Option<String> = row.get(1)?;
        pauses.push((
            start,
            end.map(|s| s.parse())
                .transpose()
                .map_err(Error::internal)?
                .unwrap_or(Date::MAX),
        ));
    }
    let (streak, best) = streaks(&qualified, &pauses, today);
    let minutes = ms / 60_000;
    let mut xp = typed / 10 + 2 * minutes;
    let mut achievements = vec![];
    // Local thresholds and bonuses, independent of the first-wins checklist.
    for (earned, title, bonus) in [
        (typed > 0, "First words", 5),
        (!qualified.is_empty(), "Daily writer", 10),
        (best >= 3, "Three days running", 15),
        (typed >= 1000, "A thousand words", 20),
        (minutes >= 60, "An hour writing", 10),
    ] {
        if earned {
            achievements.push(json!({"title":title, "xp":bonus}));
            xp += bonus;
        }
    }
    data["legacyWords"] = json!((data["words"].as_i64().unwrap_or_default() - measured).max(0));
    data["words"] = json!(typed);
    data["pasted"] = json!(pasted);
    data["minutes"] = json!(minutes);
    data["today"] = json!(today_words);
    data["todayKey"] = json!(today.to_string());
    data["todayMinutes"] = json!(today_minutes);
    data["streak"] = json!(streak);
    data["bestStreak"] = json!(best);
    data["achievements"] = Value::Array(achievements);
    data["xp"] = json!(xp);
    data["activity"] = Value::Array(activity);
    Ok(())
}

// Deserialize only the fields needed on Home. Skip board image payloads,
// scene duplicates, old versions and trash instead of sending full novels.
#[derive(Deserialize)]
struct ShelfItem {
    title: String,
    genre: String,
    synopsis: String,
    cover: Option<String>,
    characters: Vec<Character>,
    chapters: Vec<RecentChapter>,
    links: Vec<serde::de::IgnoredAny>,
}
#[derive(Deserialize)]
struct RecentChapter {
    id: String,
    title: String,
    body: String,
    description: Option<String>,
    edited: Option<i64>,
}

fn library(db: &Connection, author: i64, data: &mut Value) -> Result<()> {
    let mut rows = db.prepare(
        "SELECT id, changed, document FROM novels WHERE author=? ORDER BY changed DESC,rowid DESC",
    )?;
    let mut novels = rows.query([author])?;
    let mut shelf = vec![];
    let mut recent = vec![];
    let mut unwritten = vec![];
    let mut relationship = false;
    let mut manuscript = false;
    while let Some(row) = novels.next()? {
        let id: String = row.get(0)?;
        let changed: i64 = row.get(1)?;
        let doc: ShelfItem =
            serde_json::from_str(row.get_ref(2)?.as_str().map_err(Error::internal)?)
                .map_err(Error::internal)?;
        relationship |= !doc.links.is_empty();
        let mut total = 0;
        for chapter in &doc.chapters {
            let words = chapter.body.split_whitespace().count();
            total += words;
            let selected = data["last"]["novel"] == id && data["last"]["chapter"] == chapter.id;
            // A new manuscript may only have chapter outlines. Keep those
            // available to open without treating guidance as written text.
            if !selected && words == 0 && unwritten.len() >= 12 {
                continue;
            }
            let preview = if words > 0 {
                chapter.body.trim()
            } else {
                chapter.description.as_deref().unwrap_or_default().trim()
            };
            let entry = json!({"novel":id,"title":doc.title,"chapter":chapter.id,
                "chapterTitle":chapter.title,"edited":chapter.edited.unwrap_or(changed*1000),
                "words":words,"excerpt":preview.chars().take(360).collect::<String>()});
            if !selected && words == 0 {
                unwritten.push(entry);
                continue;
            }
            if selected {
                data["last"] = entry.clone();
            }
            recent.push(entry);
        }
        manuscript |= total > 0;
        let mut item = json!({"id":id,"title":doc.title,"genre":doc.genre,"synopsis":doc.synopsis,
            "changed":changed,"chapters":doc.chapters.len(),"words":total,"characters":doc.characters.len()});
        if let Some(c) = doc.characters.first() {
            item["spotlight"] = json!({"name":c.name,"role":c.role,"bio":c.bio.chars().take(600).collect::<String>()});
        }
        if let Some(cover) = doc.cover {
            item["cover"] = json!(cover);
        }
        shelf.push(item);
    }
    recent.sort_by_key(|c| std::cmp::Reverse(c["edited"].as_i64()));
    // Unedited chapters follow in shelf and manuscript order, even if a
    // creation timestamp on the last outline is a few milliseconds later.
    recent.extend(unwritten);
    recent.truncate(12);
    data["shelf"] = Value::Array(shelf);
    data["recent"] = Value::Array(recent);
    data["relationship"] = json!(relationship);
    data["milestones"]["manuscript"] = json!(manuscript);
    Ok(())
}

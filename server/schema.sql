PRAGMA journal_mode=WAL;
PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS studio_preferences (
    author INTEGER PRIMARY KEY REFERENCES authors(id) ON DELETE CASCADE,
    options TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS authors (
    id INTEGER PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    password_hash TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
    token BLOB PRIMARY KEY,
    author INTEGER NOT NULL REFERENCES authors(id) ON DELETE CASCADE,
    expires INTEGER NOT NULL
);
-- Studio layouts and global notes are separate from manuscript revisions.
CREATE TABLE IF NOT EXISTS studio_items (
    author INTEGER NOT NULL REFERENCES authors(id) ON DELETE CASCADE,
    kind TEXT NOT NULL,
    item_id TEXT NOT NULL,
    revision INTEGER NOT NULL,
    content TEXT NOT NULL,
    PRIMARY KEY(author,kind,item_id)
);
CREATE TABLE IF NOT EXISTS novels (
    id TEXT PRIMARY KEY,
    author INTEGER NOT NULL REFERENCES authors(id) ON DELETE CASCADE,
    revision INTEGER NOT NULL DEFAULT 1,
    changed INTEGER NOT NULL,
    title TEXT NOT NULL,
    document TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS novels_by_author ON novels(author, changed DESC);
CREATE TABLE IF NOT EXISTS editions (
    author INTEGER NOT NULL REFERENCES authors(id) ON DELETE CASCADE,
    source TEXT NOT NULL,
    plan TEXT NOT NULL CHECK(plan IN ('wanderer','storyteller','legend')),
    until INTEGER,
    checkout TEXT,
    customer TEXT,
    PRIMARY KEY(author,source)
);
CREATE TABLE IF NOT EXISTS bookplates (
    author INTEGER PRIMARY KEY REFERENCES authors(id) ON DELETE CASCADE,
    preferences TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS story_maps (
    novel TEXT PRIMARY KEY REFERENCES novels(id) ON DELETE CASCADE,
    revision INTEGER NOT NULL,
    content TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS daily_drafts (
    novel TEXT NOT NULL REFERENCES novels(id) ON DELETE CASCADE,
    chapter TEXT NOT NULL,
    day TEXT NOT NULL,
    body TEXT NOT NULL,
    PRIMARY KEY(novel,chapter,day)
);
CREATE TABLE IF NOT EXISTS password_resets (
    token BLOB PRIMARY KEY, author INTEGER NOT NULL REFERENCES authors(id), expires INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS google_accounts (
    subject TEXT PRIMARY KEY, author INTEGER NOT NULL UNIQUE REFERENCES authors(id)
);
CREATE TABLE IF NOT EXISTS onboarding (
    author INTEGER PRIMARY KEY REFERENCES authors(id),
    experience TEXT NOT NULL, focus TEXT NOT NULL, first_novel TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS writing_preferences (
    author INTEGER PRIMARY KEY REFERENCES onboarding(author) ON DELETE CASCADE,
    answers TEXT NOT NULL,
    created_novel INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS onboarding_drafts (
    author INTEGER PRIMARY KEY REFERENCES authors(id) ON DELETE CASCADE,
    revision INTEGER NOT NULL,
    step INTEGER NOT NULL,
    answers TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS feedback (id INTEGER PRIMARY KEY, idea TEXT NOT NULL UNIQUE, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS writing_days (
    author INTEGER NOT NULL REFERENCES authors(id) ON DELETE CASCADE,
    day TEXT NOT NULL,
    words INTEGER NOT NULL,
    novel TEXT NOT NULL,
    chapter TEXT NOT NULL,
    PRIMARY KEY (author,day)
);
CREATE TABLE IF NOT EXISTS home_layout (
    author INTEGER PRIMARY KEY REFERENCES authors(id) ON DELETE CASCADE,
    widgets TEXT NOT NULL
);
-- Kept separate so legacy clients can still read and write their widget list.
CREATE TABLE IF NOT EXISTS desks (
    author INTEGER PRIMARY KEY REFERENCES authors(id) ON DELETE CASCADE,
    settings TEXT NOT NULL
);
-- writing_days has no input provenance. Never backfill those rows as typed.
CREATE TABLE IF NOT EXISTS writing_activity (
    author INTEGER NOT NULL REFERENCES authors(id) ON DELETE CASCADE,
    day TEXT NOT NULL,
    typed INTEGER NOT NULL,
    pasted INTEGER NOT NULL,
    active_ms INTEGER NOT NULL,
    added INTEGER NOT NULL,
    PRIMARY KEY (author,day)
);
-- One row per writing session: when, how long and how many words, never the text.
-- A deleted novel keeps its rows, so past totals stay true.
CREATE TABLE IF NOT EXISTS writing_sessions (
    author INTEGER NOT NULL REFERENCES authors(id) ON DELETE CASCADE,
    novel TEXT NOT NULL,
    started INTEGER NOT NULL,
    words INTEGER NOT NULL,
    active_ms INTEGER NOT NULL,
    PRIMARY KEY (author,novel,started)
);
CREATE TABLE IF NOT EXISTS account_details (
    author INTEGER PRIMARY KEY REFERENCES authors(id) ON DELETE CASCADE,
    gender TEXT NOT NULL DEFAULT '',
    photo TEXT NOT NULL DEFAULT '',
    revision INTEGER NOT NULL DEFAULT 0,
    delete_after INTEGER
);
CREATE UNIQUE INDEX IF NOT EXISTS unique_handle ON studio_items(
    lower(json_extract(content, '$.username'))
) WHERE kind='author' AND json_extract(content,'$.username') <> '';
CREATE TABLE IF NOT EXISTS author_links (
    sender INTEGER NOT NULL REFERENCES authors(id) ON DELETE CASCADE,
    recipient INTEGER NOT NULL REFERENCES authors(id) ON DELETE CASCADE,
    status TEXT NOT NULL CHECK(status IN ('pending','friends','blocked')),
    PRIMARY KEY(sender,recipient), CHECK(sender <> recipient)
);
CREATE TABLE IF NOT EXISTS recovered_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    author INTEGER NOT NULL REFERENCES authors(id) ON DELETE CASCADE,
    novel TEXT NOT NULL,
    kind TEXT NOT NULL,
    title TEXT NOT NULL,
    deleted INTEGER DEFAULT (unixepoch()),
    expires INTEGER NOT NULL,
    data TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS recovery_by_owner ON recovered_items(author,id);
CREATE TABLE IF NOT EXISTS edition_events (
    author INTEGER NOT NULL REFERENCES authors(id) ON DELETE CASCADE,
    source TEXT NOT NULL, plan TEXT NOT NULL, changed INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE TRIGGER IF NOT EXISTS edition_start AFTER INSERT ON editions WHEN NEW.plan != 'wanderer'
BEGIN
    INSERT INTO edition_events(author,source,plan) VALUES (NEW.author,NEW.source,NEW.plan);
END;
CREATE TRIGGER IF NOT EXISTS edition_change AFTER UPDATE OF plan,until ON editions
WHEN OLD.plan <> NEW.plan OR OLD.until IS NOT NEW.until
BEGIN
    INSERT INTO edition_events(author,source,plan) VALUES (NEW.author,NEW.source,NEW.plan);
END;

CREATE TABLE IF NOT EXISTS streak_pauses (
    author INTEGER NOT NULL REFERENCES authors(id) ON DELETE CASCADE,
    start_day TEXT NOT NULL,
    end_day TEXT,
    PRIMARY KEY (author,start_day)
);
CREATE TABLE IF NOT EXISTS book_guests (
    novel TEXT NOT NULL REFERENCES novels(id) ON DELETE CASCADE,
    guest INTEGER NOT NULL REFERENCES authors(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK(role IN ('reading','editing')),
    PRIMARY KEY(novel,guest)
);
CREATE TABLE IF NOT EXISTS book_notes (
    id INTEGER PRIMARY KEY,
    novel TEXT NOT NULL REFERENCES novels(id) ON DELETE CASCADE,
    guest INTEGER NOT NULL REFERENCES authors(id) ON DELETE CASCADE,
    chapter TEXT NOT NULL,
    body TEXT NOT NULL,
    created INTEGER NOT NULL DEFAULT (unixepoch())
);
-- Unfriending or blocking ends every share between the two authors.
CREATE TRIGGER IF NOT EXISTS unshare AFTER DELETE ON author_links
BEGIN
    DELETE FROM book_guests WHERE
        (guest=OLD.sender AND novel IN (SELECT id FROM novels WHERE author=OLD.recipient)) OR
        (guest=OLD.recipient AND novel IN (SELECT id FROM novels WHERE author=OLD.sender));
END;

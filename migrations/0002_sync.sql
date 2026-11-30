-- Diary entries already synced from the friend's RSS feed (so the weekly sync only adds what's new).
CREATE TABLE IF NOT EXISTS synced (entry TEXT PRIMARY KEY, synced_at TEXT NOT NULL DEFAULT (datetime('now')));

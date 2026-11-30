-- Your friend's Letterboxd library (matched to TMDB), their lists and reviews, and movie-night votes.
CREATE TABLE IF NOT EXISTS films (
  key TEXT PRIMARY KEY,               -- the film's Letterboxd URI id (boxd.it/xxxx)
  tmdb_id TEXT, title TEXT NOT NULL, year INTEGER, rating REAL, liked INTEGER NOT NULL DEFAULT 0,
  ord INTEGER,                        -- 0 = most recently watched; NULL = watchlist only
  movie TEXT, genres TEXT, updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS films_tmdb ON films (tmdb_id);
CREATE INDEX IF NOT EXISTS films_rating ON films (rating);
CREATE TABLE IF NOT EXISTS lists (list TEXT NOT NULL, pos INTEGER NOT NULL, key TEXT NOT NULL, PRIMARY KEY (list, pos));
CREATE TABLE IF NOT EXISTS reviews (key TEXT PRIMARY KEY, review TEXT, watched TEXT, rating REAL);
CREATE TABLE IF NOT EXISTS votes (
  code TEXT PRIMARY KEY, title TEXT NOT NULL, movies TEXT NOT NULL, host_key TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS ballots (
  id INTEGER PRIMARY KEY AUTOINCREMENT, vote TEXT NOT NULL, name TEXT NOT NULL, movie TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS ballots_vote ON ballots (vote, id);

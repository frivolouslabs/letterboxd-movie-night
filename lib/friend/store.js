// The friend's library in D1: films (with the matched TMDB movie), their lists, and their reviews.
import { matchFilm } from "./match.js";

const genreKey = (m) => (m?.genres?.length ? "|" + m.genres.join("|") + "|" : null);
// seen: watched films have an ord (or a rating/review); watchlist-only films don't.
export const withFriend = (movie, r) => ({
  ...movie,
  friend: { rating: r.rating ?? null, liked: Boolean(r.liked), review: r.review || "", seen: r.ord != null || r.rating != null || Boolean(r.watched) },
});

// Films already matched keep their movie; new ones are looked up on TMDB (a few per request).
export async function importFilms(env, films, { force = false } = {}) {
  const out = { matched: 0, kept: 0, missed: 0 };
  for (const f of films) {
    const have = await env.DB.prepare("SELECT movie FROM films WHERE key = ?").bind(f.key).first();
    if (have && (have.movie || !force)) {
      await env.DB.prepare("UPDATE films SET title = ?, year = ?, rating = ?, liked = ?, ord = ?, updated_at = datetime('now') WHERE key = ?")
        .bind(f.title, f.year ?? null, f.rating ?? null, f.liked ? 1 : 0, f.ord ?? null, f.key).run();
      out.kept++;
      continue;
    }
    let movie = null;
    try { movie = await matchFilm(env, f); } catch { movie = null; }
    movie ? out.matched++ : out.missed++;
    await env.DB.prepare(`INSERT INTO films (key, tmdb_id, title, year, rating, liked, ord, movie, genres) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(key) DO UPDATE SET tmdb_id = excluded.tmdb_id, title = excluded.title, year = excluded.year, rating = excluded.rating,
        liked = excluded.liked, ord = excluded.ord, movie = excluded.movie, genres = excluded.genres, updated_at = datetime('now')`)
      .bind(f.key, movie?.id ?? null, f.title, f.year ?? null, f.rating ?? null, f.liked ? 1 : 0, f.ord ?? null, movie ? JSON.stringify(movie) : null, genreKey(movie)).run();
  }
  return out;
}

export async function setList(env, name, keys) {
  await env.DB.prepare("DELETE FROM lists WHERE list = ?").bind(name).run();
  for (const [i, key] of keys.entries()) await env.DB.prepare("INSERT INTO lists (list, pos, key) VALUES (?, ?, ?)").bind(name, i, key).run();
}

export async function setReviews(env, entries) {
  for (const e of entries) {
    await env.DB.prepare(`INSERT INTO reviews (key, review, watched, rating) VALUES (?, ?, ?, ?)
      ON CONFLICT(key) DO UPDATE SET review = excluded.review, watched = excluded.watched, rating = COALESCE(excluded.rating, reviews.rating)`)
      .bind(e.key, e.review || "", e.watched || null, e.rating ?? null).run();
  }
}

const SELECT = `SELECT f.key, f.rating, f.liked, f.ord, f.movie, r.review, r.watched FROM films f LEFT JOIN reviews r ON r.key = f.key`;
const rows = (results) => results.filter((x) => x.movie).map((x) => withFriend(JSON.parse(x.movie), x));

export async function query(env, where, order, limit, ...args) {
  const { results } = await env.DB.prepare(`${SELECT} WHERE f.movie IS NOT NULL AND ${where} ORDER BY ${order} LIMIT ?`).bind(...args, limit).all();
  return rows(results);
}

export async function listFilms(env, name, limit) {
  const { results } = await env.DB.prepare(`${SELECT} JOIN lists l ON l.key = f.key WHERE l.list = ? AND f.movie IS NOT NULL ORDER BY l.pos LIMIT ?`).bind(name, limit).all();
  return rows(results);
}

export async function reviewedFilms(env, limit) {
  const { results } = await env.DB.prepare(`${SELECT} WHERE r.watched IS NOT NULL AND f.movie IS NOT NULL ORDER BY r.watched DESC LIMIT ?`).bind(limit).all();
  return rows(results);
}

export async function searchLibrary(env, q, limit = 12) {
  return query(env, "f.title LIKE ?", "f.rating IS NULL, f.rating DESC", limit, "%" + q.replace(/[%_]/g, "") + "%");
}

// Puts the friend's stars (and review) on any TMDB movies they have logged.
export async function attachFriend(env, movies) {
  if (!movies.length) return movies;
  const ids = [...new Set(movies.map((m) => m.id))];
  const { results } = await env.DB.prepare(
    `SELECT f.tmdb_id, f.rating, f.liked, f.ord, r.review, r.watched FROM films f LEFT JOIN reviews r ON r.key = f.key WHERE f.tmdb_id IN (${ids.map(() => "?").join(",")})`
  ).bind(...ids).all();
  const by = new Map(results.map((r) => [r.tmdb_id, r]));
  return movies.map((m) => (m.friend ? m : by.has(m.id) ? withFriend(m, by.get(m.id)) : m));
}

export async function libraryCount(env) {
  return (await env.DB.prepare("SELECT COUNT(*) AS n FROM films WHERE movie IS NOT NULL").first()).n;
}

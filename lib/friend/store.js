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
    if (have && !force) {
      await env.DB.prepare("UPDATE films SET title = ?, year = ?, rating = ?, liked = ?, ord = ?, updated_at = datetime('now') WHERE key = ?")
        .bind(f.title, f.year ?? null, f.rating ?? null, f.liked ? 1 : 0, f.ord ?? null, f.key).run();
      out.kept++;
      continue;
    }
    let movie = null;
    try { movie = await matchFilm(env, f); } catch (e) { movie = null; (out.errors ||= []).push(`${f.key}: ${e.message}`); }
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

// The friend's films page: everything they've watched, their reviews, or their watchlist, with filters and sorts.
const RT = "CAST(json_extract(f.movie, '$.runtime') AS INTEGER)";
const SORTS = {
  recent: "COALESCE(r.watched, '') DESC, f.ord IS NULL, f.ord",
  rating: "f.rating IS NULL, f.rating DESC, f.ord IS NULL, f.ord",
  title: "f.title COLLATE NOCASE",
  newest: "f.year IS NULL, f.year DESC, f.title COLLATE NOCASE",
  oldest: "f.year IS NULL, f.year, f.title COLLATE NOCASE",
  longest: `${RT} IS NULL, ${RT} DESC`,
  shortest: `${RT} IS NULL, ${RT}`,
};
const VIEWS = {
  watched: "(f.ord IS NOT NULL OR f.rating IS NOT NULL OR r.watched IS NOT NULL)",
  reviews: "r.review IS NOT NULL AND r.review != ''",
  watchlist: "f.key IN (SELECT key FROM lists WHERE list = 'watchlist')",
  all: "1 = 1",
};
// Filters: genre, len (short|mid|long), decade (1990), stars (5|4.5|4|3|none), cert (G|PG|PG-13|R|NR), liked (1).
function filters(q) {
  const where = [], args = [];
  if (q.genre) { where.push("f.genres LIKE ?"); args.push(`%|${q.genre}|%`); }
  if (q.len === "short") where.push(`${RT} < 90`);
  if (q.len === "mid") where.push(`${RT} BETWEEN 90 AND 120`);
  if (q.len === "long") where.push(`${RT} > 120`);
  if (/^\d{4}$/.test(q.decade || "")) { where.push("f.year BETWEEN ? AND ?"); args.push(Number(q.decade), Number(q.decade) + 9); }
  if (q.stars === "none") where.push("f.rating IS NULL");
  else if (Number(q.stars) > 0) { where.push("f.rating >= ?"); args.push(Number(q.stars)); }
  if (q.cert) { where.push("json_extract(f.movie, '$.rating') = ?"); args.push(q.cert); }
  if (q.liked === "1") where.push("f.liked = 1");
  return { sql: where.length ? " AND " + where.join(" AND ") : "", args };
}
export async function library(env, q = {}) {
  const view = VIEWS[q.view] || VIEWS.watched;
  const order = SORTS[q.sort] || SORTS.recent;
  const f = filters(q);
  const base = `FROM films f LEFT JOIN reviews r ON r.key = f.key WHERE f.movie IS NOT NULL AND ${view}${f.sql}`;
  const [{ results }, total] = await Promise.all([
    env.DB.prepare(`SELECT f.key, f.rating, f.liked, f.ord, f.movie, r.review, r.watched ${base} ORDER BY ${order} LIMIT ? OFFSET ?`).bind(...f.args, q.limit || 60, q.offset || 0).all(),
    env.DB.prepare(`SELECT COUNT(*) AS n ${base}`).bind(...f.args).first(),
  ]);
  return { movies: rows(results), total: total.n };
}

// What the filter menus can offer: the genres, decades and US ratings in the library.
export async function libraryFacets(env) {
  const { results } = await env.DB.prepare("SELECT genres, year, json_extract(movie, '$.rating') AS cert FROM films WHERE movie IS NOT NULL").all();
  const genres = new Map(), decades = new Set(), certs = new Set();
  for (const r of results) {
    for (const g of (r.genres || "").split("|").filter(Boolean)) genres.set(g, (genres.get(g) || 0) + 1);
    if (r.year) decades.add(Math.floor(r.year / 10) * 10);
    if (r.cert) certs.add(r.cert);
  }
  const ORDER = ["G", "PG", "PG-13", "R", "NC-17", "NR"];
  return {
    genres: [...genres].sort((a, b) => b[1] - a[1]).map(([g]) => g),
    decades: [...decades].sort((a, b) => b - a),
    certs: [...certs].sort((a, b) => (ORDER.indexOf(a) + 99) % 99 - (ORDER.indexOf(b) + 99) % 99),
  };
}

// Weekly sync from the friend's diary RSS: new watches go to the front of "recently watched", with rating and review.
// Each diary entry (film + watched date) is applied once; films are found by TMDB id, so nothing is doubled.
export async function syncDiary(env, entries) {
  const out = { added: 0, updated: 0, skipped: 0 };
  const fresh = [];
  for (const e of entries) {
    if (!e.tmdbId) { out.skipped++; continue; }
    const id = `${e.slug}|${e.watched || ""}`;
    if (await env.DB.prepare("SELECT 1 FROM synced WHERE entry = ?").bind(id).first()) { out.skipped++; continue; }
    fresh.push({ ...e, id });
  }
  // Oldest first, so the newest watch ends up at the front.
  fresh.sort((a, b) => String(a.watched || "").localeCompare(String(b.watched || "")));
  for (const e of fresh) {
    const { m } = await env.DB.prepare("SELECT COALESCE(MIN(ord), 0) - 1 AS m FROM films").first();
    const tmdbId = String(e.tmdbId);
    const have = await env.DB.prepare("SELECT key FROM films WHERE tmdb_id = ? OR tmdb_id = ?").bind(tmdbId, "tv-" + tmdbId).first();
    let key = have?.key;
    if (key) {
      await env.DB.prepare("UPDATE films SET ord = ?, rating = COALESCE(?, rating), updated_at = datetime('now') WHERE key = ?").bind(m, e.rating ?? null, key).run();
      out.updated++;
    } else {
      key = "rss:" + e.slug;
      const r = await importFilms(env, [{ key, title: e.title, year: e.year, rating: e.rating, tmdbId, ord: m }], { force: true });
      if (!r.matched) { out.skipped++; continue; }
      out.added++;
    }
    if (e.review) await setReviews(env, [{ key, review: e.review, watched: e.watched, rating: e.rating }]);
    else if (e.watched) await env.DB.prepare("INSERT INTO reviews (key, review, watched, rating) VALUES (?, '', ?, ?) ON CONFLICT(key) DO UPDATE SET watched = excluded.watched").bind(key, e.watched, e.rating ?? null).run();
    await env.DB.prepare("INSERT OR IGNORE INTO synced (entry) VALUES (?)").bind(e.id).run();
  }
  return out;
}

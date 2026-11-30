// Home rows: your friend's Letterboxd rows mixed with the usual streaming rails.
import config from "../../config.js";
import { tmdbList, similarMovies, details } from "../core/tmdb.js";
import { parseRSS } from "./letterboxd.js";
import { query, listFilms, reviewedFilms, attachFriend, withFriend } from "./store.js";
import { ANY } from "./match.js";

const D = (with_genres, extra = {}) => ({ path: "/discover/movie", params: { with_genres, sort_by: "popularity.desc", "vote_count.gte": "500", ...extra } });
export const named = (t) => t.replaceAll("{friend}", config.friend);

// Rows are interleaved: the friend's, then a general rail, and so on. Lists come from config.js.
const L = Object.fromEntries(config.lists.map((l) => [l.key, l]));
const list = (key) => L[key] && { title: L[key].title, list: key, key, kind: L[key].top10 ? "top10" : "tiles" };
const extraLists = config.lists.filter((l) => !["recommend", "cry"].includes(l.key)).map((l) => list(l.key));

export const ROWS = [
  { title: "Top 10 Movies in the U.S. Today", kind: "top10", tmdb: { path: "/trending/movie/day" } },
  { title: "Recently Watched by {friend}", kind: "recent", key: "recent" },
  { title: "{friend}'s Five-Star Films", where: ["f.rating >= 5", "f.ord"], key: "five" },
  { title: "Trending This Week", tmdb: { path: "/trending/movie/week" } },
  list("recommend"),
  { title: "New Releases", tmdb: { path: "/movie/now_playing", params: { region: "US" } } },
  { title: "Because {friend} Loved", kind: "because" },
  list("cry"),
  { title: "Critically Acclaimed Dramas", tmdb: D("18", { sort_by: "vote_average.desc", "vote_count.gte": "4000" }) },
  { title: "{friend}'s Favorite Thrillers", genre: "Thriller" },
  { title: "On {friend}'s Watchlist", list: "watchlist", key: "watchlist" },
  { title: "Edge-of-Your-Seat Thrillers", tmdb: D("53") },
  ...extraLists,
  { title: "{friend}'s Favorite Comedies", genre: "Comedy" },
  { title: "Gritty Crime Stories", tmdb: D("80") },
  { title: "{friend}'s Favorite Horror", genre: "Horror" },
  { title: "Mind-Bending Sci-Fi", tmdb: D("878") },
  { title: "{friend}'s Favorite Dramas", genre: "Drama" },
  { title: "Late-Night Horror", tmdb: D("27") },
  { title: "{friend}'s 4½-Star Films", where: ["f.rating = 4.5", "f.ord"] },
  { title: "Romantic Comedies", tmdb: D("10749,35") },
  { title: "{friend}'s Favorite Sci-Fi", genre: "Science Fiction" },
].filter(Boolean);

// Every row has its own page: /c/<slug> (e.g. /c/alexs-five-star-films).
export const slugify = (t) => t.toLowerCase().replace(/['’]/g, "").replace(/½/g, "-half").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
for (const r of ROWS) r.slug = slugify(named(r.title));
export const rowBySlug = (slug) => ROWS.findIndex((r) => r.slug === slug);

// The diary: read live from the public RSS feed (cached an hour), falling back to imported reviews.
export async function recentFromRSS(env, limit) {
  const r = await fetch(`https://letterboxd.com/${config.letterboxdUser}/rss/`, { cf: { cacheTtl: 3600, cacheEverything: true } });
  if (!r.ok) throw new Error("rss " + r.status);
  const seen = new Set();
  const items = parseRSS(await r.text()).filter((e) => e.tmdbId && !seen.has(e.slug) && seen.add(e.slug)).slice(0, limit);
  const movies = await Promise.all(items.map(async (e) => {
    const m = await details(env, e.tmdbId, ANY).catch(() => null);
    return m && withFriend(m, e);
  }));
  return movies.filter(Boolean);
}

async function seed(env) {
  const [m] = await query(env, "f.rating >= 4.5 AND r.watched IS NOT NULL", "r.watched DESC", 1);
  return m || (await query(env, "f.rating >= 5", "f.ord", 1))[0];
}

export async function row(env, i, { limit = 16 } = {}) {
  const def = ROWS[i];
  if (!def) return null;
  const out = { title: named(def.title), kind: def.kind === "top10" ? "top10" : "tiles", key: def.key || null, slug: def.slug, movies: [] };
  const n = def.kind === "top10" ? 10 : limit;
  if (def.tmdb) out.movies = await attachFriend(env, await tmdbList(env, def.tmdb.path, def.tmdb.params, { limit: n }));
  else if (def.list) out.movies = await listFilms(env, def.list, n);
  else if (def.where) out.movies = await query(env, def.where[0], def.where[1], n);
  else if (def.genre) out.movies = await query(env, "f.rating >= 4 AND f.genres LIKE ?", "f.rating DESC, f.ord", n, `%|${def.genre}|%`);
  else if (def.kind === "recent") {
    try { out.movies = await recentFromRSS(env, n); } catch { out.movies = []; }
    if (out.movies.length < 4) out.movies = await reviewedFilms(env, n);
  } else if (def.kind === "because") {
    const s = await seed(env);
    if (s) {
      out.title = named(`Because {friend} Loved ${s.title}`);
      out.movies = await attachFriend(env, await similarMovies(env, s.id, ANY));
    }
  }
  return out;
}

// The collection tiles under the banner, with how many movies each has (empty ones hide).
export async function collections(env) {
  const n = async (sql, ...a) => (await env.DB.prepare(sql).bind(...a).first())?.n ?? 0;
  const keyed = ROWS.map((r, i) => r.key && { key: r.key, row: i, title: named(r.title), slug: r.slug }).filter(Boolean);
  return Promise.all(keyed.map(async (c) => {
    const def = ROWS[c.row];
    const count = c.key === "five" ? await n("SELECT COUNT(*) AS n FROM films WHERE rating >= 5 AND movie IS NOT NULL")
      : c.key === "recent" ? await n("SELECT COUNT(*) AS n FROM reviews r JOIN films f ON f.key = r.key WHERE f.movie IS NOT NULL") + 4
      : await n("SELECT COUNT(*) AS n FROM lists l JOIN films f ON f.key = l.key WHERE l.list = ? AND f.movie IS NOT NULL", def.list);
    return { ...c, count };
  }));
}

// Finds a Letterboxd film on TMDB (any rating). Strict: an exact title (or "Title: Subtitle") near the right year,
// then TV (miniseries and specials are on Letterboxd too). No match is better than a wrong one.
import { details, tmdb } from "../core/tmdb.js";

export const ANY = { allowed: null };
export const norm = (s) => String(s || "").toLowerCase().normalize("NFKD").replace(/&/g, "and").replace(/[^\p{L}\p{N}]+/gu, "");
// Looser: ignores a leading "the"/"a" and British spellings ("Three Colours" = "Three Colors").
const loose = (s) => norm(String(s || "").replace(/^\s*(the|a|an)\s+/i, "")).replace(/colour/g, "color").replace(/favourite/g, "favorite").replace(/theatre/g, "theater");
const yearOf = (d) => Number(String(d || "").slice(0, 4)) || null;

// Results whose title is the film's title, or the title plus a subtitle, near the year; closest year first.
export function candidates(results, title, year, { nameKey = "title", dateKey = "release_date" } = {}) {
  const want = norm(title);
  const fits = (r) => {
    const names = [r[nameKey], r["original_" + nameKey]].filter(Boolean);
    const lw = loose(title);
    // Same title, or the friend's title plus more (a subtitle or "Part One"), ignoring punctuation and a leading "The".
    return names.some((n) => norm(n) === want || loose(n) === lw || (lw.length >= 6 && loose(n).startsWith(lw)));
  };
  const gap = (r) => (year && yearOf(r[dateKey]) ? Math.abs(yearOf(r[dateKey]) - year) : 0);
  return results.filter((r) => fits(r) && gap(r) <= 2).sort((a, b) => gap(a) - gap(b) || (norm(a[nameKey]) === want ? -1 : 1));
}
export const pick = (...a) => candidates(...a)[0] || null;

export async function matchFilm(env, { title, year, tmdbId }) {
  if (tmdbId) return details(env, tmdbId, ANY);
  if (!title) return null;
  const movies = new Map();
  let exactYear = [];
  for (const extra of year ? [{ primary_release_year: String(year) }, { year: String(year) }, {}] : [{}]) {
    const { results = [] } = await tmdb(env, "/search/movie", { query: title, include_adult: "false", ...extra });
    if (extra.primary_release_year) exactYear = results;
    for (const r of results) movies.set(r.id, r);
  }
  const { results: shows = [] } = await tmdb(env, "/search/tv", { query: title, include_adult: "false" }).catch(() => ({ results: [] }));
  // Movies and TV together: closest year first, then entries with a description, then the more popular one.
  const gap = (d) => (year && yearOf(d) ? Math.abs(yearOf(d) - year) : 0);
  const all = [
    ...candidates([...movies.values()], title, year).map((r) => ({ id: String(r.id), gap: gap(r.release_date), ov: Boolean(r.overview), votes: r.vote_count || 0 })),
    ...candidates(shows, title, year, { nameKey: "name", dateKey: "first_air_date" }).map((r) => ({ id: "tv-" + r.id, gap: gap(r.first_air_date), ov: Boolean(r.overview), votes: r.vote_count || 0 })),
  ].sort((a, b) => a.gap - b.gap || b.ov - a.ov || b.votes - a.votes);
  // TMDB sometimes uses another English title (an old dub name, say). If the search for that exact
  // release year finds just one movie, and nothing else fits, that's the one.
  // (Shown under the Letterboxd title, since TMDB's English title is the odd one.)
  if (!all.length && exactYear.length === 1 && yearOf(exactYear[0].release_date) === year) {
    const d = await details(env, String(exactYear[0].id), ANY).catch(() => null);
    return d && { ...d, title };
  }
  // A candidate can still be unusable (no poster); then try the next.
  for (const c of all) {
    const d = await details(env, c.id, ANY).catch(() => null);
    if (d) return d;
  }
  return null;
}

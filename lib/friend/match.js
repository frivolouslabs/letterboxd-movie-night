// Finds a Letterboxd film on TMDB (any rating).
import { details, tmdb } from "../core/tmdb.js";

export const ANY = { allowed: null };
const norm = (s) => String(s).toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}]+/gu, "");

export async function matchFilm(env, { title, year, tmdbId }) {
  if (tmdbId) return details(env, tmdbId, ANY);
  if (!title) return null;
  const tries = year ? [{ primary_release_year: String(year) }, { year: String(year) }, {}] : [{}];
  for (const extra of tries) {
    const { results = [] } = await tmdb(env, "/search/movie", { query: title, include_adult: "false", ...extra });
    if (!results.length) continue;
    const want = norm(title);
    const near = (r) => !year || Math.abs(Number((r.release_date || "").slice(0, 4)) - year) <= 1;
    const pick = results.find((r) => norm(r.title) === want && near(r))
      || results.find((r) => norm(r.original_title || "") === want && near(r))
      || (extra.primary_release_year || extra.year ? results[0] : results.find(near));
    if (pick) return details(env, pick.id, ANY);
  }
  return null;
}

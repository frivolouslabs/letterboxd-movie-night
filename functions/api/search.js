// GET /api/search?q= -> {mine, movies}: your friend's films first (with their stars), then everything else on TMDB.
import { searchMovies } from "../../lib/core/tmdb.js";
import { searchLibrary, attachFriend } from "../../lib/friend/store.js";
import { json } from "../../lib/core/votes.js";

export async function onRequestGet({ request, env }) {
  const q = (new URL(request.url).searchParams.get("q") || "").trim().slice(0, 80);
  if (q.length < 2) return json({ mine: [], movies: [] });
  const mine = await searchLibrary(env, q, 12).catch(() => []);
  let movies = [];
  try { movies = await attachFriend(env, await searchMovies(env, q)); } catch { if (!mine.length) return json({ error: "search-down" }, 503); }
  const have = new Set(mine.map((m) => m.id));
  const rest = movies.filter((m) => !have.has(m.id));
  return json({ mine: [...mine, ...rest.filter((m) => m.friend)], movies: rest.filter((m) => !m.friend) });
}

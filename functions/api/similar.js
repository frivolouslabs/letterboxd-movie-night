// GET /api/similar?id= -> {movies}: "More like this", with your friend's stars.
import { similarMovies } from "../../lib/core/tmdb.js";
import { attachFriend } from "../../lib/friend/store.js";
import { json } from "../../lib/core/votes.js";

export async function onRequestGet({ request, env }) {
  try {
    return json({ movies: await attachFriend(env, await similarMovies(env, new URL(request.url).searchParams.get("id"))) });
  } catch {
    return json({ error: "search-down" }, 503);
  }
}

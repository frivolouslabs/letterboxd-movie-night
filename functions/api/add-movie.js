// POST /api/add-movie {code, id, by?} -> {movies}: anyone with a vote's link can add a movie (up to 10).
import { makeAddMovie } from "../../lib/core/votes.js";
import { details } from "../../lib/core/tmdb.js";
import { attachFriend } from "../../lib/friend/store.js";

const getMovie = async (env, id) => {
  const m = await details(env, id);
  return m && (await attachFriend(env, [m]))[0];
};
export const onRequestPost = makeAddMovie({ getMovie, max: 10 });

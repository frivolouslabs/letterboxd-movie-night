// POST /api/votes {title, ids[]} -> {code, hostKey}; GET /api/votes?c=CODE -> {code, title, movies}
import { makeVotes } from "../../lib/core/votes.js";
import { details } from "../../lib/core/tmdb.js";
import { attachFriend } from "../../lib/friend/store.js";

// Snapshot each movie with your friend's stars and review, so the vote screens can show them.
const getMovie = async (env, id) => {
  const m = await details(env, id);
  return m && (await attachFriend(env, [m]))[0];
};
export const { onRequestGet, onRequestPost } = makeVotes({ getMovie });

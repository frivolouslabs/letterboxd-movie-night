// GET /api/library?view=watched|reviews|watchlist|all&sort=recent|rating|title|newest|oldest|longest|shortest
//     &genre=&len=short|mid|long&decade=1990&stars=5|4.5|4|3|none&cert=R&liked=1&offset=0   -> {movies, total}
// GET /api/library?facets=1 -> {genres, decades, certs}
import { library, libraryFacets } from "../../lib/friend/store.js";
import { json } from "../../lib/core/votes.js";

export async function onRequestGet({ request, env }) {
  const u = Object.fromEntries(new URL(request.url).searchParams);
  try {
    if (u.facets) return json(await libraryFacets(env));
    return json(await library(env, { ...u, limit: 60, offset: Math.max(0, Number(u.offset) || 0) }));
  } catch {
    return json({ error: "library-down" }, 503);
  }
}

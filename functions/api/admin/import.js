// POST /api/admin/import (header x-admin-key: the ADMIN_KEY secret) {films?, lists?, reviews?, force?}
// Used by scripts/import-letterboxd.mjs. At most 10 films per call (each new one costs a few TMDB lookups).
import { importFilms, setList, setReviews, libraryCount } from "../../../lib/friend/store.js";
import { json } from "../../../lib/core/votes.js";

export async function onRequestPost({ request, env }) {
  const key = request.headers.get("x-admin-key") || "";
  if (!env.ADMIN_KEY || key !== env.ADMIN_KEY) return json({ error: "forbidden" }, 403);
  let body;
  try { body = await request.json(); } catch { return json({ error: "bad json" }, 400); }
  const films = Array.isArray(body.films) ? body.films.slice(0, 10) : [];
  const out = films.length ? await importFilms(env, films, { force: Boolean(body.force) }) : {};
  for (const [name, keys] of Object.entries(body.lists || {})) if (Array.isArray(keys)) await setList(env, name, keys.map(String));
  if (Array.isArray(body.reviews)) await setReviews(env, body.reviews);
  return json({ ...out, library: await libraryCount(env) });
}

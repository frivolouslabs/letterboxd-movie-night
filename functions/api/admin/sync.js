// POST /api/admin/sync (header x-admin-key: the ADMIN_KEY secret) -> {added, updated, skipped, entries, library}
// Pulls new watches from the friend's public diary RSS. Called weekly by the Worker in workers/weekly-sync.
import config from "../../../config.js";
import { parseRSS } from "../../../lib/friend/letterboxd.js";
import { syncDiary, libraryCount } from "../../../lib/friend/store.js";
import { json } from "../../../lib/core/votes.js";

export async function onRequestPost({ request, env }) {
  if (!env.ADMIN_KEY || request.headers.get("x-admin-key") !== env.ADMIN_KEY) return json({ error: "forbidden" }, 403);
  const r = await fetch(`https://letterboxd.com/${config.letterboxdUser}/rss/`, { cf: { cacheTtl: 0 } });
  if (!r.ok) return json({ error: `letterboxd rss ${r.status}` }, 502);
  const entries = parseRSS(await r.text());
  return json({ ...(await syncDiary(env, entries)), entries: entries.length, library: await libraryCount(env) });
}

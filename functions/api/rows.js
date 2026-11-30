// GET /api/rows?row=N[&limit=60] -> {row, total[, collections]}. One row per request; cached at the edge for an hour.
import { row as getRow, ROWS, collections } from "../../lib/friend/rows.js";
import { json } from "../../lib/core/votes.js";

export async function onRequestGet({ request, env, waitUntil }) {
  const u = new URL(request.url);
  const i = Number(u.searchParams.get("row") || 0);
  const limit = Math.min(60, Math.max(4, Number(u.searchParams.get("limit") || 16)));
  if (!Number.isInteger(i) || i < 0) return json({ error: "bad row" }, 400);
  if (i >= ROWS.length) return json({ done: true, total: ROWS.length });
  const key = new Request(new URL(`/api/rows?v=1&row=${i}&limit=${limit}`, request.url));
  const hit = await caches.default.match(key);
  if (hit) return hit;
  let row, colls;
  try { row = await getRow(env, i, { limit }); colls = i === 0 ? await collections(env) : undefined; } catch { return json({ error: "rows-down" }, 503); }
  const res = new Response(JSON.stringify({ row, total: ROWS.length, collections: colls }), {
    headers: { "content-type": "application/json", "cache-control": "public, max-age=3600" },
  });
  if (row.movies.length) waitUntil(caches.default.put(key, res.clone()));
  return res;
}

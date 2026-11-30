// Movie-night votes: a host picks 2–6 movies and gets a short code; everyone casts one named ballot.
import { details } from "./tmdb.js";
import { newCode, normCode } from "./codes.js";

export const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

export async function loadVote(env, code) {
  const row = await env.DB.prepare("SELECT code, title, movies FROM votes WHERE code = ?").bind(code).first();
  return row && { code: row.code, title: row.title, movies: JSON.parse(row.movies) };
}

const hostKey = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");

// getMovie(env, id) -> movie | null decides what may go in a vote (and what's snapshotted with it).
export function makeVotes({ getMovie = (env, id) => details(env, id) } = {}) {
  return {
    async onRequestGet({ request, env }) {
      const code = normCode(new URL(request.url).searchParams.get("c"));
      const vote = code && (await loadVote(env, code));
      return vote ? json(vote) : json({ error: "no such vote" }, 404);
    },
    async onRequestPost({ request, env }) {
      let body;
      try { body = await request.json(); } catch { return json({ error: "bad json" }, 400); }
      const ids = Array.isArray(body.ids) ? body.ids.map(String) : [];
      if (ids.length < 2 || ids.length > 6 || new Set(ids).size !== ids.length) return json({ error: "pick 2 to 6 movies" }, 400);
      const title = String(body.title || "").trim().slice(0, 40) || "Movie Night";
      let movies;
      try { movies = await Promise.all(ids.map((id) => getMovie(env, id))); } catch { return json({ error: "search-down" }, 503); }
      if (movies.some((m) => !m)) return json({ error: "movie not found" }, 400);
      const key = hostKey();
      for (let i = 0; i < 5; i++) {
        const code = newCode();
        try {
          await env.DB.prepare("INSERT INTO votes (code, title, movies, host_key) VALUES (?, ?, ?, ?)").bind(code, title, JSON.stringify(movies), key).run();
          return json({ code, hostKey: key }, 201);
        } catch (e) {
          if (!/UNIQUE|constraint/i.test(String(e))) throw e;
        }
      }
      return json({ error: "try again" }, 500);
    },
  };
}

export const ballots = {
  // GET ?show=CODE -> {tickets, counts, total}
  async onRequestGet({ request, env }) {
    const code = normCode(new URL(request.url).searchParams.get("show"));
    const vote = code && (await loadVote(env, code));
    if (!vote) return json({ error: "no such vote" }, code ? 404 : 400);
    const { results } = await env.DB.prepare("SELECT id, name, movie, created_at FROM ballots WHERE vote = ? ORDER BY id").bind(code).all();
    const counts = Object.fromEntries(vote.movies.map((m) => [m.id, 0]));
    for (const t of results) if (t.movie in counts) counts[t.movie]++;
    return json({ show: code, tickets: results, counts, total: results.length });
  },
  // POST {show, name, movie} -> {ticket: {id, name, movie}}  (id counts from 1 in each vote)
  async onRequestPost({ request, env }) {
    let body;
    try { body = await request.json(); } catch { return json({ error: "bad json" }, 400); }
    const code = normCode(body.show);
    const name = String(body.name || "").trim().slice(0, 30);
    const movie = String(body.movie || "");
    const vote = code && (await loadVote(env, code));
    if (!vote || !name || !vote.movies.some((m) => m.id === movie)) return json({ error: "missing name or movie" }, 400);
    const row = await env.DB.prepare("INSERT INTO ballots (vote, name, movie) VALUES (?, ?, ?) RETURNING id, name, movie").bind(code, name, movie).first();
    const { n } = await env.DB.prepare("SELECT COUNT(*) AS n FROM ballots WHERE vote = ? AND id <= ?").bind(code, row.id).first();
    return json({ ticket: { ...row, id: n } }, 201);
  },
};

// Anyone with a vote's link can add a movie to it, up to `max`. Safe against two people adding at once.
export function makeAddMovie({ getMovie = (env, id) => details(env, id), max = 10 } = {}) {
  return async function onRequestPost({ request, env }) {
    let body;
    try { body = await request.json(); } catch { return json({ error: "bad json" }, 400); }
    const code = normCode(body.code);
    const id = String(body.id || "");
    const by = String(body.by || "").trim().slice(0, 30);
    if (!code || !/^\d{1,9}$/.test(id)) return json({ error: "bad request" }, 400);
    let movie = null;
    for (let attempt = 0; attempt < 4; attempt++) {
      const row = await env.DB.prepare("SELECT movies FROM votes WHERE code = ?").bind(code).first();
      if (!row) return json({ error: "no such vote" }, 404);
      const movies = JSON.parse(row.movies);
      if (movies.some((m) => m.id === id)) return json({ error: "already in the vote", movies }, 409);
      if (movies.length >= max) return json({ error: `a vote can have up to ${max} movies`, movies }, 409);
      if (!movie) {
        try { movie = await getMovie(env, id); } catch { return json({ error: "search-down" }, 503); }
        if (!movie) return json({ error: "movie not found" }, 400);
        if (by) movie = { ...movie, addedBy: by };
      }
      const next = JSON.stringify([...movies, movie]);
      // Only write if nobody else changed the list since we read it; otherwise read again and retry.
      const r = await env.DB.prepare("UPDATE votes SET movies = ? WHERE code = ? AND movies = ?").bind(next, code, row.movies).run();
      if ((r.meta?.changes ?? r.changes) > 0) return json({ movies: JSON.parse(next) }, 201);
    }
    return json({ error: "busy, try again" }, 503);
  };
}

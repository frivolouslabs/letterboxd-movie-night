// Movie-night votes: a host picks 2–6 movies and gets a short code; everyone casts one named ballot.
import { details, isId } from "./tmdb.js";
import { newCode, normCode } from "./codes.js";

export const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

export async function loadVote(env, code) {
  const row = await env.DB.prepare("SELECT code, title, movies, mode, phase, pitched FROM votes WHERE code = ?").bind(code).first();
  return row && {
    code: row.code, title: row.title, movies: JSON.parse(row.movies),
    mode: row.mode || "host", phase: row.phase || "vote", pitched: row.pitched ? JSON.parse(row.pitched) : null,
  };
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
      // Final Cut ("everyone"): the host may add 0–6 picks of their own; guests pitch the rest before the shuffle.
      // Final Shot ("shot"): the host seals 2–6 movies into a pack; ripping it draws one winner at random.
      const everyone = body.mode === "everyone", shot = body.mode === "shot";
      const mode = everyone ? "everyone" : shot ? "shot" : "host";
      const phase = everyone ? "pitch" : shot ? "sealed" : "vote";
      const by = String(body.by || "").trim().slice(0, 30) || "Host";
      if ((everyone ? ids.length > 6 : ids.length < 2 || ids.length > 6) || new Set(ids).size !== ids.length) return json({ error: everyone ? "up to 6 picks to start" : "pick 2 to 6 movies" }, 400);
      const title = String(body.title || "").trim().slice(0, 40) || "Movie Night";
      let movies;
      try { movies = await Promise.all(ids.map((id) => getMovie(env, id))); } catch { return json({ error: "search-down" }, 503); }
      if (movies.some((m) => !m)) return json({ error: "movie not found" }, 400);
      const key = hostKey();
      for (let i = 0; i < 5; i++) {
        const code = newCode();
        try {
          const list = everyone ? movies.map((m) => ({ ...m, addedBy: by })) : movies;
          await env.DB.prepare("INSERT INTO votes (code, title, movies, host_key, mode, phase) VALUES (?, ?, ?, ?, ?, ?)")
            .bind(code, title, JSON.stringify(list), key, mode, phase).run();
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
    if (vote?.phase === "pitch") return json({ error: "Voting opens after the shuffle" }, 409);
    if (vote?.mode === "shot") return json({ error: "A Final Shot has no voting: rip the pack" }, 409);
    if (!vote || !name || !vote.movies.some((m) => m.id === movie)) return json({ error: "missing name or movie" }, 400);
    const row = await env.DB.prepare("INSERT INTO ballots (vote, name, movie) VALUES (?, ?, ?) RETURNING id, name, movie").bind(code, name, movie).first();
    const { n } = await env.DB.prepare("SELECT COUNT(*) AS n FROM ballots WHERE vote = ? AND id <= ?").bind(code, row.id).first();
    return json({ ticket: { ...row, id: n } }, 201);
  },
};

// Anyone with a vote's link can add a movie to it, up to `max`. In a Final Cut, each person pitches one.
export function makeAddMovie({ getMovie = (env, id) => details(env, id), max = 10, maxPitches = 20 } = {}) {
  return async function onRequestPost({ request, env }) {
    let body;
    try { body = await request.json(); } catch { return json({ error: "bad json" }, 400); }
    const code = normCode(body.code);
    const id = String(body.id || "");
    const by = String(body.by || "").trim().slice(0, 30);
    if (!code || !isId(id)) return json({ error: "bad request" }, 400);
    let movie = null;
    for (let attempt = 0; attempt < 4; attempt++) {
      const row = await env.DB.prepare("SELECT movies, mode, phase FROM votes WHERE code = ?").bind(code).first();
      if (!row) return json({ error: "no such vote" }, 404);
      if (row.mode === "shot") return json({ error: "The pack is sealed: no more movies" }, 409);
      const pitching = row.phase === "pitch";
      if (row.mode === "everyone" && !pitching) return json({ error: "Picks are closed: the shuffle already happened" }, 409);
      if (pitching && !by) return json({ error: "Type your name first, so we know whose pick it is" }, 400);
      let movies = JSON.parse(row.movies);
      // While pitching, each person has one pick: pitching again swaps it.
      if (pitching) movies = movies.filter((m) => (m.addedBy || "").toLowerCase() !== by.toLowerCase());
      if (movies.some((m) => m.id === id)) return json({ error: "already picked", movies }, 409);
      const cap = pitching ? maxPitches : max;
      if (movies.length >= cap) return json({ error: `up to ${cap} movies`, movies }, 409);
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

// Final Cut: the host shuffles the pitches down to `keep` at random, then voting opens.
export function makeShuffle({ keep = 3 } = {}) {
  return async function onRequestPost({ request, env }) {
    let body;
    try { body = await request.json(); } catch { return json({ error: "bad json" }, 400); }
    const code = normCode(body.code);
    const vote = code && (await loadVote(env, code));
    if (!vote) return json({ error: "no such vote" }, 404);
    const { host_key } = await env.DB.prepare("SELECT host_key FROM votes WHERE code = ?").bind(code).first();
    if (!host_key || body.hostKey !== host_key) return json({ error: "host only" }, 403);
    if (vote.phase !== "pitch") return json({ error: "already shuffled", movies: vote.movies, pitched: vote.pitched }, 409);
    if (vote.movies.length < 2) return json({ error: "need at least 2 picks to shuffle" }, 409);
    const pool = [...vote.movies];
    for (let i = pool.length - 1; i > 0; i--) {
      const j = crypto.getRandomValues(new Uint32Array(1))[0] % (i + 1);
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    const chosen = pool.slice(0, keep);
    await env.DB.prepare("UPDATE votes SET movies = ?, pitched = ?, phase = 'vote' WHERE code = ? AND phase = 'pitch'")
      .bind(JSON.stringify(chosen), JSON.stringify(vote.movies), code).run();
    return json({ movies: chosen, pitched: vote.movies }, 200);
  };
}

// Final Shot: the host rips the sealed pack and one movie wins at random.
// POST {code, hostKey} -> {order}: every movie, losers first (shuffled), the winner last.
// Once ripped, anyone can ask and gets the same order.
export function makeRip() {
  return async function onRequestPost({ request, env }) {
    let body;
    try { body = await request.json(); } catch { return json({ error: "bad json" }, 400); }
    const code = normCode(body.code);
    const vote = code && (await loadVote(env, code));
    if (!vote || vote.mode !== "shot") return json({ error: "no such pack" }, 404);
    if (vote.phase === "ripped") return json({ order: vote.pitched }, 200);
    const { host_key } = await env.DB.prepare("SELECT host_key FROM votes WHERE code = ?").bind(code).first();
    if (!host_key || body.hostKey !== host_key) return json({ error: "host only" }, 403);
    const rand = (n) => {
      // Rejection sampling, so every movie has exactly the same chance.
      const lim = Math.floor(0x100000000 / n) * n;
      let x;
      do x = crypto.getRandomValues(new Uint32Array(1))[0]; while (x >= lim);
      return x % n;
    };
    const pool = [...vote.movies];
    const winner = pool.splice(rand(pool.length), 1)[0];
    for (let i = pool.length - 1; i > 0; i--) { const j = rand(i + 1); [pool[i], pool[j]] = [pool[j], pool[i]]; }
    const order = [...pool, winner];
    const r = await env.DB.prepare("UPDATE votes SET pitched = ?, phase = 'ripped' WHERE code = ? AND phase = 'sealed'")
      .bind(JSON.stringify(order), code).run();
    // Two taps at once: the first rip wins, and both get its order.
    if (!((r.meta?.changes ?? r.changes) > 0)) return json({ order: (await loadVote(env, code)).pitched }, 200);
    return json({ order }, 200);
  };
}

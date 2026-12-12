import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import * as votes from "../functions/api/votes.js";
import * as tickets from "../functions/api/tickets.js";
import * as rip from "../functions/api/rip.js";
import * as importer from "../functions/api/admin/import.js";
import * as search from "../functions/api/search.js";
import { row, ROWS } from "../lib/friend/rows.js";
import { matchFilm } from "../lib/friend/match.js";
import { newCode, normCode } from "../lib/core/codes.js";

// A D1-shaped wrapper over in-memory SQLite with the real schema.
function fakeD1() {
  const db = new DatabaseSync(":memory:");
  for (const f of ["0001_init.sql", "0002_sync.sql", "0003_final_cut.sql"]) db.exec(readFileSync(new URL(`../migrations/${f}`, import.meta.url), "utf8"));
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    first: async () => db.prepare(sql).get(...args) ?? null,
    run: async () => db.prepare(sql).run(...args),
  });
  return { prepare: (sql) => stmt(sql) };
}

// A tiny fake TMDB: ids 1–99 are "Movie N"; "Heat" is 949; "Nothing" finds nothing.
const MOVIE = (id) => ({
  id, title: id === 949 ? "Heat" : "Movie " + id, release_date: id === 949 ? "1995-12-15" : "2001-01-01",
  poster_path: "/p.jpg", backdrop_path: "/b.jpg", overview: "", genres: [{ name: id % 2 ? "Thriller" : "Comedy" }],
  release_dates: { results: [{ iso_3166_1: "US", release_dates: [{ certification: "R", type: 3 }] }] },
  "watch/providers": { results: {} }, images: { logos: [] }, credits: { cast: [] },
});
let env;
beforeEach(() => {
  env = { DB: fakeD1(), TMDB_TOKEN: "t", ADMIN_KEY: "sekret" };
  globalThis.fetch = async (url) => {
    const u = new URL(url);
    if (u.pathname.endsWith("/search/movie")) {
      const q = u.searchParams.get("query");
      if (q === "Nothing") return Response.json({ results: [] });
      if (q === "Heat") return Response.json({ results: [{ id: 949, title: "Heat", release_date: "1995-12-15" }] });
      return Response.json({ results: [{ id: 7, title: q, release_date: "2001-01-01" }] });
    }
    return Response.json(MOVIE(Number(u.pathname.split("/").pop())));
  };
});
const post = (url, body, headers = {}) => new Request("https://x" + url, { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json", ...headers } });
const get = (url) => new Request("https://x" + url);
const importIt = (body, key = "sekret") => importer.onRequestPost({ request: post("/api/admin/import", body, { "x-admin-key": key }), env });

test("vote codes are 5 unambiguous characters", () => {
  for (let i = 0; i < 100; i++) assert.match(newCode(), /^[A-HJ-NP-Z2-9]{5}$/);
  assert.equal(normCode(" kq7mz "), "KQ7MZ");
  assert.equal(normCode("A0C"), null);
});

test("a vote needs 2 to 6 different movies, and anyone can cast a named ballot", async () => {
  const make = (ids) => votes.onRequestPost({ request: post("/api/votes", { title: "Friday", ids }), env });
  assert.equal((await make(["1"])).status, 400);
  assert.equal((await make(["1", "1"])).status, 400);
  assert.equal((await make(["1", "2", "3", "4", "5", "6", "7"])).status, 400);
  const { code, hostKey } = await (await make(["1", "2"])).json();
  assert.match(hostKey, /^[0-9a-f]{32}$/);
  const v = await (await votes.onRequestGet({ request: get("/api/votes?c=" + code.toLowerCase()), env })).json();
  assert.equal(v.title, "Friday");
  assert.equal(v.hostKey, undefined);
  const cast = (movie, name = "Sam") => tickets.onRequestPost({ request: post("/api/tickets", { show: code, name, movie }), env });
  assert.equal((await cast("3")).status, 400);
  assert.equal((await cast("1")).status, 201);
  assert.equal((await (await cast("2", "Kim")).json()).ticket.id, 2);
  const t = await (await tickets.onRequestGet({ request: get("/api/tickets?show=" + code), env })).json();
  assert.deepEqual([t.counts, t.total], [{ 1: 1, 2: 1 }, 2]);
});

test("the importer needs the admin key", async () => {
  assert.equal((await importIt({ films: [] }, "nope")).status, 403);
  assert.equal((await importIt({ films: [] }, "")).status, 403);
});

test("importing matches films, skips misses, and feeds the friend's rows", async () => {
  const d = await (await importIt({
    films: [
      { key: "heat", title: "Heat", year: 1995, rating: 5, ord: 0 },
      { key: "m3", title: "Movie 3", year: 2001, rating: 4.5, ord: 1 },
      { key: "nothing", title: "Nothing", year: 2010, rating: 5, ord: 2 },
    ],
    lists: { watchlist: ["m3"] },
    reviews: [{ key: "heat", review: "Perfect.", watched: "2026-01-02", rating: 5 }],
  })).json();
  assert.deepEqual([d.matched, d.missed, d.library], [2, 1, 2]);
  const five = await row(env, ROWS.findIndex((r) => r.key === "five"));
  assert.match(five.title, /Five-Star/);
  assert.deepEqual(five.movies.map((m) => [m.title, m.friend.rating, m.friend.review]), [["Heat", 5, "Perfect."]]);
  const watch = await row(env, ROWS.findIndex((r) => r.key === "watchlist"));
  assert.deepEqual(watch.movies.map((m) => m.id), ["7"]);
  const again = await (await importIt({ films: [{ key: "heat", title: "Heat", year: 1995, rating: 4, ord: 0 }] })).json();
  assert.equal(again.kept, 1);
});

test("search puts the friend's films first, with their stars", async () => {
  await importIt({ films: [{ key: "heat", title: "Heat", year: 1995, rating: 5, ord: 0 }] });
  const d = await (await search.onRequestGet({ request: get("/api/search?q=Heat"), env })).json();
  assert.equal(d.mine[0].title, "Heat");
  assert.equal(d.mine[0].friend.rating, 5);
  assert.ok(!d.movies.some((m) => m.id === "949"));
});

test("matchFilm returns null when TMDB has nothing", async () => {
  assert.equal(await matchFilm(env, { title: "Nothing", year: 2010 }), null);
});

test("anyone with the link can add movies, up to 10, with no duplicates", async () => {
  const { makeAddMovie } = await import("../lib/core/votes.js");
  const add = makeAddMovie({ getMovie: async (e, id) => ({ id, title: "Movie " + id }), max: 4 });
  const { code } = await (await votes.onRequestPost({ request: post("/api/votes", { ids: ["1", "2"] }), env })).json();
  const call = (id, by) => add({ request: post("/api/add-movie", { code, id, by }), env });
  const r = await call("3", "Sam");
  assert.equal(r.status, 201);
  const d = await r.json();
  assert.deepEqual(d.movies.map((m) => m.id), ["1", "2", "3"]);
  assert.equal(d.movies[2].addedBy, "Sam");
  assert.equal((await call("3")).status, 409);
  assert.equal((await call("4")).status, 201);
  assert.equal((await call("5")).status, 409);
  assert.equal((await add({ request: post("/api/add-movie", { code: "ZZZZZ", id: "9" }), env })).status, 404);
});

test("the films page filters and sorts the library", async () => {
  const { library, libraryFacets } = await import("../lib/friend/store.js");
  await importIt({
    films: [
      { key: "heat", title: "Heat", year: 1995, rating: 5, ord: 0 },
      { key: "m3", title: "Movie 3", year: 2001, rating: 3, ord: 1 },
      { key: "m4", title: "Movie 4", year: 2001, rating: null, ord: null },
    ],
    lists: { watchlist: ["m4"] },
    reviews: [{ key: "m3", review: "Fine.", watched: "2026-01-03", rating: 3 }],
  });
  const ids = async (q) => (await library(env, q)).movies.map((m) => m.title);
  // (The fake TMDB matches "Movie 3" and "Movie 4" to its "Movie 7".)
  assert.deepEqual(await ids({ view: "watched", sort: "rating" }), ["Heat", "Movie 7"]);
  assert.deepEqual(await ids({ view: "reviews" }), ["Movie 7"]);
  assert.equal((await library(env, { view: "watchlist" })).total, 1);
  assert.deepEqual(await ids({ view: "watched", decade: "1990" }), ["Heat"]);
  assert.deepEqual(await ids({ view: "watched", stars: "4" }), ["Heat"]);
  assert.deepEqual(await ids({ view: "all", genre: "Thriller", sort: "title" }), ["Heat", "Movie 7", "Movie 7"]);
  const f = await libraryFacets(env);
  assert.deepEqual(f.decades, [2000, 1990]);
});

test("every row has a page address", () => {
  const slugs = ROWS.map((r) => r.slug);
  assert.equal(new Set(slugs).size, slugs.length);
  assert.ok(slugs.every((s) => /^[a-z0-9-]+$/.test(s)));
});

test("matching is strict: exact titles or 'Title: Subtitle', never a near miss", async () => {
  const { pick } = await import("../lib/friend/match.js");
  const rs = [
    { id: 1, title: "Behind Over the Garden Wall", release_date: "2015-01-01" },
    { id: 2, title: "Let the Canary Sing", release_date: "2023-01-01" },
    { id: 3, title: "Wake Up Dead Man: A Knives Out Mystery", release_date: "2025-11-26" },
    { id: 4, title: "Sing Sing", release_date: "2024-07-12" },
  ];
  assert.equal(pick(rs, "Over the Garden Wall", 2014), null);
  assert.equal(pick(rs, "Sing Sing", 2023)?.id, 4);
  assert.equal(pick(rs, "Wake Up Dead Man", 2025)?.id, 3);
});

test("matchFilm prefers the exact year and a real entry, movie or TV", async () => {
  const orig = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const u = new URL(url);
    if (u.pathname.endsWith("/search/movie")) return Response.json({ results: [{ id: 50, title: "Over the Garden Wall", release_date: "2016-01-01", overview: "", vote_count: 0 }] });
    if (u.pathname.endsWith("/search/tv")) return Response.json({ results: [{ id: 61617, name: "Over the Garden Wall", first_air_date: "2014-11-03", overview: "Two brothers…", vote_count: 900 }] });
    if (u.pathname.endsWith("/tv/61617")) return Response.json({ id: 61617, name: "Over the Garden Wall", first_air_date: "2014-11-03", poster_path: "/p.jpg", genres: [], episode_run_time: [11], number_of_episodes: 10 });
    return Response.json(MOVIE(Number(u.pathname.split("/").pop())));
  };
  try {
    const m = await matchFilm(env, { title: "Over the Garden Wall", year: 2014 });
    assert.deepEqual([m.id, m.kind, m.runtime], ["tv-61617", "tv", 110]);
  } finally { globalThis.fetch = orig; }
});

test("matching allows TMDB's own wording but still rejects near misses", async () => {
  const { pick } = await import("../lib/friend/match.js");
  assert.equal(pick([{ id: 1, title: "The School of Rock", release_date: "2003-10-03" }], "School of Rock", 2003)?.id, 1);
  assert.equal(pick([{ id: 2, title: "Three Colors: Blue", release_date: "1993-09-08" }], "Three Colours: Blue", 1993)?.id, 2);
  assert.equal(pick([{ id: 3, title: "Mission: Impossible - Dead Reckoning Part One", release_date: "2023-07-08" }], "Mission: Impossible – Dead Reckoning", 2023)?.id, 3);
  assert.equal(pick([{ id: 4, title: "Behind Over the Garden Wall", release_date: "2015-01-01" }], "Over the Garden Wall", 2014), null);
});

test("the weekly diary sync adds new watches once, updates known films, and puts them first", async () => {
  const { syncDiary, query, reviewedFilms } = await import("../lib/friend/store.js");
  await importIt({ films: [{ key: "heat", title: "Heat", year: 1995, rating: 4, ord: 0, tmdbId: "949" }] });
  const diary = [
    { slug: "heat", title: "Heat", year: 1995, rating: 5, tmdbId: "949", watched: "2026-12-05", review: "Even better." },
    { slug: "movie-12", title: "Movie 12", year: 2001, rating: 3.5, tmdbId: "12", watched: "2026-12-06", review: "" },
    { slug: "episode", title: "Episode", year: 2020, rating: 4, tmdbId: null, watched: "2026-12-04", review: "" },
  ];
  assert.deepEqual(await syncDiary(env, diary), { added: 1, updated: 1, skipped: 1 });
  assert.deepEqual(await syncDiary(env, diary), { added: 0, updated: 0, skipped: 3 });
  const first = await query(env, "1 = 1", "f.ord", 2);
  assert.deepEqual(first.map((m) => [m.id, m.friend.rating]), [["12", 3.5], ["949", 5]]);
  assert.equal((await reviewedFilms(env, 5)).find((m) => m.id === "949").friend.review, "Even better.");
});

test("the sync Worker only runs at the chosen local day and hour", async () => {
  const { local } = await import("../workers/weekly-sync/index.js");
  assert.deepEqual(local(new Date("2026-11-30T08:00:00Z"), "America/New_York"), { day: "Mon", hour: 3 });
  assert.deepEqual(local(new Date("2027-06-07T07:00:00Z"), "America/New_York"), { day: "Mon", hour: 3 });
  assert.deepEqual(local(new Date("2026-11-30T03:00:00Z"), "Europe/London"), { day: "Mon", hour: 3 });
});

test("Final Cut: one pitch each, host-only shuffle to 3, voting only after", async () => {
  const { makeAddMovie, makeShuffle } = await import("../lib/core/votes.js");
  const add = makeAddMovie({ getMovie: async (e, id) => ({ id, title: "Movie " + id }) });
  const shuffle = makeShuffle({ keep: 3 });
  const r = await votes.onRequestPost({ request: post("/api/votes", { title: "Pitch night", ids: ["1"], mode: "everyone", by: "Host" }), env });
  assert.equal(r.status, 201);
  const { code, hostKey } = await r.json();
  const pitch = (id, by) => add({ request: post("/api/add-movie", { code, id, by }), env });
  assert.equal((await pitch("2")).status, 400);
  for (const [id, by] of [["2", "Sam"], ["3", "Kim"], ["4", "Lee"], ["5", "Max"]]) assert.equal((await pitch(id, by)).status, 201);
  assert.deepEqual((await (await pitch("6", "sam")).json()).movies.map((m) => m.id), ["1", "3", "4", "5", "6"]);
  const cast = (movie) => tickets.onRequestPost({ request: post("/api/tickets", { show: code, name: "Zed", movie }), env });
  assert.equal((await cast("1")).status, 409);
  assert.equal((await shuffle({ request: post("/api/shuffle", { code, hostKey: "nope" }), env })).status, 403);
  const s = await (await shuffle({ request: post("/api/shuffle", { code, hostKey }), env })).json();
  assert.deepEqual([s.movies.length, s.pitched.length], [3, 5]);
  assert.equal((await pitch("7", "Ana")).status, 409);
  assert.equal((await cast(s.movies[0].id)).status, 201);
});

test("Final Shot: seal 2 to 6 movies, the host rips, one wins at random and the result sticks", async () => {
  const make = (ids) => votes.onRequestPost({ request: post("/api/votes", { title: "Shot", ids, mode: "shot" }), env });
  assert.equal((await make(["1"])).status, 400);
  assert.equal((await make(["1", "2", "3", "4", "5", "6", "7"])).status, 400);
  const { code, hostKey } = await (await make(["1", "3", "4", "5"])).json();
  const load = async () => (await votes.onRequestGet({ request: get("/api/votes?c=" + code), env })).json();
  let v = await load();
  assert.equal(v.mode, "shot");
  assert.equal(v.phase, "sealed");
  assert.equal(v.pitched, null); // no result until the rip
  // No voting and no extra movies in a sealed pack.
  assert.equal((await tickets.onRequestPost({ request: post("/api/tickets", { show: code, name: "Sam", movie: "1" }), env })).status, 409);
  const { makeAddMovie } = await import("../lib/core/votes.js");
  const add = makeAddMovie({ getMovie: async (e, id) => ({ id, title: "Movie " + id }) });
  assert.equal((await add({ request: post("/api/add-movie", { code, id: "2", by: "X" }), env })).status, 409);
  const ripIt = (key) => rip.onRequestPost({ request: post("/api/rip", { code, hostKey: key }), env });
  assert.equal((await ripIt("nope")).status, 403);
  const r = await ripIt(hostKey);
  assert.equal(r.status, 200);
  const { order } = await r.json();
  assert.deepEqual(order.map((m) => m.id).sort(), ["1", "3", "4", "5"]);
  v = await load();
  assert.equal(v.phase, "ripped");
  assert.deepEqual(v.pitched.map((m) => m.id), order.map((m) => m.id));
  // Ripping again (even by a guest) replays the same result.
  assert.deepEqual((await (await ripIt(undefined)).json()).order.map((m) => m.id), order.map((m) => m.id));
  // A regular vote isn't a pack.
  const plain = await (await votes.onRequestPost({ request: post("/api/votes", { ids: ["1", "2"] }), env })).json();
  assert.equal((await rip.onRequestPost({ request: post("/api/rip", plain), env })).status, 404);
});

test("Final Shot: every movie can win", async () => {
  const wins = new Set();
  for (let i = 0; i < 40 && wins.size < 3; i++) {
    const { code, hostKey } = await (await votes.onRequestPost({ request: post("/api/votes", { ids: ["1", "4", "5"], mode: "shot" }), env })).json();
    const { order } = await (await rip.onRequestPost({ request: post("/api/rip", { code, hostKey }), env })).json();
    wins.add(order.at(-1).id);
  }
  assert.equal(wins.size, 3);
});

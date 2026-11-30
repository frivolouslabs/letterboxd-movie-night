import { test } from "node:test";
import assert from "node:assert/strict";
import { parseCSV, table, filmKey, fromExport, parseRSS } from "../lib/friend/letterboxd.js";

test("parseCSV handles quotes, commas and newlines", () => {
  assert.deepEqual(parseCSV('a,b\n"x, y","say ""hi""\nthere"\n'), [["a", "b"], ["x, y", 'say "hi"\nthere']]);
  assert.deepEqual(parseCSV("﻿Name,Year\r\nHeat,1995\r\n"), [["Name", "Year"], ["Heat", "1995"]]);
});

test("table can start at a later header row (Letterboxd list files)", () => {
  const list = "Letterboxd list export v7\nDate,Name,Tags,URL,Description\n2025-01-01,Faves,,https://boxd.it/x,\n\nPosition,Name,Year,URL,Description\n2,B,2001,https://boxd.it/b,\n1,A,2000,https://boxd.it/a,\n";
  assert.deepEqual(table(list, "Position").map((r) => r.Name), ["B", "A"]);
  assert.equal(filmKey("https://boxd.it/2bYe/"), "2bYe");
});

test("fromExport merges watched, ratings, likes, reviews, watchlist and lists", () => {
  const files = {
    "watched.csv": "Date,Name,Year,Letterboxd URI\n2024-01-01,Old Film,1990,https://boxd.it/old\n2025-06-01,New Film,2025,https://boxd.it/new\n",
    "ratings.csv": "Date,Name,Year,Letterboxd URI,Rating\n2025-06-01,New Film,2025,https://boxd.it/new,4.5\n",
    "likes/films.csv": "Date,Name,Year,Letterboxd URI\n2024-01-02,Old Film,1990,https://boxd.it/old\n",
    // Review rows link to the review (boxd.it/rev1), not the film.
    "reviews.csv": 'Date,Name,Year,Letterboxd URI,Rating,Rewatch,Review,Tags,Watched Date\n2025-06-02,New Film,2025,https://boxd.it/rev1,4.5,,"Great, honestly.",,2025-06-01\n',
    "watchlist.csv": "Date,Name,Year,Letterboxd URI\n2025-07-01,Someday,2019,https://boxd.it/some\n",
    "lists/faves.csv": "Letterboxd list export v7\nDate,Name,Tags,URL,Description\n2025-01-01,Faves,,https://boxd.it/l,\n\nPosition,Name,Year,URL,Description\n1,Old Film,1990,https://boxd.it/old,\n",
  };
  const { films, lists, reviews } = fromExport(files, [{ key: "faves", file: "faves.csv" }, { key: "missing", file: "nope.csv" }]);
  const by = Object.fromEntries(films.map((f) => [f.key, f]));
  assert.deepEqual(by.new, { key: "new", title: "New Film", year: 2025, rating: 4.5, liked: false, ord: 0 });
  assert.deepEqual(by.old, { key: "old", title: "Old Film", year: 1990, rating: null, liked: true, ord: 1 });
  assert.equal(by.some.ord, null);
  assert.deepEqual(lists, { faves: ["old"], watchlist: ["some"] });
  assert.deepEqual(reviews, [{ key: "new", review: "Great, honestly.", watched: "2025-06-01", rating: 4.5 }]);
});

test("parseRSS keeps diary entries with their TMDB id, rating and review", () => {
  const xml = `<rss><channel>
  <item><link>https://letterboxd.com/example/film/heat/</link><letterboxd:watchedDate>2026-01-02</letterboxd:watchedDate>
    <letterboxd:filmTitle>Heat</letterboxd:filmTitle><letterboxd:filmYear>1995</letterboxd:filmYear>
    <letterboxd:memberRating>4.5</letterboxd:memberRating><tmdb:movieId>949</tmdb:movieId>
    <description><![CDATA[ <p><img src="https://example.com/p.jpg"/></p> <p>Big &amp; loud.</p><p>Loved it.</p> ]]></description></item>
  <item><link>https://letterboxd.com/example/film/up/1/</link><letterboxd:filmTitle>Up</letterboxd:filmTitle><letterboxd:filmYear>2009</letterboxd:filmYear>
    <tmdb:movieId>14160</tmdb:movieId><description><![CDATA[ <p>Watched on Friday January 2, 2026.</p> ]]></description></item>
  <item><link>https://letterboxd.com/example/list/faves/</link><description>a list</description></item>
  </channel></rss>`;
  assert.deepEqual(parseRSS(xml), [
    { slug: "heat", title: "Heat", year: 1995, rating: 4.5, tmdbId: "949", watched: "2026-01-02", review: "Big & loud.\n\nLoved it." },
    { slug: "up", title: "Up", year: 2009, rating: null, tmdbId: "14160", watched: null, review: "" },
  ]);
});

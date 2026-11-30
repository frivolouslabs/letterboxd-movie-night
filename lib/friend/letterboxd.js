// Reads a Letterboxd account's data: the official data export (CSV files) and the public diary RSS feed.
// Export: on letterboxd.com, Settings → Data → Export your data. Unzip it and point the importer at the folder.

const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
export const unescape = (s) =>
  String(s).replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) =>
    e[0] === "#" ? String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ENT[e] ?? m);

// A small RFC 4180 CSV parser (quoted fields may hold commas, quotes and newlines).
export function parseCSV(text) {
  const rows = [];
  let row = [], field = "", q = false;
  const s = String(text).replace(/^﻿/, "");
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '"' && s[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') q = false;
      else field += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      row.push(field); rows.push(row); row = []; field = "";
    } else field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows;
}

// CSV rows -> objects, starting at the first row that has `header` as its first cell.
export function table(text, header = null) {
  const rows = parseCSV(text);
  const start = header ? rows.findIndex((r) => r[0] === header) : rows.findIndex((r) => r.length > 1);
  if (start < 0) return [];
  const keys = rows[start];
  return rows.slice(start + 1).filter((r) => r.length > 1 || r[0]).map((r) => Object.fromEntries(keys.map((k, i) => [k, r[i] ?? ""])));
}

// "https://boxd.it/2bYe" -> "2bYe": the stable id Letterboxd uses in every export file.
export const filmKey = (uri) => String(uri || "").trim().replace(/\/+$/, "").split("/").pop() || null;
const year = (y) => (/^\d{4}$/.test(String(y).trim()) ? Number(y) : null);

// Turns the export's files into {films, lists, reviews} ready for the import endpoint.
// files: { "watched.csv": text, "ratings.csv": text, "reviews.csv": text, "watchlist.csv": text,
//          "likes/films.csv": text, "lists/<name>.csv": text, ... }
export function fromExport(files, listsConfig = []) {
  const films = new Map();
  const add = (r, extra = {}) => {
    const key = filmKey(r["Letterboxd URI"] || r.URL);
    if (!key || !r.Name) return null;
    const f = films.get(key) || { key, title: r.Name, year: year(r.Year), rating: null, liked: false, ord: null };
    Object.assign(f, extra);
    films.set(key, f);
    return f;
  };
  // Watched, newest first: that order is "ord".
  const watched = table(files["watched.csv"] || "").sort((a, b) => (a.Date < b.Date ? 1 : a.Date > b.Date ? -1 : 0));
  watched.forEach((r, i) => add(r, { ord: i }));
  for (const r of table(files["ratings.csv"] || "")) add(r, { rating: Number(r.Rating) || null });
  for (const r of table(files["likes/films.csv"] || "")) add(r, { liked: true });
  for (const r of table(files["watchlist.csv"] || "")) add(r);

  // Review rows link to the review, not the film, so find their film by title and year.
  const byName = new Map();
  const nameKey = (name, y) => `${String(name).trim().toLowerCase()}|${y ?? ""}`;
  for (const f of films.values()) {
    byName.set(nameKey(f.title, f.year), f);
    if (!byName.has(nameKey(f.title))) byName.set(nameKey(f.title), f);
  }
  const film = (r) => byName.get(nameKey(r.Name, year(r.Year))) || byName.get(nameKey(r.Name));
  // Keep only the newest review per film.
  const latest = new Map();
  for (const r of table(files["reviews.csv"] || "")) {
    const f = film(r);
    if (!f || !r.Review?.trim()) continue;
    const rev = { key: f.key, review: r.Review.trim(), watched: r["Watched Date"] || r.Date || null, rating: Number(r.Rating) || null };
    if (!latest.has(f.key) || (rev.watched || "") > (latest.get(f.key).watched || "")) latest.set(f.key, rev);
  }

  const lists = {};
  for (const l of listsConfig) {
    const text = files[`lists/${l.file}`];
    if (!text) continue;
    lists[l.key] = table(text, "Position")
      .sort((a, b) => Number(a.Position) - Number(b.Position))
      .map((r) => add(r)?.key).filter(Boolean);
  }
  lists.watchlist = table(files["watchlist.csv"] || "").map((r) => filmKey(r["Letterboxd URI"])).filter(Boolean);

  return { films: [...films.values()], lists, reviews: [...latest.values()] };
}

const tag = (s, t) => s.match(new RegExp(`<${t}>([\\s\\S]*?)</${t}>`))?.[1]?.trim() ?? null;

// The RSS description minus the poster image and Letterboxd's "Watched on …" filler.
function rssReview(desc) {
  const body = (desc || "").replace(/^<!\[CDATA\[|\]\]>$/g, "");
  return [...body.matchAll(/<p>([\s\S]*?)<\/p>/g)].map((m) => m[1])
    .filter((p) => !/^\s*<img/.test(p))
    .map((p) => unescape(p.replace(/<br\s*\/?>/g, "\n").replace(/<[^>]+>/g, "")).trim())
    .filter((p) => p && !/^Watched on \w+ \w+ \d+, \d{4}\.?$/.test(p))
    .join("\n\n");
}

// The public diary feed (letterboxd.com/<user>/rss/): recent watches with TMDB ids, ratings and reviews.
export function parseRSS(xml) {
  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(([, it]) => {
    const title = tag(it, "letterboxd:filmTitle");
    if (!title) return null;
    const slug = tag(it, "link")?.match(/\/film\/([^/]+)\//)?.[1];
    const rating = tag(it, "letterboxd:memberRating");
    return {
      slug, title: unescape(title), year: year(tag(it, "letterboxd:filmYear") || ""),
      rating: rating ? Number(rating) : null, tmdbId: tag(it, "tmdb:movieId"),
      watched: tag(it, "letterboxd:watchedDate"), review: rssReview(tag(it, "description")),
    };
  }).filter((x) => x && x.slug);
}

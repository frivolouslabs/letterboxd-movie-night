#!/usr/bin/env node
// Imports your friend's Letterboxd data export into the site.
//
//   1. Your friend exports their data on letterboxd.com: Settings → Data → Export your data. They send you the ZIP.
//   2. Unzip it:      unzip letterboxd-*.zip -d letterboxd-export
//   3. Import it:     ADMIN_KEY=... node scripts/import-letterboxd.mjs letterboxd-export
//
// Films are matched on TMDB by the site itself, 10 at a time. Re-running is safe: matched films are kept
// and only their ratings and order are updated. Use --site to target a preview URL instead of config.siteUrl.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import config from "../config.js";
import { fromExport } from "../lib/friend/letterboxd.js";

const args = process.argv.slice(2);
const dir = args.find((a) => !a.startsWith("--"));
const site = (args.includes("--site") ? args[args.indexOf("--site") + 1] : config.siteUrl).replace(/\/+$/, "");
const KEY = process.env.ADMIN_KEY;
if (!dir || !existsSync(join(dir, "watched.csv"))) { console.error("Usage: ADMIN_KEY=... node scripts/import-letterboxd.mjs <unzipped-export-folder>"); process.exit(1); }
if (!KEY) { console.error("Set ADMIN_KEY to the value of your ADMIN_KEY secret."); process.exit(1); }

const read = (f) => (existsSync(join(dir, f)) ? readFileSync(join(dir, f), "utf8") : "");
const files = {};
for (const f of ["watched.csv", "ratings.csv", "reviews.csv", "watchlist.csv", "likes/films.csv"]) files[f] = read(f);
if (existsSync(join(dir, "lists"))) for (const f of readdirSync(join(dir, "lists"))) files[`lists/${f}`] = read(join("lists", f));

const { films, lists, reviews } = fromExport(files, config.lists);
const missingLists = config.lists.filter((l) => !lists[l.key]).map((l) => l.file);
console.log(`${films.length} films, ${reviews.length} reviews, lists: ${Object.keys(lists).join(", ") || "none"}`);
if (missingLists.length) console.warn(`Not found in lists/ (check config.js): ${missingLists.join(", ")}`);

async function send(body) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    const r = await fetch(`${site}/api/admin/import`, { method: "POST", headers: { "content-type": "application/json", "x-admin-key": KEY }, body: JSON.stringify(body) });
    if (r.ok) return r.json();
    const text = await r.text();
    if (r.status === 403) throw new Error("The site rejected ADMIN_KEY (403).");
    console.warn(`\n  import: HTTP ${r.status} ${text.slice(0, 120)}; retrying`);
    await new Promise((ok) => setTimeout(ok, 4000 * attempt));
  }
  throw new Error("import failed");
}

let matched = 0, kept = 0, missed = 0;
for (let i = 0; i < films.length; i += 10) {
  const r = await send({ films: films.slice(i, i + 10) });
  matched += r.matched || 0; kept += r.kept || 0; missed += r.missed || 0;
  process.stdout.write(`\rfilms: ${Math.min(i + 10, films.length)}/${films.length} · matched ${matched} · kept ${kept} · no match ${missed}`);
}
console.log();
for (let i = 0; i < reviews.length; i += 50) await send({ reviews: reviews.slice(i, i + 50) });
const done = await send({ lists });
console.log(`Done: ${done.library} films ready on ${site}`);

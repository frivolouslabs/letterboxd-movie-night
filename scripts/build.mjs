#!/usr/bin/env node
// Builds site/ into dist/: fills in {{APP_NAME}}, {{FRIEND}} etc. from config.js and version-stamps css/js.
import { cpSync, existsSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import config from "../config.js";

const root = new URL("..", import.meta.url).pathname;
const src = join(root, "site"), out = join(root, "dist");
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const hasLogo = existsSync(join(src, "img/logo.png"));
const hasOG = existsSync(join(src, "img/og.jpg"));
const v = Date.now().toString(36);

const tokens = {
  APP_NAME: esc(config.appName),
  FRIEND: esc(config.friend),
  LETTERBOXD_USER: encodeURIComponent(config.letterboxdUser),
  SITE_URL: config.siteUrl.replace(/\/+$/, ""),
  TAGLINE: esc(config.tagline || ""),
  BUILT_BY: config.builtBy ? `Built by ${esc(config.builtBy)}. ` : "",
  LOGO: hasLogo ? `<img src="/img/logo.png" alt="${esc(config.appName)}">` : `<span class="wordmark">${esc(config.appName)}</span>`,
};

rmSync(out, { recursive: true, force: true });
cpSync(src, out, { recursive: true });
const walk = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));
for (const f of walk(out).filter((f) => /\.(html|js|css)$/.test(f))) {
  let s = readFileSync(f, "utf8").replace(/\{\{([A-Z_]+)\}\}/g, (m, k) => (k in tokens ? tokens[k] : m));
  if (f.endsWith(".html")) {
    s = s.replace(/(\/(?:app|shot)\.(?:css|js))(?:\?v=\w+)?"/g, `$1?v=${v}"`);
    if (!hasOG) s = s.replace(/^.*(og:image|twitter:image).*\n/gm, "").replace('content="summary_large_image"', 'content="summary"');
    if (!existsSync(join(src, "img/icon.png"))) s = s.replace(/^<link rel="(icon|apple-touch-icon)" href="\/img\/icon\.png">\n/gm, "");
  }
  writeFileSync(f, s);
}
const left = walk(out).filter((f) => /\.(html|js|css)$/.test(f) && /\{\{[A-Z_]+\}\}/.test(readFileSync(f, "utf8")));
if (left.length) { console.error("Unfilled placeholders in:", left); process.exit(1); }
console.log(`Built ${config.appName} for ${config.friend} into dist/`);

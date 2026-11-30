// Shared vote links (/v/?c=CODE) get a link preview that names the vote and its movies,
// and app pages like /c/<row> or /films are served by the home page.
import { loadVote } from "../lib/core/votes.js";
import { normCode } from "../lib/core/codes.js";
import config from "../config.js";

// Pages the home app draws itself: /c/<row>, /films[/reviews|/watchlist], /search.
const APP_ROUTE = /^\/(c\/[a-z0-9-]+|films(\/(reviews|watchlist|all))?|search)\/?$/;

export async function onRequest({ request, next, env }) {
  const url = new URL(request.url);
  if (["GET", "HEAD"].includes(request.method) && APP_ROUTE.test(url.pathname)) return env.ASSETS.fetch(new Request(new URL("/", url), request));
  const res = await next();
  const code = url.pathname === "/v/" && normCode(url.searchParams.get("c"));
  if (!code || !res.ok || !(res.headers.get("content-type") || "").includes("text/html")) return res;
  let vote = null;
  try { vote = await loadVote(env, code); } catch {}
  if (!vote) return res;
  const desc = vote.movies.map((m) => m.title).join(" · ");
  const set = (v) => ({ element(el) { el.setAttribute("content", v); } });
  return new HTMLRewriter()
    .on('meta[property="og:title"]', set(`${vote.title}: vote on tonight's movie`))
    .on('meta[property="og:description"]', set(desc))
    .on("title", { element(el) { el.setInnerContent(`${vote.title} · ${config.appName}`); } })
    .transform(res);
}

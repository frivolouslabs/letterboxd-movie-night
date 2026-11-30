// Shared vote links (/v/?c=CODE) get a link preview that names the vote and its movies.
import { loadVote } from "../lib/core/votes.js";
import { normCode } from "../lib/core/codes.js";
import config from "../config.js";

export async function onRequest({ request, next, env }) {
  const res = await next();
  const url = new URL(request.url);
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

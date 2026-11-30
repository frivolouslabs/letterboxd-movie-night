// TMDB, trimmed to what the app needs. Only Pages Functions call this: the token never reaches a browser.
const IMG = "https://image.tmdb.org/t/p/";
const API = "https://api.themoviedb.org/3";

// The US rating, preferring the theatrical release (type 3) over TV/home releases.
export function usCert(releaseDates) {
  const us = releaseDates?.results?.find((r) => r.iso_3166_1 === "US");
  const list = (us?.release_dates || []).filter((d) => d.certification);
  const pick = list.find((d) => d.type === 3) || list[0];
  return pick ? pick.certification.trim() : null;
}

// Where it streams in the US on a subscription (JustWatch data via TMDB).
export function usStream(watchProviders) {
  const p = watchProviders?.results?.US?.flatrate?.[0];
  return p ? { name: p.provider_name, logo: p.logo_path ? IMG + "w92" + p.logo_path : null } : null;
}

// The English title logo (the artwork Netflix-style tiles show), preferring PNG.
function titleLogo(images) {
  const en = (images?.logos || []).filter((l) => l.iso_639_1 === "en");
  const png = en.find((l) => /\.png$/i.test(l.file_path));
  if (png) return IMG + "w500" + png.file_path;
  return en[0] ? IMG + "original" + en[0].file_path : null;
}

// A vote-ready movie, or null if it has no poster (or, when `allowed` is a list like ["G","PG"], isn't one of those US ratings).
export function toMovie(d, { allowed = null } = {}) {
  const cert = usCert(d.release_dates);
  if ((allowed && !allowed.includes(cert)) || !d.poster_path) return null;
  const rating = cert || "NR";
  return {
    id: String(d.id),
    title: d.title,
    year: (d.release_date || "").slice(0, 4),
    rating,
    poster: IMG + "w342" + d.poster_path,
    backdrop: d.backdrop_path ? IMG + "w1280" + d.backdrop_path : null,
    logo: titleLogo(d.images),
    overview: d.overview || "",
    genres: (d.genres || []).slice(0, 3).map((g) => g.name),
    runtime: d.runtime || null,
    cast: (d.credits?.cast || []).slice(0, 4).map((c) => c.name),
    service: usStream(d["watch/providers"]),
  };
}

export async function tmdb(env, path, params = {}) {
  if (!env.TMDB_TOKEN) throw new Error("no-token");
  const url = new URL(API + path);
  for (const [k, v] of Object.entries({ language: "en-US", ...params })) url.searchParams.set(k, v);
  const r = await fetch(url, {
    headers: { authorization: `Bearer ${env.TMDB_TOKEN}`, accept: "application/json" },
    cf: { cacheTtl: 3600, cacheEverything: true },
  });
  if (!r.ok) throw new Error("tmdb " + r.status);
  return r.json();
}

// TV shows (a miniseries like Over the Garden Wall, or a TV special) are kept too, with ids like "tv-61617".
function usTVRating(cr) {
  return cr?.results?.find((r) => r.iso_3166_1 === "US")?.rating?.trim() || null;
}
export function toShow(d, { allowed = null } = {}) {
  const cert = usTVRating(d.content_ratings);
  if (allowed || !d.poster_path) return null;
  const runtime = d.episode_run_time?.[0] && d.number_of_episodes ? d.episode_run_time[0] * d.number_of_episodes : d.episode_run_time?.[0] || null;
  return {
    id: "tv-" + d.id,
    title: d.name,
    year: (d.first_air_date || "").slice(0, 4),
    rating: cert || "NR",
    poster: IMG + "w342" + d.poster_path,
    backdrop: d.backdrop_path ? IMG + "w1280" + d.backdrop_path : null,
    logo: titleLogo(d.images),
    overview: d.overview || "",
    genres: (d.genres || []).slice(0, 3).map((g) => g.name),
    runtime,
    cast: (d.credits?.cast || []).slice(0, 4).map((c) => c.name),
    service: usStream(d["watch/providers"]),
    kind: "tv",
  };
}
export const isId = (id) => /^(tv-)?\d{1,9}$/.test(String(id));

export async function details(env, id, opts) {
  if (/^tv-\d{1,9}$/.test(String(id))) {
    return toShow(await tmdb(env, `/tv/${String(id).slice(3)}`, {
      append_to_response: "content_ratings,watch/providers,images,credits", include_image_language: "en,null",
    }), opts);
  }
  if (!/^\d{1,9}$/.test(String(id))) return null;
  return toMovie(await tmdb(env, `/movie/${id}`, {
    append_to_response: "release_dates,watch/providers,images,credits",
    include_image_language: "en,null",
  }), opts);
}

export const allDetails = async (env, ids, opts) =>
  (await Promise.all(ids.map((id) => details(env, id, opts).catch(() => null)))).filter(Boolean);

export async function searchMovies(env, q, opts) {
  const { results = [] } = await tmdb(env, "/search/movie", { query: q, include_adult: "false", page: "1" });
  return allDetails(env, results.slice(0, 12).map((r) => r.id), opts);
}

// Any TMDB list endpoint (trending, discover, now playing…) turned into vote-ready movies.
export async function tmdbList(env, path, params = {}, { limit = 16, allowed = null } = {}) {
  const { results = [] } = await tmdb(env, path, { include_adult: "false", ...params });
  return allDetails(env, results.slice(0, limit).map((r) => r.id), { allowed });
}

export async function similarMovies(env, id, opts) {
  if (!/^\d{1,9}$/.test(String(id))) return [];
  const { results = [] } = await tmdb(env, `/movie/${id}/recommendations`, { page: "1" });
  return (await allDetails(env, results.slice(0, 14).map((r) => r.id), opts)).slice(0, 9);
}

// Shared by the home, voting and results pages.
const APP = (() => {
  const esc = (s) =>
    String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

  function code() {
    const c = (new URLSearchParams(location.search).get("c") || "").trim().toUpperCase();
    return /^[A-HJ-NP-Z2-9]{5}$/.test(c) ? c : null;
  }
  const base = "";
  const voteUrl = (c) => `${location.origin}/v/?c=${c}`;
  const votePath = (c) => `/v/?c=${c}`;
  const resultsPath = (c) => `/winner/?c=${c}`;

  // Share a vote: the phone's share sheet where there is one, otherwise copy the link.
  async function share(c, title) {
    const url = voteUrl(c);
    if (navigator.share) { try { await navigator.share({ title, text: `Vote on tonight's movie: ${title}`, url }); return "shared"; } catch (e) { if (e.name === "AbortError") return "cancelled"; } }
    try { await navigator.clipboard.writeText(url); return "copied"; } catch { prompt("Copy this link:", url); return "shown"; }
  }

  async function call(path, opts) {
    const r = await fetch("/api/" + path, { cache: "no-store", ...opts });
    const body = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(body.error || "try again"), { status: r.status });
    return body;
  }
  const post = (path, data) => call(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data) });
  const api = {
    row: (i, limit) => call(`rows?row=${i}${limit ? "&limit=" + limit : ""}`),
    search: (q) => call("search?q=" + encodeURIComponent(q)),
    similar: (id) => call("similar?id=" + encodeURIComponent(id)),
    vote: (c) => call("votes?c=" + c),
    createVote: (title, ids, mode = "host") => post("votes", { title, ids, mode }),
    shuffle: (c, hostKey) => post("shuffle", { code: c, hostKey }),
    rip: (c, hostKey) => post("rip", { code: c, hostKey }),
    tally: (c) => call("tickets?show=" + c),
    cast: (c, name, movie) => post("tickets", { show: c, name, movie }).then((d) => d.ticket),
  };

  // ★★★★½ from a 0.5–5 rating.
  const stars = (r) => (r ? "★".repeat(Math.floor(r)) + (r % 1 ? "½" : "") : "");
  // What your friend thinks, in a few characters: their stars, "Seen" or "Watchlist".
  const friendBadge = (m, cls = "rb") => {
    if (!m.friend) return "";
    const t = m.friend.rating ? `<b>${stars(m.friend.rating)}</b>` : m.friend.seen ? "Seen" : "Watchlist";
    return `<span class="${cls}"><i>{{FRIEND}}</i>${t}${m.friend.liked ? '<span class="heart" aria-label="liked">♥</span>' : ""}</span>`;
  };
  const runtime = (n) => (n ? (n >= 60 ? `${Math.floor(n / 60)}h ${n % 60 ? (n % 60) + "m" : ""}`.trim() : `${n}m`) : "");
  const meta = (m, { genres = true } = {}) => [
    m.year && `<span>${esc(m.year)}</span>`,
    m.runtime && `<span>${runtime(m.runtime)}</span>`,
    m.rating && `<span class="cert">${esc(m.rating)}</span>`,
    genres && m.genres?.length && `<span>${m.genres.map(esc).join(", ")}</span>`,
  ].filter(Boolean).join('<span class="sep">•</span>');
  const service = (m) =>
    m.service ? `<span class="svc">${m.service.logo ? `<img src="${esc(m.service.logo)}" alt="">` : ""}${esc(m.service.name)}</span>` : "";
  const wide = (m) => (m.backdrop || m.poster || "").replace("/w1280/", "/w780/");
  const art = (m) =>
    `<img class="bd" src="${esc(wide(m))}" alt="" loading="lazy">` +
    (m.logo ? `<img class="tl" src="${esc(m.logo)}" alt="${esc(m.title)}" loading="lazy">` : `<span class="tt">${esc(m.title)}</span>`);

  function drawQR(url) {
    document.querySelectorAll("[data-qr]").forEach((el) => {
      if (typeof qrcode !== "function") { el.textContent = url; return; }
      const q = qrcode(0, "M"); q.addData(url); q.make();
      el.innerHTML = q.createSvgTag({ cellSize: 8, margin: 2, scalable: true });
    });
  }

  const store = {
    get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
  };
  const hostKey = (c) => store.get("app:host:" + c);
  const setHostKey = (c, k) => store.set("app:host:" + c, k);

  return { esc, code, base, voteUrl, votePath, resultsPath, share, apiBase: "/api/", api, stars, friendBadge, runtime, meta, service, wide, art, drawQR, store, hostKey, setHostKey };
})();

// Final Shot: the host seals 2–6 movies in a foil pack, it rips, and the winner's card flips.
// The server draws the winner (POST /api/rip); the stored order is the losers, then the winner.
// Anyone with the link sees the same result once the host has ripped.
// The page passes its brand, helpers and pace. "fast" rips and flips at once; "suspense" counts
// down 3, 2, 1, then teases the winner with a gold card and a light running along the lineup.
const FinalShot = (() => {
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const coarse = matchMedia("(pointer: coarse)").matches;
  const TEAR = 0.155; // where the tear line sits, from the top of the pack
  const big = (m) => (m.poster || "").replace("/w342/", "/w780/");
  const wait = (ms) => new Promise((ok) => setTimeout(ok, reduce ? Math.min(ms, 120) : ms));
  const ease = { out: "cubic-bezier(.16,1,.3,1)", back: "cubic-bezier(.34,1.56,.64,1)", in: "cubic-bezier(.55,0,.85,.35)" };
  const PACE = {
    fast: { drop: 550, autoDelay: 420, tear: 300, countdown: false, tease: false },
    suspense: { drop: 820, autoDelay: 380, tear: 680, countdown: true, tease: true },
  };
  let C = null, P = PACE.fast; // the page's config, and its pace
  const esc = (s) => C.esc(s);

  // ---------- Sound: synthesized, only after a tap, with a mute button ----------
  const Sound = (() => {
    let ctx = null, noise = null, master = null, on = true, key = null;
    function ac() {
      if (!on) return null;
      try {
        if (!ctx) {
          const A = window.AudioContext || window.webkitAudioContext; if (!A) return null;
          ctx = new A();
          master = ctx.createGain(); master.gain.value = 0.9; master.connect(ctx.destination);
          noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
          const d = noise.getChannelData(0);
          for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        }
        if (ctx.state === "suspended") ctx.resume();
        return ctx;
      } catch { return null; }
    }
    function hiss({ vol = 0.05, dur = 0.05, freq = 3000, to, q = 1, type = "bandpass", delay = 0, attack = 0.006 }) {
      const c = ac(); if (!c) return;
      const t = c.currentTime + delay;
      const src = c.createBufferSource(); src.buffer = noise; src.playbackRate.value = 0.7 + Math.random() * 0.6;
      const f = c.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
      if (to) f.frequency.exponentialRampToValueAtTime(to, t + dur);
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.loop = true; src.connect(f).connect(g).connect(master); src.start(t, Math.random() * 0.4, dur + 0.05);
    }
    function tone({ freq = 440, to, dur = 0.3, type = "sine", vol = 0.1, delay = 0, attack = 0.005 }) {
      const c = ac(); if (!c) return;
      const t = c.currentTime + delay;
      const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t);
      if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(master); o.start(t); o.stop(t + dur + 0.05);
    }
    return {
      init(k, store) { key = k; on = store.get(k) !== false; },
      unlock: () => ac(),
      get on() { return on; },
      toggle() { on = !on; C.store.set(key, on); if (on) ac(); else ctx?.suspend?.(); return on; },
      crinkle: (s = 1) => hiss({ vol: 0.05 * s, dur: 0.02 + Math.random() * 0.05, freq: 2400 + Math.random() * 5000, q: 0.8 + Math.random() }),
      count(n) { // 3, 2, 1: a drum hit, higher on the last
        tone({ freq: 90, to: 45, dur: 0.3, vol: 0.32 });
        tone({ freq: n === 1 ? 880 : 587.33, dur: 0.28, type: "triangle", vol: 0.09, delay: 0.01 });
        hiss({ vol: 0.04, dur: 0.12, freq: 5000, q: 0.5, type: "highpass" });
      },
      tick: (hi) => tone({ freq: hi ? 1760 : 1320, dur: 0.06, type: "square", vol: 0.022 }),
      beat(s = 1) { // a heartbeat: lub-dub
        tone({ freq: 72, to: 40, dur: 0.24, vol: 0.38 * s });
        tone({ freq: 96, to: 50, dur: 0.18, vol: 0.22 * s, delay: 0.13 });
      },
      riser(d) {
        hiss({ vol: 0.06, dur: d, freq: 500, to: 9000, q: 0.7, attack: d * 0.92 });
        tone({ freq: 196, to: 784, dur: d, type: "sawtooth", vol: 0.022, attack: d * 0.92 });
      },
      rip() {
        hiss({ vol: 0.14, dur: 0.3, freq: 2500, to: 7000, q: 0.4, type: "highpass" });
        tone({ freq: 120, to: 45, dur: 0.35, vol: 0.25 });
      },
      win() {
        tone({ freq: 80, to: 32, dur: 0.9, vol: 0.4 });
        hiss({ vol: 0.06, dur: 0.7, freq: 6000, q: 0.3, type: "highpass" });
        [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => {
          tone({ freq: f, dur: 1.8, type: "triangle", vol: 0.06, delay: 0.05 + i * 0.07, attack: 0.01 });
          tone({ freq: f * 2, dur: 1.2, type: "sine", vol: 0.015, delay: 0.05 + i * 0.07 });
        });
      },
    };
  })();

  // ---------- Sparks: a canvas over the whole screen ----------
  function burst(canvas, { x, y, w = 0, count = 120, radial = false, colors, power = 1 }) {
    if (reduce) return;
    const dpr = Math.min(devicePixelRatio || 1, 2), W = innerWidth, H = innerHeight;
    if (canvas.width !== Math.round(W * dpr)) { canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); }
    const ctx = canvas.getContext("2d");
    colors = colors || C.sparks;
    const list = canvas._list || (canvas._list = []);
    for (let i = 0; i < count; i++) {
      const px = x + (Math.random() - 0.5) * w;
      const a = radial ? Math.random() * Math.PI * 2 : -Math.PI / 2 + (Math.random() - 0.5) * 1.6;
      const sp = (radial ? 300 + Math.random() * 900 : 260 + Math.random() * 720) * power;
      list.push({
        x: px, y: y + (Math.random() - 0.5) * 8, vx: Math.cos(a) * sp + (radial ? 0 : (px - x) * 1.4), vy: Math.sin(a) * sp,
        life: 0, max: 0.55 + Math.random() * 0.8, size: 1.3 + Math.random() * 3.2, color: colors[i % colors.length],
        rot: Math.random() * 3, vr: (Math.random() - 0.5) * 14, glint: i % 5 === 0,
      });
    }
    if (canvas._running) return;
    canvas._running = true;
    let last = performance.now();
    const tick = (now) => {
      const dt = Math.min(0.034, (now - last) / 1000); last = now;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
      canvas._list = canvas._list.filter((s) => {
        s.life += dt; if (s.life > s.max) return false;
        s.vy += 900 * dt; s.vx *= Math.exp(-dt * 1.8); s.x += s.vx * dt; s.y += s.vy * dt; s.rot += s.vr * dt;
        ctx.globalAlpha = 1 - s.life / s.max; ctx.fillStyle = s.color;
        ctx.save(); ctx.translate(s.x, s.y);
        if (s.glint) {
          const r = s.size * 2.8; ctx.beginPath(); ctx.moveTo(0, -r);
          ctx.quadraticCurveTo(0, 0, r, 0); ctx.quadraticCurveTo(0, 0, 0, r); ctx.quadraticCurveTo(0, 0, -r, 0); ctx.quadraticCurveTo(0, 0, 0, -r); ctx.fill();
        } else { ctx.rotate(s.rot); ctx.fillRect(-s.size, -s.size * 0.35, s.size * 2, s.size * 0.7); }
        ctx.restore(); return true;
      });
      if (canvas._list.length) requestAnimationFrame(tick);
      else { ctx.clearRect(0, 0, W, H); canvas._running = false; }
    };
    requestAnimationFrame(tick);
  }

  // Confetti from behind the card: it bursts, brakes at the top of its arc and flutters down.
  function confetti(canvas, origin, { count = 170, duration = 4.4 } = {}) {
    if (reduce) return;
    const dpr = Math.min(devicePixelRatio || 1, 2), W = canvas.clientWidth, H = canvas.clientHeight;
    canvas.width = W * dpr; canvas.height = H * dpr;
    const ctx = canvas.getContext("2d"); ctx.scale(dpr, dpr);
    const rnd = (a, b) => a + Math.random() * (b - a);
    const pieces = Array.from({ length: count }, (_, i) => {
      const ang = rnd(-Math.PI * 0.95, -Math.PI * 0.05), sp = rnd(420, 1050) * (i % 5 === 0 ? 0.6 : 1);
      return { x: origin.x, y: origin.y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, w: rnd(6, 11), h: rnd(10, 18),
        rot: rnd(0, 6.28), vr: rnd(-9, 9), flip: rnd(0, 6.28), vf: rnd(6, 14), sway: rnd(0, 6.28), color: C.confetti[i % C.confetti.length] };
    });
    let last = performance.now(), t = 0;
    (function frame(now) {
      const dt = Math.min(0.033, (now - last) / 1000); last = now; t += dt;
      ctx.clearRect(0, 0, W, H);
      const fade = t > duration - 0.6 ? Math.max(0, (duration - t) / 0.6) : 1;
      for (const p of pieces) {
        p.vx *= Math.pow(0.12, dt); p.vy = Math.min(p.vy + 1500 * dt, 140 + 40 * Math.sin(p.sway)); p.sway += 3 * dt;
        p.x += (p.vx + Math.sin(p.sway) * 40) * dt; p.y += p.vy * dt; p.rot += p.vr * dt; p.flip += p.vf * dt;
        ctx.save(); ctx.globalAlpha = 0.95 * fade; ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.scale(1, Math.cos(p.flip));
        ctx.fillStyle = p.color; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); ctx.restore();
      }
      if (t < duration) requestAnimationFrame(frame); else ctx.clearRect(0, 0, W, H);
    })(last);
  }

  // A torn edge across the pack, in % of its box.
  function tearPoints() {
    const pts = [];
    for (let i = 0; i <= 36; i++) {
      const x = (i / 36) * 100, end = i === 0 || i === 36;
      const wob = end ? 0 : (Math.random() - 0.5) * 0.9 + (i % 2 ? 0.35 : -0.35);
      pts.push(`${x.toFixed(2)}% ${(TEAR * 100 + wob).toFixed(2)}%`);
    }
    return pts;
  }
  // The crimped (zig-zag) top and bottom edges of a foil pack.
  function crimp(y, dir) {
    const pts = [];
    for (let i = 0; i <= 48; i++) pts.push(`${((i / 48) * 100).toFixed(2)}% ${(y + (i % 2 ? dir * 0.7 : 0)).toFixed(2)}%`);
    return pts;
  }

  // ---------- Markup ----------
  function packFace(v) {
    const n = v.movies.length;
    const fan = v.movies.slice(0, 6).map((m, i) => {
      const k = i - (Math.min(n, 6) - 1) / 2;
      return `<img src="${esc(m.poster)}" alt="" style="--k:${k}" draggable="false">`;
    }).join("");
    return `<div class="pk">
      <div class="pk-foil"></div>
      <div class="pk-crimp t"></div><div class="pk-crimp b"></div>
      <div class="pk-tear"><span>✂</span></div>
      <div class="pk-word">${C.brand}</div>
      <div class="pk-set"><span class="a">Final</span><span class="b">Shot</span></div>
      <div class="pk-window"><div class="pk-fan">${fan}</div></div>
      <div class="pk-band"><b>${n}</b> films inside <i></i> <b>1</b> wins</div>
      <div class="pk-holo"></div><div class="pk-pillow"></div>
    </div>`;
  }
  const cardBack = () => `<div class="fc-back"><div class="fb-in"><span class="fb-word">${C.brand}</span><span class="fb-sub">Final Shot</span></div><div class="fb-sheen"></div></div>`;
  function cardFront(m, no, n) {
    return `<div class="fc-front">
      <div class="fc-top"><span class="fc-brand">${C.brand}</span><span class="fc-no">${String(no).padStart(2, "0")}/${String(n).padStart(2, "0")}</span></div>
      <div class="fc-art"><img src="${esc(big(m))}" alt="" draggable="false"></div>
      <div class="fc-name">${esc(m.title)}</div>
      <div class="fc-meta">${[m.year, m.rating, C.runtime(m.runtime)].filter(Boolean).map(esc).join(" · ")}</div>
      <div class="fc-gen">${(m.genres || []).slice(0, 2).map(esc).join(" • ")}</div>
      <div class="fc-holo"></div><div class="fc-gloss"></div>
      <div class="fc-ribbon">★ Tonight's pick ★</div>
    </div>`;
  }

  // ---------- The show ----------
  let S = null;

  // cfg: { code, host, noAuto, pace, theme, brand, logo, home, soundKey, sparks, confetti, btn: [main, second, third],
  //        esc, store, runtime, drawQR, voteUrl, votePath, hostKey, setHostKey, api: { vote, rip }, newPack, meta, service }
  function start(vote, cfg) {
    clearTimeout(S?.auto); clearInterval(S?.poll);
    C = { ...C, ...cfg }; P = PACE[C.pace] || PACE.fast;
    Sound.init(C.soundKey, C.store);
    const { code, host } = C;
    S = { vote, code, host, order: vote.phase === "ripped" ? vote.pitched : null, poll: null, auto: null, tear: 0, run: (S?.run || 0) + 1 };
    document.body.classList.add("fs-on");
    const root = document.getElementById("fs") || document.body.appendChild(Object.assign(document.createElement("section"), { id: "fs" }));
    root.className = `fs ${C.theme || ""}`;
    root.innerHTML = `
      <div class="fs-bg"><div class="fs-rays"></div><div class="fs-glow"></div><div class="fs-grain"></div></div>
      <header class="fs-top">
        ${C.logo}
        <div class="fs-titles"><div class="fs-kick">🎴 Final Shot</div><h1>${esc(vote.title)}</h1></div>
        <button class="fs-mute" type="button" aria-label="Sound">${Sound.on ? "🔊" : "🔇"}</button>
      </header>
      <div class="fs-stage">
        <div class="fs-center">
          <div class="fs-floor"></div>
          <div class="fs-stack" aria-hidden="true"></div>
          <div class="fs-pack" role="button" tabindex="0" aria-label="Rip the pack">
            <div class="fs-float"><div class="fs-tilt">
              <div class="fs-leak"></div>
              <div class="fs-face fs-body">${packFace(vote)}</div>
              <div class="fs-face fs-flap">${packFace(vote)}</div>
              <div class="fs-spark"></div>
              <div class="fs-beam"></div>
            </div></div>
          </div>
        </div>
        <aside class="fs-info" hidden></aside>
      </div>
      <div class="fs-status"><h2 class="fs-head"></h2><p class="fs-sub"></p></div>
      <div class="fs-lineup">${vote.movies.map((m) => `<span class="fs-chip" data-id="${esc(m.id)}" title="${esc(m.title)}"><img src="${esc(m.poster)}" alt="${esc(m.title)}"></span>`).join("")}</div>
      <aside class="fs-qr" ${host && vote.phase === "sealed" ? "" : "hidden"}><div class="qr" data-qr></div><b>📱 Rip along</b><span>Scan to watch the rip on your phone · Code <b>${esc(code)}</b></span></aside>
      <canvas class="fs-sparks"></canvas>
      <canvas class="fs-confetti"></canvas>
      <div class="fs-flash"></div>
      <div class="fs-sr" aria-live="assertive"></div>`;
    S.root = root;
    const q = (s) => root.querySelector(s);
    Object.assign(S, {
      pack: q(".fs-pack"), flap: q(".fs-flap"), body: q(".fs-body"), spark: q(".fs-spark"), leak: q(".fs-leak"), beam: q(".fs-beam"),
      stack: q(".fs-stack"), center: q(".fs-center"), info: q(".fs-info"), head: q(".fs-head"), sub: q(".fs-sub"),
      sparks: q(".fs-sparks"), confetti: q(".fs-confetti"), flash: q(".fs-flash"), sr: q(".fs-sr"),
    });
    root.dataset.state = "sealed";
    C.drawQR(C.voteUrl(code));

    // The tear and the crimped edges.
    const edge = tearPoints();
    S.flap.style.clipPath = `polygon(${crimp(0.2, 1).join(", ")}, ${edge.slice().reverse().join(", ")})`;
    S.body.style.clipPath = `polygon(${edge.join(", ")}, ${crimp(99.8, -1).reverse().join(", ")})`;
    S.leak.style.top = `calc(${TEAR * 100}% - 3px)`;
    S.spark.style.top = `${TEAR * 100}%`;
    S.beam.style.top = `${TEAR * 100}%`;
    buildStack();

    q(".fs-mute").onclick = (e) => { e.currentTarget.textContent = Sound.toggle() ? "🔊" : "🔇"; };
    wirePack(); wireTilt();
    if (!start.keys) {
      start.keys = true;
      addEventListener("keydown", (e) => {
        if (!S || !document.body.classList.contains("fs-on") || e.target.closest?.("input, a, button:not(.fs-pack)")) return;
        if (![" ", "Enter", "ArrowRight"].includes(e.key)) return;
        e.preventDefault(); Sound.unlock();
        if (S.root.dataset.state === "sealed" && canRip()) autoTear();
      });
    }

    // The pack drops in.
    if (!reduce) S.pack.animate([
      { transform: "translateY(-120vh) rotate(-14deg) scale(.8)", opacity: 0 },
      { opacity: 1, offset: 0.4 },
      { transform: "translateY(3%) rotate(2deg) scale(1.02)", offset: 0.75 },
      { transform: "none", opacity: 1 },
    ], { duration: P.drop, easing: ease.out });
    sealedText();
    if (!S.order && !host) startPolling();
    // The pack rips itself as soon as it lands (after a countdown, at the suspense pace).
    else if (!C.noAuto) S.auto = setTimeout(() => { if (canRip()) go(); }, reduce ? 0 : P.drop - 550 + P.autoDelay);
  }

  const canRip = () => S.root.dataset.state === "sealed" && (S.host || S.order);
  const go = () => (P.countdown ? countdown() : autoTear());
  function sealedText() {
    const n = S.vote.movies.length;
    S.head.textContent = `${n} films. 1 wins.`;
    S.sub.textContent = canRip() ? (P.countdown ? "Get ready…" : "Ripping… ✂️") : "⏳ Waiting for the host to rip the pack on the TV…";
    S.root.classList.toggle("locked", !canRip());
  }
  function startPolling() {
    clearInterval(S.poll);
    S.poll = setInterval(async () => {
      try {
        const v = await C.api.vote(S.code);
        if (v.phase === "ripped") {
          clearInterval(S.poll); S.order = v.pitched; S.vote = v;
          if (S.root.dataset.state === "sealed") { sealedText(); go(); }
        }
      } catch {}
    }, 2500);
  }

  // 3, 2, 1: the pack shakes harder each beat, then tears.
  async function countdown() {
    if (S.counting || S.root.dataset.state !== "sealed") return;
    S.counting = true;
    const run = S.run;
    const live = () => run === S.run && S.root.dataset.state === "sealed" && !S.autoTearing;
    S.root.classList.add("counting");
    for (const n of [3, 2, 1]) {
      if (!live()) return;
      S.head.innerHTML = `<span class="fs-count">${n}</span>`;
      S.sub.textContent = n === 1 ? "Here it comes…" : "Get ready…";
      Sound.count(n); navigator.vibrate?.(n === 1 ? 30 : 12);
      if (!reduce) {
        S.head.firstChild.animate([{ transform: "scale(2.2)", opacity: 0 }, { transform: "scale(.92)", opacity: 1, offset: 0.45 }, { transform: "scale(1)", opacity: 1 }], { duration: 380, easing: ease.out });
        const k = 4 - n; // 1, 2, 3
        S.pack.animate([
          { transform: "none" },
          { transform: `translateX(${-0.8 * k}%) rotate(${-1.1 * k}deg) scale(${1 + 0.012 * k})` },
          { transform: `translateX(${0.8 * k}%) rotate(${1.1 * k}deg) scale(${1 + 0.012 * k})` },
          { transform: `translateX(${-0.4 * k}%) rotate(${-0.5 * k}deg)` },
          { transform: "none" },
        ], { duration: 300 + 40 * k, easing: "ease-out" });
      }
      await wait(470);
    }
    S.root.classList.remove("counting");
    if (live()) { S.head.textContent = "Rip!"; S.sub.textContent = ""; autoTear(); }
  }

  // ---------- Tilt + holo follow the pointer ----------
  function wireTilt() {
    if (coarse || reduce) return;
    S.root.onpointermove = (e) => {
      const x = e.clientX / innerWidth, y = e.clientY / innerHeight;
      S.root.style.setProperty("--mx", x.toFixed(3));
      S.root.style.setProperty("--my", y.toFixed(3));
      S.root.style.setProperty("--ry", ((x - 0.5) * 16).toFixed(2) + "deg");
      S.root.style.setProperty("--rx", (-(y - 0.5) * 12).toFixed(2) + "deg");
    };
  }

  // ---------- Ripping ----------
  function setTear(p) {
    S.tear = p;
    S.flap.style.transform = `rotate(${(p * 6.5).toFixed(2)}deg) translate(${(-p * 0.6).toFixed(2)}%, ${(-p * 2.4).toFixed(2)}%)`;
    S.spark.style.left = (p * 100).toFixed(1) + "%";
    S.spark.style.opacity = p > 0.01 && p < 0.99 ? 1 : 0;
    S.leak.style.opacity = Math.min(1, p * 3).toFixed(2);
    S.leak.style.clipPath = `inset(0 ${((1 - p) * 100).toFixed(1)}% 0 0)`;
  }
  function wirePack() {
    let t = null;
    const p = S.pack;
    p.onpointerdown = (e) => {
      Sound.unlock();
      if (!canRip()) { if (S.root.dataset.state === "sealed") nudge(); return; }
      try { p.setPointerCapture(e.pointerId); } catch {}
      t = { x: e.clientX, y: e.clientY, p0: S.tear, moved: 0, at: performance.now(), lastP: S.tear, w: p.getBoundingClientRect().width };
      S.root.classList.add("tearing");
    };
    p.onpointermove = (e) => {
      if (!t) return;
      const dx = Math.abs(e.clientX - t.x);
      t.moved = Math.max(t.moved, dx + Math.abs(e.clientY - t.y));
      const np = Math.min(1, Math.max(S.tear, t.p0 + dx / (t.w * 0.85)));
      if (np > S.tear) {
        setTear(np);
        if (np - t.lastP > 0.035) { Sound.crinkle(0.8 + Math.random() * 0.6); t.lastP = np; navigator.vibrate?.(4); }
      }
      if (np >= 0.9) { t = null; completeTear(); }
    };
    const up = () => {
      if (!t) return;
      const tap = t.moved < 10 && performance.now() - t.at < 450;
      t = null; S.root.classList.remove("tearing");
      if (tap) autoTear();
    };
    p.onpointerup = up; p.onpointercancel = up;
    p.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); Sound.unlock(); if (canRip()) autoTear(); else nudge(); } };
  }
  function nudge() {
    S.pack.animate([{ transform: "none" }, { transform: "translateX(-2%) rotate(-1.5deg)" }, { transform: "translateX(2%) rotate(1.5deg)" }, { transform: "none" }], { duration: 380 });
  }
  function autoTear() {
    if (S.root.dataset.state !== "sealed" || S.autoTearing) return;
    S.autoTearing = true;
    S.root.classList.remove("counting");
    const from = S.tear, dur = reduce ? 1 : P.tear * (1 - from) + 40, t0 = performance.now();
    let lastP = from;
    const step = (now) => {
      const k = Math.min(1, (now - t0) / dur), p = from + (1 - from) * (1 - Math.pow(1 - k, 2));
      setTear(p);
      if (p - lastP > 0.06) { Sound.crinkle(1 + Math.random() * 0.4); lastP = p; }
      if (k < 1) requestAnimationFrame(step); else { S.autoTearing = false; completeTear(); }
    };
    requestAnimationFrame(step);
  }

  async function completeTear() {
    if (S.root.dataset.state !== "sealed") return;
    S.root.dataset.state = "ripping";
    S.root.classList.remove("tearing", "locked", "counting");
    clearInterval(S.poll);
    setTear(1);
    // The host's rip is what draws the winner.
    const result = S.order ? Promise.resolve(S.order)
      : C.api.rip(S.code, C.hostKey(S.code)).then((d) => (S.order = d.order));
    result.catch(() => {});
    S.head.textContent = "Ripped!"; S.sub.textContent = "";
    S.root.querySelector(".fs-qr").hidden = true;

    const r = S.pack.getBoundingClientRect();
    Sound.rip(); navigator.vibrate?.([10, 30, 20]);
    burst(S.sparks, { x: r.left + r.width / 2, y: r.top + r.height * TEAR, w: r.width, count: 130 });
    const flapNow = getComputedStyle(S.flap).transform;
    S.flap.animate([
      { transform: flapNow === "none" ? "none" : flapNow, opacity: 1 },
      { transform: "translate(6%, -40%) rotate(14deg)", opacity: 1, offset: 0.35 },
      { transform: "translate(30%, -180%) rotate(48deg)", opacity: 0 },
    ], { duration: reduce ? 1 : 900, easing: "cubic-bezier(.2,.6,.4,1)", fill: "forwards" });
    S.beam.animate([
      { opacity: 0, transform: "translateX(-50%) scaleY(.1)" },
      { opacity: 1, transform: "translateX(-50%) scaleY(1)", offset: 0.3 },
      { opacity: 0, transform: "translateX(-50%) scaleY(1.3)" },
    ], { duration: reduce ? 1 : 1100, easing: "ease-out", fill: "forwards" });
    S.leak.animate([{ opacity: 1, filter: "brightness(1)" }, { opacity: 1, filter: "brightness(3)" }, { opacity: 0 }], { duration: 700, fill: "forwards" });

    // The card shoots up out of the pack while the wrapper drops away, then flips.
    await wait(P.tease ? 200 : 120);
    S.stack.classList.add("out");
    S.pack.animate([
      { transform: "none", opacity: 1 },
      { transform: "translateY(85%) rotate(5deg)", opacity: 1, offset: 0.7 },
      { transform: "translateY(120%) rotate(7deg)", opacity: 0 },
    ], { duration: reduce ? 1 : P.tease ? 700 : 520, easing: ease.in, fill: "forwards" });
    let order;
    try { order = await result; } catch (err) { return ripFailed(err); }
    const w = fillFront(order);
    const rise = S.stack.animate([
      { transform: "translateY(10%) scale(.9)" },
      { transform: "translateY(-34%) scale(.95)", offset: 0.45 },
      { transform: "none" },
    ], { duration: reduce ? 1 : P.tease ? 760 : 560, easing: ease.out, fill: "forwards" });
    await rise.finished.catch(() => {});
    S.pack.hidden = true;
    if (P.tease) await tease(w);
    S.root.dataset.state = "reveal";
    await revealWinner(w);
  }
  function ripFailed(err) {
    S.root.dataset.state = "sealed";
    S.order = null;
    start(S.vote, { noAuto: true });
    S.sub.textContent = err?.status === 403 ? "🔒 Only the host can rip this pack" : "😬 The pack didn't rip. Try again!";
  }

  // The tease: the face-down card glows gold and beats like a heart while a light runs
  // along the lineup, slowing down, and stops on the winner. Then it flips.
  async function tease(w) {
    S.root.dataset.state = "tease";
    S.card.el.classList.add("gold");
    S.head.textContent = "And tonight's movie is…"; S.sub.textContent = "";
    if (reduce) return wait(600);
    const chips = [...S.root.querySelectorAll(".fs-chip")];
    const wi = Math.max(0, chips.findIndex((c) => c.dataset.id === w.id));
    // A slowing schedule that lasts ~2.2s; start where it will land on the winner.
    const gaps = [];
    for (let d = 55, t = 0; t < 2050; t += d, d = Math.min(420, d * 1.17)) gaps.push(d);
    let at = ((wi - (gaps.length - 1)) % chips.length + chips.length) % chips.length;
    const total = gaps.reduce((a, b) => a + b, 0);
    Sound.riser(total / 1000);
    // Heartbeats that speed up and swell.
    const beats = [0, 0.4, 0.68, 0.86, 0.97].map((f) => f * total);
    const timers = beats.map((t, i) => setTimeout(() => {
      Sound.beat(0.7 + i * 0.12); navigator.vibrate?.(18);
      const s = 1.03 + i * 0.012;
      S.stack.animate([{ transform: "scale(1)" }, { transform: `scale(${s})`, offset: 0.25 }, { transform: "scale(1)" }], { duration: 360, easing: "ease-out", composite: "add" });
      S.glowPulse?.cancel();
      S.glowPulse = S.root.querySelector(".fs-glow").animate([{ filter: "none" }, { filter: "brightness(1.8) saturate(1.2)" }, { filter: "none" }], { duration: 420 });
    }, t));
    for (let i = 0; i < gaps.length; i++) {
      chips.forEach((c) => c.classList.remove("hot"));
      chips[at].classList.add("hot");
      Sound.tick(i === gaps.length - 1);
      at = (at + 1) % chips.length;
      await wait(gaps[i]);
    }
    timers.forEach(clearTimeout);
    await wait(120);
    chips.forEach((c) => c.classList.remove("hot"));
  }

  // ---------- One card: the winner ----------
  function buildStack() {
    const el = document.createElement("div");
    el.className = "fc top";
    el.innerHTML = `<div class="fc-in">${cardBack()}<div class="fc-front-slot"></div></div>`;
    S.stack.appendChild(el);
    S.card = { el, inner: el.firstChild };
  }
  function fillFront(order) {
    const w = order[order.length - 1];
    S.card.movie = w;
    S.card.inner.querySelector(".fc-front-slot").outerHTML = cardFront(w, S.vote.movies.findIndex((x) => x.id === w.id) + 1, order.length);
    return w;
  }
  function markChips(w) {
    S.root.querySelectorAll(".fs-chip").forEach((c) => c.classList.add(c.dataset.id === w.id ? "win" : "cut"));
  }

  // The flip: flash, sparks, confetti, holo card, then the movie's details.
  async function revealWinner(w) {
    const c = S.card;
    S.flash.animate([{ opacity: 0 }, { opacity: 0.9, offset: 0.12 }, { opacity: 0 }], { duration: reduce ? 1 : 700, easing: "ease-out" });
    Sound.win(); navigator.vibrate?.([30, 50, 80]);
    c.el.classList.remove("gold");
    c.el.classList.add("won");
    const flip = c.inner.animate([
      { transform: "rotateY(0deg) scale(1)" },
      { transform: "rotateY(100deg) scale(1.15)", offset: 0.45 },
      { transform: "rotateY(190deg) scale(1.06)", offset: 0.8 },
      { transform: "rotateY(180deg) scale(1)" },
    ], { duration: reduce ? 1 : P.tease ? 800 : 650, easing: "cubic-bezier(.3,.7,.2,1)", fill: "forwards" });
    const r = S.stack.getBoundingClientRect();
    const mid = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    burst(S.sparks, { ...mid, count: 200, radial: true, power: 1.25 });
    setTimeout(() => burst(S.sparks, { ...mid, count: 110, radial: true, power: 0.8, colors: ["#ffd447", "#ffffff", "#ffe9a3"] }), 200);
    setTimeout(() => confetti(S.confetti, mid), 80);
    markChips(w);
    S.sr.textContent = `Tonight's pick: ${w.title}!`;
    S.head.textContent = "Tonight's pick"; S.sub.textContent = w.title;
    await flip.finished.catch(() => {});
    flip.cancel(); // .fc.won holds it face up, and lets it tilt
    await wait(250);
    showInfo(w);
  }

  function showInfo(m) {
    S.root.dataset.state = "won";
    S.root.classList.add("won");
    const n = S.order.length, [b1, b2, b3] = C.btn;
    S.info.innerHTML = `
      <div class="fi-kick">🎯 Tonight's pick</div>
      ${m.logo ? `<img class="fi-logo" src="${esc(m.logo)}" alt="${esc(m.title)}">` : `<h2 class="fi-title">${esc(m.title)}</h2>`}
      <div class="fi-meta">${C.meta(m)}</div>
      ${m.overview ? `<p class="fi-ov">${esc(m.overview)}</p>` : ""}
      <div class="fi-row">${C.service(m)}<span class="fi-odds">Beat ${n - 1} other film${n === 2 ? "" : "s"} · 1 in ${n} odds</span></div>
      <div class="fi-actions">
        ${S.host ? `<button class="btn ${b1}" type="button" data-act="again">🎴 Rip a new pack</button>` : ""}
        <button class="btn ${b2}" type="button" data-act="replay">↺ Watch it again</button>
        <a class="btn ${b3}" href="${esc(C.home)}">🍿 New movie night</a>
      </div>`;
    S.info.hidden = false;
    S.info.onclick = async (e) => {
      const b = e.target.closest("[data-act]"); if (!b) return;
      if (b.dataset.act === "replay") { clearAll(); start({ ...S.vote, phase: "ripped", pitched: S.order }, { noAuto: false }); }
      if (b.dataset.act === "again") {
        b.disabled = true; b.textContent = "🎴 Ripping…";
        try {
          const { code, hostKey } = await C.newPack(S.vote.title, S.vote.movies.map((x) => x.id));
          C.setHostKey(code, hostKey);
          location.href = C.votePath(code);
        } catch { b.disabled = false; b.textContent = "😬 Try again"; }
      }
    };
  }

  function clearAll() {
    clearInterval(S.poll); clearTimeout(S.auto);
    S.root.getAnimations({ subtree: true }).forEach((a) => a.cancel());
  }

  return { start };
})();

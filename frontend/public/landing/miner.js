/* Process Miner, light pixel version. Pixel drawing tools come from the Pixel Alpine kit. No dependencies. Load with defer.
   canvas[data-art]: sky (clouds, sun and trails of work), string (order 990201), orders (2,000 orders),
   or a small picture: waits, coins, loop, parcel, helmet. Colours come from style.css. */
(() => {
  'use strict';
  const reduced = matchMedia('(prefers-reduced-motion: reduce)'), TAU = Math.PI * 2;
  const $$ = (s, r = document) => [...r.querySelectorAll(s)], clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), lerp = (a, b, t) => a + (b - a) * t;
  const span = (v, a, b) => clamp((v - a) / (b - a)), smooth = (v, a, b) => { const t = span(v, a, b); return t * t * (3 - 2 * t); };
const PX = 3; // CSS pixels per art pixel, the same everywhere
  // Ordered 4x4 threshold matrix, built by the standard Bayer recursion.
  const BAYER = (() => {
    let m = [[0]];
    while (m.length < 4) {
      const n = m.length;
      m = Array.from({ length: n * 2 }, (_, y) => Array.from({ length: n * 2 }, (_, x) =>
        4 * m[y % n][x % n] + [[0, 2], [3, 1]][+(y >= n)][+(x >= n)]));
    }
    return m.flat().map((v) => (v + 0.5) / 16);
  })();
  const dither = (x, y) => BAYER[(y & 3) * 4 + (x & 3)];
  const hash = (a, b = 0) => {
    let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const parse = (() => { // any CSS colour -> [r,g,b]
    const c = document.createElement('canvas'); c.width = c.height = 1;
    const g = c.getContext('2d', { willReadFrequently: true }); const memo = new Map();
    return (s) => {
      if (!memo.has(s)) { g.clearRect(0, 0, 1, 1); g.fillStyle = s; g.fillRect(0, 0, 1, 1); memo.set(s, [...g.getImageData(0, 0, 1, 1).data.slice(0, 3)]); }
      return memo.get(s);
    };
  })();
  const pack = ([r, g, b], a = 1) => ((Math.round(a * 255) << 24) | (b << 16) | (g << 8) | r) >>> 0;
  const mix = (a, b, t) => [0, 1, 2].map((i) => Math.round(lerp(a[i], b[i], t)));
  const cssVar = (n) => parse(getComputedStyle(document.documentElement).getPropertyValue('--' + n).trim());

  class Surface {
    constructor(canvas, w, h) { this.canvas = canvas; this.g = canvas.getContext('2d'); this.resize(w, h); }
    resize(w, h) {
      this.w = this.canvas.width = Math.max(1, w); this.h = this.canvas.height = Math.max(1, h);
      this.img = this.g.createImageData(this.w, this.h); this.buf = new Uint32Array(this.img.data.buffer);
    }
    clear() { this.buf.fill(0); }
    set(x, y, c) { if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.buf[y * this.w + x] = c; }
    rect(x, y, w, h, c) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set((x | 0) + i, (y | 0) + j, c); }
    line(x0, y0, x1, y1, c, t = 1) {
      const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0)));
      for (let i = 0; i <= n; i++) this.rect(Math.round(lerp(x0, x1, i / n)), Math.round(lerp(y0, y1, i / n)), t, t, c);
    }
    // ramp: packed colours dark -> light; shade(nx, ny) -> 0..1
    disc(cx, cy, r, ramp, shade) {
      for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (x * x + y * y <= r * r)
        this.set(cx + x, cy + y, tone(ramp, shade(x / r, y / r), cx + x, cy + y));
    }
    // Isometric box, 2:1 slope. (x, y) is the far corner; w runs down-left, d down-right.
    box(x, y, w, d, h, top, left, right) {
      for (let a = 0; a < w; a++) for (let b = 0; b < d; b++) this.rect(x + (b - a) * 2 - 2, y + a + b, 4, 1, top);
      for (let b = 0; b < d; b++) this.rect(x + (b - w) * 2, y + w + b, 2, h, left);
      for (let a = 0; a < w; a++) this.rect(x + (d - a) * 2 - 2, y + d + a, 2, h, right);
    }
    flush() { this.g.putImageData(this.img, 0, 0); }
  }
  const tone = (ramp, v, x, y) => { const s = clamp(v) * (ramp.length - 1); return ramp[Math.min(ramp.length - 1, Math.floor(s + dither(x, y)))]; };


  const C = {}, K = {}; ['white', 'mist', 'petal', 'stone', 'rose', 'deep', 'clay', 'clay-2', 'ink', 'line', 'sky-1', 'sky-2', 'sky-3', 'sun-1', 'sun-2', 'cloud-1', 'cloud-2', 'cloud-3', 'cloud-4', 'cloud-5', 'dawn'].forEach((n) => { C[n] = cssVar(n); K[n] = pack(C[n]); });

  /* a pixel canvas that redraws while visible; one still frame under reduced motion */
  function stage(canvas, draw, { fps = 0, still = 3, px = () => PX, keen = false } = {}) {
    const s = new Surface(canvas, 1, 1); let ready = false, drawn = false, raf = 0, timer = 0, cost = 0, seen = false;
    const paint = (t) => { if (ready) { drawn = true; s.clear(); draw(s, s.w, s.h, t); s.flush(); } };
    const now = () => (reduced.matches ? still : performance.now() / 1000), hot = () => keen && performance.now() - moved < 300, frame = () => { raf = requestAnimationFrame(loop); };
    // between drawings nothing is requested, so the browser can rest; while scrolling, a machine that draws slowly skips every other frame
    const loop = (ms) => {
      raf = 0; const t0 = performance.now(); paint(ms / 1000); const t1 = performance.now(); cost += (t1 - t0 - cost) * 0.2;
      if (hot()) raf = requestAnimationFrame(cost > 8 ? frame : loop); else timer = setTimeout(() => { timer = 0; frame(); }, Math.max(0, 1000 / fps - (t1 - ms) - 8));
    };
    const stop = () => { cancelAnimationFrame(raf); clearTimeout(timer); raf = timer = 0; };
    const sync = () => { stop(); if (!seen) return; if (fps && !reduced.matches) frame(); else paint(now()); };
    const again = () => { if (seen) paint(now()); else if (!drawn) idle(() => { if (!drawn) paint(now()); }); }; // out of sight: made once, when the browser has time
    new ResizeObserver(() => { const w = canvas.clientWidth, h = canvas.clientHeight, k = px(w); if (w && h) { s.resize(Math.ceil(w / k), Math.ceil(h / k)); ready = true; again(); } }).observe(canvas);
    new IntersectionObserver(([e]) => { seen = e.isIntersecting; sync(); }, { rootMargin: '150px 0px' }).observe(canvas); reduced.addEventListener('change', sync);
    if (keen) addEventListener('scroll', () => { if (seen && timer) { clearTimeout(timer); timer = 0; frame(); } }, { passive: true });
    return again;
  }
  const idle = window.requestIdleCallback ? (f) => requestIdleCallback(f, { timeout: 4000 }) : (f) => setTimeout(f, 600);
  let moved = -1e9; addEventListener('scroll', () => { moved = performance.now(); }, { passive: true }); // the sky draws faster while the page scrolls
  const bead = (s, x, y, r, c) => { x = Math.round(x); y = Math.round(y); if (r < 2) return s.rect(x - 1, y, 3, 1, c), s.rect(x, y - 1, 1, 3, c); for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (i * i + j * j <= r * r + r * 0.8) s.set(x + i, y + j, c); };
  const halo = (s, x, y, R, c, k = 0.7) => { x = Math.round(x); y = Math.round(y); for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) { const v = 1 - Math.hypot(i, j) / R; if (v > 0 && dither(x + i, y + j) < v * k) s.set(x + i, y + j, c); } };

  const ART = {
    /* A pixel sky: low sun, four banks of round cloud, and trails of work that bunch up where they wait. Scrolling flies through it. */
    sky(canvas) {
      const seed = +(canvas.dataset.seed || 0), dive = canvas.closest('[data-dive],[data-hero]'), above = canvas.parentElement.querySelector(dive ? '.hero-links,[data-clear]' : 'h1'), band = canvas.dataset.size === 'band';
      const banks = [30, 22, 15, 13].map((n, i) => Array.from({ length: n }, (_, k) => ({ u: (k + 0.6 * hash(k, seed + i * 7)) / n, r: 0.55 + 0.75 * hash(k, seed + i * 7 + 1), y: hash(k, seed + i * 7 + 2) })).sort((a, b) => b.r - a.r));
      const ramps = [['cloud-2', 'cloud-3', 'dawn'], ['cloud-1', 'cloud-3', 'cloud-4'], ['cloud-2', 'cloud-4', 'cloud-5'], ['cloud-3', 'cloud-5', 'white']].map((r) => r.map((n) => K[n]));
      const sky = [K['sky-1'], K['sky-2'], K['sky-3']]; let back = null; // the sky itself never moves, so it is drawn once per size
      return stage(canvas, (s, w, h, t) => {
        const f = dive ? +(getComputedStyle(canvas).getPropertyValue('--flight') || 0) : 0, S = Math.sqrt(w * h) / 354 * (dive || band ? 1 : 1.2);
        const free = above && !band ? (above.offsetTop + above.offsetHeight + (dive ? 26 : 12)) / PX : 0, top = Math.max(h * (band ? 0.58 : 0.62), free + 12 * S), room = h - top;
        if (!back || back.length !== w * h || back.w !== w) { back = new Uint32Array(w * h); back.w = w; for (let y = 0; y < h; y++) { const v = smooth(y / h, 0.12, 0.92); for (let x = 0; x < w; x++) back[y * w + x] = tone(sky, v, x, y); } }
        s.buf.set(back);
        const lone = !dive && !band, cx = Math.round(w * (band ? 0.2 : 0.5)), r = Math.round(29 * S * (1 + 0.5 * f)), cy = Math.round(top + r * (lone ? 0.35 : 0.72) - f * room * 0.1); // sun
        halo(s, cx, cy, Math.round(r * 2.1), K['sun-1'], 0.62); s.disc(cx, cy, r, [K['sun-2'], K['sun-1']], (x, y) => 0.45 - y * 0.55);
        const floor = (i) => top + room * (0.3 + 0.62 * i / 3) + f * room * (0.04 + 0.95 * (i / 3) ** 2);
        banks.forEach((bank, i) => {
          const a = i / 3, zoom = 1 + f * (0.25 + 1.5 * a), R = (11 + 15 * a) * S * zoom, base = top + room * (0.3 + 0.62 * a) + f * room * (0.04 + 0.95 * a * a), ramp = ramps[i], D = room * 0.42, end = i < 3 ? Math.min(h, Math.max(0, Math.round(floor(i + 1)))) : h; // the next bank covers everything from here down
          for (let y = Math.max(0, Math.round(base)); y < end; y++) for (let x = 0; x < w; x++) s.buf[y * w + x] = tone(ramp, 0.62 - 0.62 * clamp((y - base) / D), x, y);
          bank.forEach((p) => {
            const u = (p.u + t * (0.0006 + 0.0016 * a) + i * 0.13) % 1, X = Math.round(w / 2 + (u - 0.5) * w * 1.5 * zoom), q = Math.max(3, Math.round(R * p.r)), Y = Math.round(base - q * (0.1 + 0.45 * p.y));
            if (X + q < 0 || X - q > w) return;
            for (let j = Math.max(-q, -Y), J = Math.min(Math.max(0, base - Y), end - 1 - Y); j <= J; j++) { const half = Math.floor(Math.sqrt(q * q - Math.min(j, 0) ** 2)); for (let n = -half; n <= half; n++) { const v = 1.02 - 0.42 * (j / q + 1) + 0.1 * -n / q; s.set(X + n, Y + j, tone(ramp, v, X + n, Y + j)); } }
          });
          if (i !== 1 && i !== 3) return; // one trail among the clouds, one in front of them
          const y = i === 1 ? Math.round(base + room * 0.02) : h - Math.round(room * 0.11) - (band ? 8 : lone ? 3 : 0), n = Math.max(9, Math.round(w / 13)), wait = 0.66 + 0.26 * f, ph = (i * 0.31 + seed * 0.13 + 0.12) % 1;
          for (let k = 0; k < n; k++) { const u = (k / n + t * 0.008 * (1 + i * 0.3)) % 1, z = TAU * (u + ph), x = (u + wait * Math.sin(z) / TAU) * 1.12 - 0.06, late = (-Math.cos(z) - 0.35) / 0.65 > 0.5; bead(s, x * w, y, 2, late ? K.clay : i === 3 ? K.deep : K.rose); }
        });
        if (band) for (let y = 0; y < h; y++) { const v = Math.min(y / h * 4, (h - y) / 16); if (v < 1) for (let x = 0; x < w; x++) if (dither(x, y) > v) s.set(x, y, 0); } // dissolves into the page
      }, { fps: 12, keen: !!dive });
    },

    /* order 990201: days since it was placed (datasets/om/ocel.duckdb). The string sags where the order waited. */
    string(canvas) {
      const LAST = 49.72, EV = [[0], [0.48], [0.71], [2.47], [5.51], [5.76], [6.44], [6.63, 1], [6.71], [20.71, 1], [40.71, 1], [LAST]], marks = canvas.parentElement.querySelector('.marks'); let start = 0;
      return stage(canvas, (s, w, h, t) => {
        if (!start) start = t; const day = reduced.matches ? LAST : clamp((t - start - 0.4) / 6) * LAST;
        const box = marks.getBoundingClientRect(), left = (box.left - canvas.getBoundingClientRect().left) / PX, W = box.width / PX, X = (d) => Math.round(left + W * (0.03 + 0.94 * d / LAST)), y0 = Math.round(h * 0.2), deep = h * 0.66;
        const at = (d) => { let i = EV.findIndex((e) => e[0] >= d); i = Math.max(1, i < 0 ? EV.length - 1 : i); const a = EV[i - 1][0], b = EV[i][0], u = (d - a) / (b - a || 1); return y0 + 4 * u * (1 - u) * Math.min(1, (b - a) / 20) * deep; };
        let prev = y0; for (let x = X(0); x <= X(LAST); x++) { // the wait fills in under the line
          const d = clamp((x - X(0)) / (X(LAST) - X(0))) * LAST, y = Math.round(at(d)), on = d <= day;
          if (on) for (let j = y0 + 1; j < y; j++) { const v = (j - y0) / deep; if (dither(x, j) < 0.12 + v * 0.75) s.set(x, j, v > 0.55 && dither(x + 2, j + 1) < (v - 0.45) * 1.5 ? K['clay-2'] : K.petal); }
          const lo = Math.min(prev, y), hi = Math.max(prev, y); s.rect(x, lo, 1, Math.max(1, hi - lo), on ? K.rose : K.line); prev = y;
        }
        for (let d = 7.6; d < LAST; d += 0.93) if (d <= day && !EV.some((e) => Math.abs(e[0] - d) < 0.5)) bead(s, X(d), at(d), 1, K.rose); // one bead per waiting day
        EV.forEach(([d, warn]) => { const on = d <= day + 0.01, x = X(d); if (on && warn) halo(s, x, y0, 12, K.clay, 0.8); bead(s, x, y0, warn ? 4 : 3, K.white); bead(s, x, y0, warn ? 3 : 2, on ? (warn ? K.clay : K.deep) : K.line); if (on && warn) s.rect(x - 1, y0 - 2, 2, 1, K.white); });
        if (day < LAST) { bead(s, X(day), at(day), 3, K.white); bead(s, X(day), at(day), 2, K.clay); }
      }, { fps: 20 });
    },

    /* one column per handful of orders, quickest first */
    orders(canvas) {
      const data = window.ORDERS, out = document.getElementById(canvas.dataset.readout), rest = out.textContent; let at = -1;
      const again = stage(canvas, (s, w, h) => {
        const n = Math.floor(w / 3), y = (d) => Math.round(h * (1 - d / 96));
        for (let i = 0; i < n; i++) {
          const set = data.slice(Math.floor(i / n * data.length), Math.floor((i + 1) / n * data.length)), days = set.reduce((v, o) => v + o[0], 0) / set.length, late = set.filter((o) => o[1]).length / set.length, Y = Math.min(h - 1, y(days)), X = Math.round(i * w / n);
          for (let j = Y; j < h; j++) for (let k = 0; k < 2; k++) { const x = X + k, hot = dither(i, j) < late, pale = dither(x, j) < (j - Y) / (h * 0.62) - 0.06; s.set(x, j, i === at ? K.deep : hot ? (pale ? K['clay-2'] : K.clay) : pale ? K.stone : K.rose); }
        }
        const a = y(13); for (let x = 0; x < w; x++) if (x % 5 < 3) s.set(x, a, K.ink); // the dashboard's one number
      });
      const look = (e) => { const r = canvas.getBoundingClientRect(), v = clamp((e.clientX - r.left) / r.width, 0, 0.9999), i = Math.floor(v * data.length), [d, late] = data[i]; at = Math.floor(v * Math.floor(Math.ceil(r.width / PX) / 3)); out.textContent = `Order ${(i + 1).toLocaleString('en-US')} of 2,000: paid after ${d} days${late ? ', with reminders' : ''}`; again(); };
      canvas.addEventListener('pointermove', look); canvas.addEventListener('pointerdown', look); canvas.addEventListener('pointerleave', () => { at = -1; out.textContent = rest; again(); });
      return again;
    },
  };

  /* small pictures on a 152 x 112 sheet */
  const oval = (s, cx, cy, rx, ry, col) => { for (let y = -ry; y <= ry; y++) { const half = Math.round(rx * Math.sqrt(1 - (y / (ry + 0.4)) ** 2)); s.rect(cx - half, cy + y, half * 2 + 1, 1, col); } };
  const SPRITES = {
    parcel(s, t, p) {
      const lift = Math.round(5 + Math.sin(t * 1.6) * 4);
      s.box(78, 34, 24, 24, 22, p.light, p.mid, p.dark); for (let k = 0; k < 24; k++) s.rect(55 + k * 2, 46 + k, 5, 1, p.white);
      s.box(78, 24 - lift, 9, 9, 10, p.white, p.light, p.mid); s.rect(46, 66, 5, 8, p.white);
      for (let i = 0; i < 4; i++) { const v = (t * 0.7 + i / 4) % 1; s.rect(36 + i * 27, 100 - v * 60, 2, 2, v < 0.8 ? p.hot : p.mid); }
    },
  };
  SPRITES.helmet = (s, t, p) => { // a miner's helmet, lamp sweeping
    const a = Math.sin(t * 1.1) * 0.32;
    for (let r = 6; r < 74; r++) for (let q = -r * 0.36; q <= r * 0.36; q++) { const x = Math.round(82 + r * Math.cos(a) - q * Math.sin(a)), y = Math.round(47 + r * Math.sin(a) + q * Math.cos(a)); if (dither(x, y) < 0.8 - r / 88) s.set(x, y, r < 26 ? p.white : p.light); }
    for (let y = -34; y <= 0; y++) for (let x = -34; x <= 34; x++) if (x * x + y * y <= 34 * 34) s.set(54 + x, 74 + y, tone(p.ramp, 0.4 + x / 90 - y / 95, 54 + x, 74 + y));
    for (let y = -37; y <= 0; y++) s.rect(51, 74 + y, 6, 1, y % 2 ? p.light : p.mid); // crest
    s.rect(14, 74, 86, 4, p.light); s.rect(16, 78, 82, 2, p.dark); s.rect(94, 74, 10, 3, p.light);
    s.rect(73, 40, 6, 15, p.dark); s.rect(77, 41, 7, 13, p.white); s.rect(79, 43, 4, 9, p.hot);
  };
  SPRITES.loop = (s, t, p) => { // boxes going round and never leaving
    for (let y = 30; y < 98; y++) for (let x = 8; x < 144; x++) { const d = Math.hypot((x - 76) / 64, (y - 66) / 28); if (d < 1 && d > 0.62) s.set(x, y, tone([p.dark, p.mid], 0.35 + (y - 40) / 90, x, y)); else if (d >= 1 && d < 1.03) s.set(x, y, p.light); else if (d <= 0.62 && d > 0.57) s.set(x, y, p.mid); if (d < 1 && d > 0.62 && y > 66 && Math.abs(x - 76) < 60) s.set(x, y + 5, p.dark); }
    [0, 1, 2, 3, 4].map((i) => { const a = t * 0.55 + i * 1.2566; return [Math.round(76 + Math.cos(a) * 52), Math.round(62 + Math.sin(a) * 22), i]; }).sort((a, b) => a[1] - b[1]).forEach(([x, y, i]) => { s.box(x, y - 12, 5, 5, 9, i ? p.light : p.white, p.mid, p.dark); if (!i) s.rect(x - 1, y - 8, 3, 2, p.hot); });
  };
  SPRITES.coins = (s, t, p) => { // money standing still
    [[38, 88, 5], [76, 96, 11], [114, 88, 8]].forEach(([x, y, n], k) => {
      for (let i = 0; i < n; i++) { const Y = y - i * 6; oval(s, x, Y, 17, 6, p.dark); oval(s, x, Y - 2, 17, 6, p.mid); s.rect(x - 15, Y - 1, 5, 2, p.light); oval(s, x, Y - 4, 17, 6, i === n - 1 ? p.white : p.light); }
      const Y = y - (n - 1) * 6 - 4; oval(s, x, Y, 11, 3, p.light); s.rect(x - 3, Y - 1, 7, 2, p.hot); if (Math.sin(t * 2 + k * 2) > 0.7) s.rect(x + 12, Y - 8, 1, 5, p.white), s.rect(x + 10, Y - 6, 5, 1, p.white);
    });
  };
  SPRITES.waits = (s, t, p) => { // a clock over a queue that hardly moves
    s.disc(76, 44, 36, p.ramp, (x, y) => 0.5 - 0.4 * x - 0.4 * y); s.disc(76, 44, 29, [p.light, K.white], (x, y) => 0.75 - 0.3 * x - 0.45 * y);
    for (let i = 0; i < 12; i++) { const a = i * TAU / 12; s.rect(Math.round(75 + Math.cos(a) * 24), Math.round(43 + Math.sin(a) * 24), i % 3 ? 1 : 3, i % 3 ? 1 : 3, p.dark); }
    const a = t * 0.9 - 1.2, b = a / 12 - 0.6; s.line(75, 43, 75 + Math.cos(b) * 12, 43 + Math.sin(b) * 12, p.dark, 3); s.line(75, 43, 75 + Math.cos(a) * 19, 43 + Math.sin(a) * 19, p.hot, 2); s.rect(74, 42, 5, 5, p.dark);
    for (let i = 0; i < 6; i++) { const x = 20 + i * 22, hop = i === 5 ? 0 : Math.max(0, Math.round(Math.sin(t * 2 - i) * 2 - 1)); s.box(x, 84 - hop, 5, 5, 9, i === 5 ? p.hot : p.white, i === 5 ? K.clay : p.light, i === 5 ? K.deep : p.mid); }
  };
  const picture = (canvas) => {
    const p = { dark: K.deep, mid: K.rose, light: K['cloud-2'], white: K['cloud-5'], hot: K.clay }; p.ramp = [p.dark, p.mid, p.light, p.white]; const sheet = new Surface(document.createElement('canvas'), 152, 112);
    const again = stage(canvas, (s, w, h, t) => {
      sheet.clear(); (SPRITES[canvas.dataset.art] || SPRITES.helmet)(sheet, t, p); if (canvas.dataset.plain === undefined) halo(s, w / 2, h / 2, Math.round(h * 0.62), K['sky-2'], 1.1);
      const ox = Math.round((w - 152) / 2), oy = Math.round((h - 112) / 2); for (let y = 0; y < 112; y++) for (let x = 0; x < 152; x++) { const c = sheet.buf[y * 152 + x]; if (c) s.set(x + ox, y + oy, c); }
    }, { fps: 12, px: (w) => (w / PX >= 152 ? PX : 2) });
    new MutationObserver(again).observe(canvas, { attributes: true, attributeFilter: ['data-art'] }); return again;
  };
  const mount = (c) => (ART[c.dataset.art] || picture)(c);
  window.Miner = { mount, stage, idle, Surface, bead, halo, dither, tone, hash, mix, pack, C, K };

  function wipe(el) { // blocks dissolve left to right
    const c = document.createElement('canvas'), w = Math.ceil(el.offsetWidth / 6), h = Math.ceil(el.offsetHeight / 6), s = new Surface(c, w, h), t0 = performance.now(), cover = pack(cssVar('paper')); c.className = 'wipe'; c.ariaHidden = 'true'; el.append(c);
    (function step(now) { const k = clamp((now - t0) / 750); s.clear(); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = dither(x, y) * 0.5 + (x / w) * 0.5 - k * 1.3 + 0.15; if (v > 0) s.set(x, y, v < 0.08 ? K.stone : cover); } s.flush(); k < 1 ? requestAnimationFrame(step) : c.remove(); })(t0);
  }

  /* ---------- page behaviour ---------- */
  function dive(root) { // scroll position -> --flight, --lift, --arrival
    const st = root.querySelector('[data-stage]'), copy = root.querySelector('[data-dive-copy]'), end = root.querySelector('[data-dive-finale]'); let q = 0;
    const update = () => { q = 0; const travel = root.offsetHeight - st.offsetHeight, pinned = travel > 1 && getComputedStyle(st).position === 'sticky', f = pinned ? clamp((parseFloat(getComputedStyle(st).top) - root.getBoundingClientRect().top) / travel) : reduced.matches ? 0 : 0.8 * clamp((70 - st.getBoundingClientRect().top) / st.offsetHeight), a = pinned ? smooth(f, 0.55, 0.85) : 1, l = pinned ? (end ? span(f, 0, 0.33) : span(f, 0.12, 0.7)) : 0; // too short to pin: it flies as it leaves
     
      st.style.setProperty('--flight', f); st.style.setProperty('--lift', l); st.style.setProperty('--arrival', a); copy.inert = l >= 0.95; if (end) end.inert = a < 0.1; };
    addEventListener('scroll', () => { q ||= requestAnimationFrame(update); }, { passive: true }); addEventListener('resize', update); reduced.addEventListener('change', update); update();
  }
  addEventListener('DOMContentLoaded', () => {
    $$('[data-dive]').forEach(dive); $$('canvas[data-art]').forEach(mount);
    const t = document.querySelector('[data-nav-toggle]'), nav = document.querySelector('.bar nav'); if (t) { t.onclick = () => t.setAttribute('aria-expanded', nav.classList.toggle('expanded')); nav.onclick = (e) => { if (e.target.closest('a')) { nav.classList.remove('expanded'); t.setAttribute('aria-expanded', 'false'); } }; }
    if (reduced.matches) return; document.documentElement.classList.add('motion');
    const io = new IntersectionObserver((l) => l.forEach((e) => { if (e.isIntersecting) { io.unobserve(e.target); e.target.classList.add('in'); if (e.target.dataset.reveal === 'dither') wipe(e.target); } }), { threshold: 0.15, rootMargin: '0px 0px -8% 0px' }); $$('[data-reveal]').forEach((e) => io.observe(e));
  });
})();

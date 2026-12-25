/* The pinned scroll story, ported from the app (frontend/src/components/landing/scene.ts): same chapters, timing and data.
   Scroll progress p in 0..1 drives one pixel picture and the cards on top of it: raw records, scattered across systems,
   stitched into orders, one crowd of journeys, sorted smooth from stuck, priced, "now just ask".
   Things fade by dithering instead of going transparent. Words are drawn on a second, full-resolution canvas. */
(() => {
  'use strict';
  const { Surface, bead, dither, tone, hash, K } = window.Miner, { followed, crowd: CROWD, mean: MEAN } = window.STORY;
  const PX = 2; // finer than the sky, so 200 orders each get a line of their own
  const LANES = ['CRM', 'Email & approvals', 'Warehouse', 'ERP & billing'], QUESTION = 'What should we automate first?';
  const CAPS = [[0, .12], [.12, .27], [.27, .44], [.44, .58], [.58, .72], [.72, .86], [.86, 1.5]]; // when each caption is on screen
  const GO = [.06, .235, .415, .545, .68, .82, .97], SETTLED = [.08, .235, .43, .6, .7, .84, 1]; // where a chapter reads best; its finished picture under reduced motion
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), lin = (a, b, x) => clamp((x - a) / (b - a)), ss = (a, b, x) => { const t = lin(a, b, x); return t * t * (3 - 2 * t); }, lerp = (a, b, t) => a + (b - a) * t;
  const chapterAt = (p) => Math.max(0, CAPS.findIndex(([a, b]) => p >= a && p < b)), day = (when) => when.split(' ').slice(1, 3).join(' ');

  function data() {
    let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647; // only for the dots' starting jumble
    const fgc = followed.map((o) => ({ id: o.id, s: o.ev[0].t, dur: o.dur, stuck: o.stuck, ev: o.ev.map((e) => ({ ...e, rx: rnd(), ry: rnd(), ap: rnd() })) }));
    const all = CROWD.map(([dur, stuck]) => ({ dur, stuck: stuck === 1, fg: -1 }));
    fgc.forEach((k, i) => all.splice(Math.round((i + .5) * all.length / fgc.length), 0, { dur: k.dur, stuck: k.stuck, fg: i }));
    all.forEach((r, i) => { r.nat = i; }); [...all].sort((a, b) => a.stuck - b.stuck || a.dur - b.dur).forEach((r, k) => { r.sorted = k; });
    return { fgc, all, firstStuck: all.filter((r) => !r.stuck).length, tmax: Math.max(...fgc.flatMap((k) => k.ev.map((e) => e.t))) * 1.03 };
  }

  function mount(root) {
    const q = (s) => root.querySelector(s), qa = (s) => [...root.querySelectorAll(s)], pin = q('.pin'), cv = q('[data-picture]'), over = q('[data-words]'), s = new Surface(cv, 1, 1), g = over.getContext('2d');
    const { fgc: FGC, all: ALL, firstStuck, tmax: TMAX } = data(), reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const css = getComputedStyle(document.documentElement), v = (n) => css.getPropertyValue('--' + n).trim(), C = { fg: v('ink'), muted: v('muted'), warn: v('warn'), bg: v('paper'), good: '#3f6b58' };
    let W = 0, H = 0, dpr = 1, narrow = false, short = false, A = { x: 0, y: 0, w: 0, h: 0 }, BASE = 1, glow = null, banks = [], behind = null, behindAt = -1;

    /* ---------- pixels; a = how much of it is there, 0..1 ---------- */
    const put = (x, y, c, a) => { if (a >= 1 || dither(x, y) < a) s.set(x, y, c); }, P = (n) => Math.round(n / PX);
    const block = (x, y, w, h, c, a) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) put(x + i, y + j, c, a); };
    const seg = (x0, y0, x1, y1, c, a, th = 1) => { x0 /= PX; y0 /= PX; x1 /= PX; y1 /= PX; const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)))); for (let i = 0; i <= n; i++) block(Math.round(lerp(x0, x1, i / n)), Math.round(lerp(y0, y1, i / n)), th, th, c, a); };
    const ball = (x, y, r, c, a) => { x = P(x); y = P(y); for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (i * i + j * j <= r * r + r * .8) put(x + i, y + j, c, a); };
    const dot = (x, y, size, warn, a) => { const r = Math.round(size); if (r < 1) return; ball(x, y, r, warn ? K.clay : K.deep, a); if (!warn && r > 1) ball(x, y, r - 1, K.white, a); };
    function scenery() { // a soft light behind the picture and two low banks of cloud
      glow = new Uint32Array(s.w * s.h); const cx = s.w * (narrow ? .5 : .62), cy = s.h * .52, R = s.w * (narrow ? .8 : .42), light = K['sky-1'];
      for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) { const d = 1 - Math.hypot((x - cx) / R, (y - cy) / (s.h * .56)); if (d > 0 && dither(x, y) < d * 1.7) glow[y * s.w + x] = light; }
      banks = [['cloud-4', 'sky-1', 'white'], ['cloud-3', 'cloud-4', 'white']].map((names, b) => {
        const w = Math.ceil(s.w * 1.35), h = Math.round(s.h * (b ? .12 : .17)), c = new Surface(document.createElement('canvas'), w, h), ramp = names.map((n) => K[n]), n = Math.round(w / (h * .8)) + 3;
        for (let k = 0; k < n; k++) { const r = Math.round(h * (.4 + .4 * hash(k, b * 9 + 2))), X = Math.round((k + hash(k, b + 5)) / n * w), Y = Math.round(h * .98 - r * .25 * hash(k, b)); for (let j = -r; j < h - Y; j++) { const half = Math.floor(Math.sqrt(r * r - Math.min(j, 0) ** 2)); for (let i = -half; i <= half; i++) c.set(X + i, Y + j, tone(ramp, .95 - .5 * (j / r + 1), X + i, Y + j)); } }
        return c;
      });
    }
    function backdrop(p) {
      if (!glow) { scenery(); behind = null; } if (behind && behindAt === p) { s.buf.set(behind); return; } // standing still: nothing behind the picture has changed
      s.buf.set(glow); const up = ss(.86, .95, p); // the clouds come up for the last chapter
      banks.forEach((c, b) => { const off = Math.round((c.w - s.w) * p * (b ? 1 : .45)), top = s.h - c.h + Math.round(c.h * (.35 - .35 * up)); for (let y = Math.max(0, top); y < s.h; y++) for (let x = 0; x < s.w; x++) { const col = c.buf[(y - top) * c.w + x + off]; if (col) s.buf[y * s.w + x] = col; } });
      for (let y = s.h - 28; y < s.h; y++) for (let x = 0; x < s.w; x++) if (dither(x, y) > (s.h - y) / 28) s.set(x, y, 0); // dissolves into the page below
      (behind ||= new Uint32Array(s.buf.length)).set(s.buf); behindAt = p;
    }

    /* ---------- words ---------- */
    const font = (o) => `${o.weight || 400} ${o.size || 13}px ${o.mono ? '"Geist Mono",monospace' : 'Geist,system-ui,sans-serif'}`, textW = (t, o = {}) => { g.font = font(o); return g.measureText(t).width; };
    const text = (t, x, y, o = {}) => { const a = (o.alpha ?? 1) * BASE; if (a <= .01) return; g.globalAlpha = a; g.textAlign = o.align || 'left'; g.font = font(o); if (o.halo) { g.lineJoin = 'round'; g.lineWidth = 5; g.strokeStyle = C.bg; g.strokeText(t, x, y); } g.fillStyle = o.color || C.fg; g.fillText(t, x, y); g.globalAlpha = 1; };

    let now = 1.7; // seconds, for the small scenes beside the labels; stands still under reduced motion
    const CW = 40, CH = 32, clip = (name, x, y, alpha, seed = 0) => { // top left corner in CSS pixels
      const a = alpha * BASE, ox = P(x), oy = P(y); if (a <= .02) return;
      window.CLIPS[name]((X, Y, w, h, c) => { for (let j = Math.max(0, Y); j < Math.min(17, Y + h); j++) for (let i = Math.max(0, X); i < Math.min(20, X + w); i++) put(ox + i, oy + j, c, a); }, now + seed * 1.37);
    };

    function render(p) {
      g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H); backdrop(p);
      const toLane = ss(.13, .21, p), link = ss(.28, .33, p), collapse = ss(.34, .41, p), zoom = ss(.45, .52, p), grown = (k) => ss(.47 + k * .00025, .55 + k * .00025, p), sort = ss(.6, .67, p), avgL = ss(.62, .66, p), dim = ss(.73, .77, p), fade = 1 - ss(.86, .9, p); BASE = fade;
      const DMAX = 62, X = (t) => A.x + t / TMAX * A.w, XD = (d) => A.x + Math.min(d, DMAX) / DMAX * A.w, laneY = (l) => A.y + A.h * (.14 + l * .24), fgRow = (i) => A.y + A.h * (.08 + i * (.84 / (FGC.length - 1)));
      const rows = ALL.length, gap = 16, rowH = (A.h - gap) / rows, rowOf = (r) => lerp(A.y + (r.nat + .5) * (A.h / rows), A.y + (r.sorted + .5) * rowH + (r.sorted >= firstStuck ? gap : 0), sort), thick = Math.max(1, Math.ceil(rowH / PX));

      if (zoom > 0) { // the crowd
        for (const late of [false, true]) for (const r of ALL) { if (r.fg >= 0 || r.stuck !== late) continue; const len = (XD(r.dur) - A.x) * grown(r.nat); if (len <= 0) continue; const even = Math.round(lerp(r.nat, r.sorted, sort)) % 2; block(P(A.x), P(rowOf(r)), Math.max(1, P(len)), thick, late ? (even ? K.clay : K['clay-2']) : even ? K.rose : K.stone, fade * (late ? 1 : 1 - dim * .86)); }
        const axis = zoom * (1 - dim), base = A.y + A.h + 24; text('placed', A.x, base, { color: C.muted, alpha: axis, halo: true }); clip('order placed', A.x + 48, base - 18, axis); clip('days', XD(30) + 32, base - 18, axis); clip('days', XD(60) - 72, base - 18, axis, .5); text('30 days', XD(30), base, { color: C.muted, align: 'center', alpha: axis, halo: true }); text('60 days', XD(60), base, { color: C.muted, align: 'center', alpha: axis, halo: true });
        if (avgL > 0) {
          const x = XD(MEAN), a = avgL * (1 - dim); for (let y = P(A.y - 14); y < P(A.y + A.h + 6); y++) if (y % 5 < 3) put(P(x), y, K.ink, a * fade); clip('average', x + 8 + textW(`dashboard average: ${Math.round(MEAN)} days`, { weight: 600 }) + 10, A.y - 40, a); const yes = sort * (1 - dim); clip('paid', XD(30) - CW / 2, A.y + firstStuck * rowH * .5 - 52, yes); clip('reminder', XD(DMAX) - textW('needed payment reminders', { size: 14, weight: 600 }) - CW - 10, A.y + gap + firstStuck * rowH - 34, yes);
          text(`dashboard average: ${Math.round(MEAN)} days`, x + 8, A.y - 16, { weight: 600, alpha: a, halo: true });
          text('paid without a reminder', XD(30), A.y + firstStuck * rowH * .5, { size: 14, color: C.muted, alpha: sort * (1 - dim), halo: true });
          text('needed payment reminders', XD(DMAX), A.y + gap + firstStuck * rowH - 8, { size: 14, color: C.warn, weight: 600, align: 'right', alpha: sort * (1 - dim), halo: true });
        }
      }

      const laneA = toLane * (1 - collapse); // the systems each record sits in
      if (laneA > .01) { const fine = laneA * ss(.18, .22, p); LANES.forEach((name, l) => {
        const y = laneY(l), fw = textW('looks fine'); clip(name, narrow ? A.x + (short ? textW(name) + 10 : 0) : A.x - 20 - CW, narrow ? y - (short ? 42 : 62) : y - 46, laneA, l); seg(A.x - 8, y, A.x + A.w + 8, y, K.stone, laneA * fade * .8);
        if (narrow) { text(name, A.x, y - 11, { color: C.muted, alpha: laneA, halo: true }); text('looks fine', A.x + A.w, y - 11, { color: C.good, align: 'right', alpha: fine, halo: true }); }
        else { text(name, A.x - 20, y + 4, { color: C.muted, align: 'right', alpha: laneA }); text('looks fine', A.x - 20, y + 21, { color: C.good, align: 'right', alpha: fine }); }
        g.globalAlpha = fine * fade; g.fillStyle = C.good; g.fillRect((narrow ? A.x + A.w : A.x - 20) - fw - 12, narrow ? y - 18 : y + 14, 6, 6); g.globalAlpha = 1;
      }); }

      FGC.forEach((k, i) => { // the followed orders
        const r = ALL.find((x) => x.fg === i), pts = k.ev.map((e) => { let x = lerp(A.x + e.rx * A.w, X(e.t), toLane), y = lerp(A.y + e.ry * A.h, laneY(e.lane), toLane); y = lerp(y, fgRow(i), collapse); return [lerp(x, XD(e.t - k.s), zoom), lerp(y, rowOf(r), zoom)]; }), a = fade * (1 - dim * (k.stuck ? 0 : .92));
        if (link > 0) { const c = zoom > .5 ? (k.stuck ? K.clay : K.rose) : K.deep, reach = link * (pts.length - 1), n = Math.max(1, Math.floor(reach + 1e-6)), th = zoom > .5 ? thick : 1; for (let j = 1; j <= n; j++) seg(...pts[j - 1], ...pts[j], c, a, th); if (n < pts.length - 1 && reach > n) seg(...pts[n], lerp(pts[n][0], pts[n + 1][0], reach - n), lerp(pts[n][1], pts[n + 1][1], reach - n), c, a, th); }
        k.ev.forEach((e, j) => dot(...pts[j], 3 * (1 - zoom) * ss(e.ap * .08, e.ap * .08 + .025, p), e.warn, a));
        if (i === 0 && collapse > .5 && zoom < .5) { // order 990201, named and dated once it is a timeline
          const al = ss(.39, .42, p) * (1 - zoom * 2); const title = `Order ${k.id} · placed ${day(k.ev[0].when)}`, ty = pts[0][1] - (short ? 48 : 74); text(title, pts[0][0], ty, { weight: 600, alpha: al, halo: true }); clip('order placed', pts[0][0] + textW(title, { weight: 600 }) + 10, ty - (short ? 26 : 21), al);
          k.ev.forEach((e, j) => { const [x, y] = pts[j]; if (j === k.ev.length - 1) { const w = `paid ${day(e.when)}`; text(w, x, y + 24, { align: 'right', alpha: al, halo: true }); clip('paid', x - textW(w) - CW - 8, y + 6, al); } else if (e.a === 'delivered') { const w = `delivered ${day(e.when)}`; text(w, x - 4, y + 24, { alpha: al, halo: true }); clip('delivered', x + textW(w) + 4, y + 6, al); } else if (e.a === 'payment reminder') { text('reminder', x, y - 13, { color: C.warn, weight: 600, align: 'center', alpha: al, halo: true }); if (short) clip('reminder', x + textW('reminder', { weight: 600 }) / 2 + 4, y - 40, al, j); else clip('reminder', x - CW / 2, y - 60, al, j); } });
        }
      });

      const rawA = (1 - toLane) * ss(.03, .07, p); // real steps with their real timestamps
      if (rawA > .01) { const side = CW + 8, boxes = [], seen = new Set(), dots = FGC.flatMap((k) => k.ev.map((e) => [A.x + e.rx * A.w, A.y + e.ry * A.h])); for (const k of FGC) for (const e of k.ev) {
        if (boxes.length >= (narrow ? 3 : 6)) break; if (e.ap > .7 || seen.has(e.a)) continue;
        const x = A.x + e.rx * A.w, y = A.y + e.ry * A.h, w = Math.max(textW(e.a), textW(e.when, { size: 11, mono: true })) + 13 + side, pad = narrow ? 1 : 6, spot = (left) => { const bx = left ? x - w - 4 : x, box = [bx - 4, y - (narrow ? 17 : 20), bx + w + 4, y + (narrow ? 18 : 24)]; return bx < A.x - 12 || bx + w > A.x + A.w + 14 || boxes.some((b) => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1]) || dots.some(([X, Y]) => X !== x && X > box[0] - pad && X < box[2] + pad && Y > box[1] - pad && Y < box[3] + pad) ? null : box; }, right = spot(false), box = right || spot(true), left = !right; if (!box) continue; // whichever side of the dot is free
        boxes.push(box); seen.add(e.a);
        const o = { align: left ? 'right' : 'left', alpha: rawA * ss(e.ap * .08, e.ap * .08 + .025, p), halo: true }, tx = left ? x - 13 - side : x + 13 + side; clip(e.a, left ? x - 13 - CW : x + 13, y - 16, o.alpha, boxes.length); text(e.a, tx, y - 1, o); text(e.when, tx, y + 14, { ...o, size: 11, mono: true, color: C.muted });
      } }
      if (collapse > .5 && zoom < .5) { const a = ss(.4, .43, p) * (1 - zoom * 2), w = 'each line is one order, placed to paid'; text(w, A.x, A.y + A.h + 24, { color: C.muted, alpha: a, halo: true }); clip('line', A.x + textW(w) + 10, A.y + A.h + 4, a); }
      s.flush();
    }

    /* ---------- captions and cards ---------- */
    const caps = qa('.cap'), rail = qa('.rail button'), segs = qa('.segs i'), skip = q('.skipbar'), hot = q('[data-hot]'), analyst = q('[data-analyst]'), typed = q('[data-typed]'), ans = q('[data-ans]'), hotBars = qa('.hrow .bar-fill'), fills = qa('.analyst .bar-fill'), steps = qa('.analyst .did'), box = q('.caps');
    let L = {}; // sizes are read on resize only, never per frame
    function measure() {
      const small = narrow && H < 700; analyst.classList.toggle('compact', small); hot.classList.toggle('compact', small); caps.forEach((c) => c.classList.remove('tight'));
      const top = box.offsetTop, tight = (i, h) => { if (narrow && top + caps[i].offsetHeight + 16 + h > H - 16) caps[i].classList.add('tight'); }; tight(5, hot.offsetHeight); tight(6, analyst.offsetHeight);
      const capH = caps.map((c) => c.offsetHeight), room = (i, h) => (narrow ? clamp((H - 32 - top - capH[i]) / h, .8, 1) : 1);
      L = { top, capH, hot: [hot.offsetWidth, hot.offsetHeight, room(5, hot.offsetHeight)], an: [analyst.offsetWidth, analyst.offsetHeight, room(6, analyst.offsetHeight)], rail: narrow ? W : rail[0].parentElement.offsetLeft };
    }
    const place = (el, [w, h, k], i, lift) => { const left = narrow ? (W - w * k) / 2 : Math.max(24, Math.min(A.x + A.w / 2 - w / 2, L.rail - 32 - w)), top = narrow ? L.top + L.capH[i] + 16 : H / 2 - h / 2; el.style.transform = `translate(${Math.round(left)}px,${Math.round(top + lift)}px)${k < 1 ? ` scale(${k})` : ''}`; };
    const show = (el, k) => { el.style.opacity = k; el.style.visibility = k > .01 ? '' : 'hidden'; };
    function dom(p, pc = p) {
      caps.forEach((c, i) => { const [a, b] = CAPS[i], out = 1 - ss(b - .03, b, pc), k = i ? ss(a - .005, a + .025, pc) * out : out, dy = reduce ? 0 : (1 - k) * 16; c.style.opacity = k; c.style.transform = narrow ? `translateY(${dy}px)` : `translateY(calc(-50% + ${dy}px))`; c.style.pointerEvents = k > .5 ? 'auto' : 'none'; });
      const ch = chapterAt(pc); rail.forEach((r, i) => { if (i === ch) r.setAttribute('aria-current', 'step'); else r.removeAttribute('aria-current'); }); segs.forEach((e, i) => { e.style.transform = `scaleX(${lin(CAPS[i][0], Math.min(CAPS[i][1], 1), pc)})`; });
      const sk = ss(0, .015, pc) * (1 - ss(.84, .86, pc)); skip.style.opacity = sk; skip.style.pointerEvents = sk > .5 ? 'auto' : 'none';
      show(hot, ss(.74, .78, p) * (1 - ss(.85, .87, p))); place(hot, L.hot, 5, reduce ? 0 : (1 - ss(.74, .78, p)) * 60); hotBars.forEach((b, i) => { b.style.scale = `${ss(.77 + i * .015, .81 + i * .015, p)} 1`; });
      const k = ss(.865, .89, p); show(analyst, k); place(analyst, L.an, 6, reduce ? 0 : (1 - k) * 80); typed.textContent = QUESTION.slice(0, Math.round(QUESTION.length * lin(.875, .9, p)));
      steps.forEach((e, i) => { const t = ss(.9 + i * .007, .906 + i * .007, p); e.style.opacity = t; e.style.translate = reduce ? '' : `0 ${(1 - t) * 12}px`; }); fills.forEach((f, i) => { f.style.scale = `${ss(.92 + i * .004, .93 + i * .004, p)} 1`; });
      const t = ss(.935, .95, p); ans.style.opacity = t; ans.style.translate = reduce ? '' : `0 ${(1 - t) * 12}px`;
    }

    /* ---------- the scroll loop runs only while the scene is on screen and still moving ---------- */
    function resize() {
      dpr = Math.min(2, devicePixelRatio || 1); W = pin.clientWidth; H = pin.clientHeight; over.width = W * dpr; over.height = H * dpr; narrow = W < 860; short = narrow && H < 760; measure(); const ax = Math.max(W * .38, 470);
      const ay = short ? Math.max(H * .42, L.top + Math.max(...L.capH.slice(0, 5)) + 54) : H * .42; A = narrow ? { x: 24, y: ay, w: W - 48, h: H * .88 - ay } : { x: ax + 60, y: H * .2, w: W - ax - 260, h: H * .6 }; s.resize(Math.ceil(W / PX), Math.ceil(H / PX)); glow = null; // drawn again when it is next needed
    }
    let cur = -1, raf = 0, timer = 0, last = 0, drawn = 0, inView = false; const progress = () => clamp(-root.getBoundingClientRect().top / (root.offsetHeight - pin.offsetHeight));
    const draw = (p) => { if (reduce) { const i = chapterAt(p); render(SETTLED[i]); dom(SETTLED[i], GO[i]); } else { render(p); dom(p); } };
    const frame = (ms) => { raf = 0; const to = progress(), dt = Math.min(400, Math.max(8, ms - last)), next = reduce || cur < 0 ? to : cur + (to - cur) * (1 - Math.exp(-dt / 110)), at = Math.abs(to - next) < .0002 ? to : next; last = ms; if (!reduce) now = ms / 1000; if (at !== cur) draw(cur = at); else if (ms - drawn > 40 && cur < .78) { drawn = ms; render(cur); } // the small scenes keep going between scrolls
      if (cur !== to) raf = requestAnimationFrame(frame); else if (!reduce && inView && cur < .78) timer = setTimeout(() => { timer = 0; raf = requestAnimationFrame(frame); }, 28); }, kick = () => { if (inView && !raf) { clearTimeout(timer); timer = 0; last = performance.now(); raf = requestAnimationFrame(frame); } }, again = () => { cur = -1; kick(); };
    new IntersectionObserver(([e]) => { inView = e.isIntersecting; if (inView) kick(); else { clearTimeout(timer); timer = 0; if (cur < 0) window.Miner.idle(() => { if (cur < 0) draw(cur = progress()); }); else draw(cur = progress()); } }).observe(root);
    const go = (i, now) => scrollTo({ top: root.getBoundingClientRect().top + scrollY + GO[i] * (root.offsetHeight - pin.offsetHeight), behavior: reduce || now ? 'instant' : 'smooth' });
    rail.forEach((b, i) => { b.onclick = () => go(i); }); caps.forEach((c, i) => c.addEventListener('focusin', () => { [0, 150, 500].forEach((ms) => setTimeout(() => { if (c.contains(document.activeElement) && chapterAt(progress()) !== i) go(i, true); }, ms)); })); // after the browser's own scroll to the focused link
    addEventListener('scroll', kick, { passive: true }); resize(); new ResizeObserver(() => { if (pin.clientWidth === W && pin.clientHeight === H) return; resize(); again(); }).observe(pin); document.fonts?.ready.then(() => { measure(); again(); });
  }

  /* one card per distinct company, with a filter */
  function companies(root) {
    const nf = new Intl.NumberFormat('en-US'), all = window.COMPANIES.filter((c) => c.id !== 'om2023'), buttons = [...root.querySelectorAll('[data-kind]')], said = root.querySelector('[aria-live]');
    root.querySelector('.cogrid').innerHTML = all.map((c) => { const j = window.JOURNEY[c.id]; return `<li data-of="${c.kind}"><a class="co" href="/app?dataset=${c.id}" aria-labelledby="co-${c.id}-t co-${c.id}-k" aria-describedby="co-${c.id}-d"><div class="co-top"><div class="co-tags"><span>${c.process}</span><span id="co-${c.id}-k"${c.kind === 'real' ? ' class="real"' : ''}>${c.kind === 'real' ? 'real data' : 'simulated'}</span></div><p>Half the ${j.label} finish within <b>${j.days} days</b>; 1 in 10 take over ${j.slow}.</p></div>
      <div class="co-body"><h3 id="co-${c.id}-t">${c.title}</h3><p id="co-${c.id}-d">${c.blurb}</p><p class="co-facts">${nf.format(j.count)} ${j.label} · ${c.period}</p><div class="co-sus">${c.suspects.slice(0, 2).map((x) => `<span>${x}</span>`).join('')}</div><div class="co-go">Ask about this company <svg class="ico" aria-hidden="true"><use href="#i-right"/></svg></div></div></a></li>`; }).join('');
    const cards = [...root.querySelectorAll('[data-of]')], of = (k) => cards.filter((c) => k === 'all' || c.dataset.of === k);
    buttons.forEach((b) => { const k = b.dataset.kind; b.insertAdjacentHTML('beforeend', ` <span>${of(k).length}</span>`); b.onclick = () => { buttons.forEach((x) => x.setAttribute('aria-pressed', x === b)); cards.forEach((c) => { c.hidden = !of(k).includes(c); }); const n = of(k).length; said.textContent = `Showing ${n} companies${{ all: '', real: ' with real data', simulated: ' with simulated data' }[k]}`; }; });
  }
  addEventListener('DOMContentLoaded', () => { companies(document.getElementById('cases')); mount(document.getElementById('scene')); });
})();

/* The footer is a mine. The sun sets on the surface, a lift rides down as you scroll, and each of the two layers of rock is one company.
   Its copper seam is the wait that costs that company the most days (waits in ../companies.js); the paler ore is the next three, all to scale.
   A lamp follows the pointer and shows old paperwork buried in the rock. The links at the bottom are ordinary HTML on top. */
(() => {
  'use strict';
  const { stage, Surface, bead, halo, dither, tone, hash, mix, pack, C, K } = window.Miner, PX = 3, TAU = Math.PI * 2;
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), lerp = (a, b, t) => a + (b - a) * t, reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const wave = (x, seed) => Math.sin(x * .031 + seed * 2.1) * 2.2 + Math.sin(x * .083 + seed * 5.3) * 1.2;

  /* old paperwork, 9 x 9: . empty, # light, o darker, x copper */
  const FOSSILS = [
    '######...|#oooo##..|#....###.|#.ooo..#.|#......#.|#.ooooo#.|#......#.|#.oo.xx#.|########.', // invoice
    '#########|#oo###oo#|#oo###oo#|#oo###oo#|#ooo#ooo#|#ooooooo#|#ooooooo#|#ooooooo#|#########', // parcel
    '..#####..|.#ooooo#.|#ooo#ooo#|#ooo#ooo#|#ooo##oo#|#ooooooo#|#ooooooo#|.#ooooo#.|..#####..', // clock
    '..#####..|.#xxxxx#.|#xx#x#xx#|#x#xxxxx#|#xx###xx#|#xxxxx#x#|#xx#x#xx#|.#xxxxx#.|..#####..', // coin
    '...###...|..#ooo#..|..#ooo#..|...###...|....#....|...###...|.#######.|.#ooooo#.|.#######.', // rubber stamp
    '.######..|#......#.|#.####.#.|#.#..#.#.|#.#..#.#.|#.#..#.#.|#.#....#.|..#...#..|...###...', // paper clip
    '########.|#o####o##|#o#oo#oo#|#o####oo#|#ooooooo#|#o#####o#|#o#ooo#o#|#o#ooo#o#|#########', // floppy disk
    '.........|#########|##ooooo##|#o#ooo#o#|#oo#o#oo#|#ooo#ooo#|#ooooooo#|#########|.........', // letter
  ].map((r) => r.split('|'));

  /* bigger finds: [width, height, paint(r)], r(x, y, w, h, shade) with shade 0 outline, 1 body, 2 light, 3 copper */
  const RELICS = [
    [26, 24, (r) => { r(1, 0, 24, 17, 0); r(2, 1, 22, 15, 1); r(4, 3, 18, 10, 0); r(6, 5, 7, 1, 3); r(6, 7, 11, 1, 2); r(6, 9, 5, 1, 2); r(12, 9, 2, 1, 3); r(20, 14, 2, 1, 3); r(9, 17, 8, 2, 0); r(0, 19, 26, 5, 0); r(1, 20, 24, 3, 1); for (let i = 0; i < 11; i++) r(2 + i * 2, 20 + i % 2, 1, 1, 0); r(6, 22, 12, 1, 2); }], // the old terminal
    [17, 30, (r) => { r(0, 0, 17, 30, 0); for (let i = 0; i < 3; i++) { r(1, 1 + i * 9.5 | 0, 15, 8, 1); r(6, 3 + i * 9.5 | 0, 5, 1, 2); r(7, 6 + i * 9.5 | 0, 3, 1, 0); } r(4, 8, 9, 3, 2); r(5, 9, 5, 1, 3); }], // a filing cabinet, one drawer not quite shut
    [28, 19, (r) => { r(8, 0, 13, 8, 0); r(9, 1, 11, 7, 2); r(11, 3, 7, 1, 1); r(11, 5, 5, 1, 3); r(0, 7, 28, 12, 0); r(1, 8, 26, 10, 1); r(2, 9, 6, 8, 0); r(3, 10, 4, 6, 2); for (let i = 0; i < 9; i++) r(17 + i % 3 * 3, 10 + (i / 3 | 0) * 3, 2, 1, 2); r(10, 10, 5, 3, 0); r(11, 11, 3, 1, 3); }], // a fax machine
    [24, 22, (r) => { r(3, 0, 18, 9, 0); r(4, 1, 16, 7, 2); r(6, 3, 12, 1, 1); r(6, 5, 8, 1, 1); r(0, 8, 24, 14, 0); r(1, 9, 22, 12, 1); r(3, 10, 18, 2, 0); for (let i = 0; i < 18; i++) r(3 + i % 6 * 3, 14 + (i / 6 | 0) * 2, 2, 1, i === 9 ? 3 : 2); }], // a typewriter
  ];
  function relics(g, w, h, both, taken, shades) { // each goes in the first empty stretch of rock that fits
    RELICS.forEach(([W, H, paint], k) => { for (let q = 0; q < 160; q++) {
      const X = Math.round(3 + hash(q, k + 81) * (w - W - 6)), Y = Math.round(g.ground + 14 + hash(q, k + 91) * (h - H - g.ground - 18)); if (Math.abs(X + W / 2 - g.x) < g.half + 5 + W / 2 || taken.some((b) => X + W + 3 > b[0] && X - 3 < b[2] && Y + H + 2 > b[1] && Y - 2 < b[3])) continue;
      taken.push([X - 6, Y - 5, X + W + 6, Y + H + 5]); const i = g.rows.findIndex((r) => Y + H / 2 < r.bottom), sh = shades[i < 0 ? g.rows.length : i], lit = [K['cloud-1'], K.deep, K['cloud-3'], K.clay], dim = [sh.line, sh.d[0], sh.l[0], sh.l[1]], buf = {}, cells = []; g.finds.push({ x: X, y: Y, w: W, h: H, cells });
      paint((x, y, a, b, c) => { for (let j = y; j < y + b; j++) for (let n = x; n < x + a; n++) buf[j * 100 + n] = c; }); for (const at in buf) { const x = at % 100, y = at / 100 | 0; both(X + x, Y + y, dim[buf[at]], lit[buf[at]]); cells.push((Y + y) * w + X + x); } break;
    } });
  }

  function mine(root) {
    const canvas = root.querySelector('canvas'), rows = [...root.querySelectorAll('.layer')], shaftEl = root.querySelector('[data-shaft]'), ground = root.querySelector('[data-ground]'), word = root.querySelector('[data-word]'), short = root.hasAttribute('data-short'); // data-short on the footer: the whole mine in 70% of the window (see footer.css)
    let G = null, car = null, speed = 0, wheel = 0, last = 0, hover = -1, lamp = null, lampOn = 0; const lit = rows.map(() => 0), been = rows.map(() => 0);

    /* everything that never moves is drawn twice: in the dark and by lamplight */
    function build(w, h) {
      const top = root.getBoundingClientRect().top, y = (el, edge = 'top') => Math.round((el.getBoundingClientRect()[edge] - top) / PX), sr = shaftEl.getBoundingClientRect(), left = root.getBoundingClientRect().left;
      const g = { w, h, x: Math.round((sr.left + sr.width / 2 - left) / PX), half: Math.round(sr.width / 2 / PX), ground: y(ground), rows: rows.map((r) => ({ top: y(r), bottom: y(r, 'bottom'), mid: Math.round((y(r) + y(r, 'bottom')) / 2) })), dark: new Uint32Array(w * h), light: new Uint32Array(w * h) };
      const base = [...rows.keys(), rows.length].map((i) => mix(C.deep, C.ink, .06 + i * .75 / rows.length)), n = rows.length, edge = (i, x) => (i === 0 ? g.ground + 7 : g.rows[Math.min(i, n) - 1][i > n - 1 ? 'bottom' : 'bottom']) + wave(x, i);
      const shades = base.map((c) => ({ d: [mix(c, [0, 0, 0], .13), c, mix(c, C.rose, .1)].map((v) => pack(v)), l: [mix(c, C.rose, .16), mix(c, C.rose, .27), mix(c, C.stone, .3)].map((v) => pack(v)), line: pack(mix(c, C.rose, .3)), lineLit: pack(mix(c, C.stone, .55)) }));
      for (let x = 0; x < w; x++) {
        const lean = shades.map((_, i) => wave(x, i) * .8 + Math.sin(x * .02 + i) * 3);
        const cuts = [Math.round(edge(0, x)), ...g.rows.map((r, i) => Math.round(r.bottom + (i === n - 1 ? 0 : 0) + wave(x, i + 1)))];
        for (let Y = Math.max(0, g.ground); Y < h; Y++) {
          const at = Y * w + x; if (Y < cuts[0]) { const soil = [K.stone, K.rose, K.deep]; g.dark[at] = g.light[at] = tone(soil, (Y - g.ground) / 7, x, Y); continue; }
          let i = 0; while (i < n && Y >= cuts[i + 1]) i++; const s = shades[i];
          const grain = .5 + .32 * Math.sin(Y * .42 + lean[i]) + .3 * (hash(x >> 2, (Y >> 1) + i * 31) - .5), seam = i > 0 && Y === cuts[i];
          g.dark[at] = seam ? s.line : tone(s.d, grain, x, Y); g.light[at] = seam ? s.lineLit : tone(s.l, grain, x, Y);
        }
      }
      const both = (x, Y, d, l) => { if (x >= 0 && Y >= 0 && x < w && Y < h) { g.dark[Y * w + x] = d; g.light[Y * w + x] = l; } };
      // paperwork in the rock: barely there until a lamp passes
      const taken = [...root.querySelectorAll('.seam,.deep-row>*,.fine,[data-word]')].map((e) => { const b = e.getBoundingClientRect(); return [(b.left - left) / PX, (b.top - top) / PX, (b.right - left) / PX, (b.bottom - top) / PX]; }), solid = [...root.querySelectorAll('.deep-row>*,.fine')].map((e) => { const b = e.getBoundingClientRect(); return [(b.left - left) / PX, (b.top - top) / PX, (b.right - left) / PX, (b.bottom - top) / PX]; }), spots = Math.round(w * (h - g.ground) / 1300); g.solid = solid;
      g.finds = []; relics(g, w, h, both, taken, shades); for (let q = 0, k = 0; q < spots * 4 && k < clamp(Math.round(spots * .16), 8, 24); q++) {
        const f = FOSSILS[k % 8], X = Math.round(hash(q, 71) * (w - 12)) + 1, Y = Math.round(lerp(g.ground + 14, h - 14, hash(q, 72))), flip = hash(q, 73) > .5; if (Math.abs(X + 4 - g.x) < g.half + 9 || taken.some((b) => X + 11 > b[0] && X - 2 < b[2] && Y + 11 > b[1] && Y - 2 < b[3])) continue; taken.push([X - 4, Y - 4, X + 13, Y + 13]);
        k++; const cells = []; g.finds.push({ x: X, y: Y, w: 9, h: 9, cells }); const i = clamp(g.rows.findIndex((r) => Y < r.bottom), 0, n), sh = shades[i < 0 ? n : i]; f.forEach((line, j) => [...line].forEach((ch, q) => { if (ch === '.') return; const x = X + (flip ? 8 - q : q), at = (Y + j) * w + x; cells.push(at); if (ch !== 'o' && dither(x, Y + j) < .3) g.dark[at] = sh.line; g.light[at] = ch === 'x' ? K.clay : ch === '#' ? K['cloud-2'] : K.rose; }));
      }
      // ore, to scale: 1 lump for each share of the four longest waits
      const ore = [[[K.deep, pack(mix(C.clay, C.deep, .45)), pack(mix(C.clay, C.deep, .2))], [pack(mix(C.clay, C.deep, .35)), K.clay, K['clay-2'], K.dawn]], [[pack(mix(C.deep, C.ink, .4)), pack(mix(C.rose, C.deep, .55))], [K.deep, K.rose, K['cloud-2'], K['cloud-4']]]];
      rows.forEach((r, i) => {
        const e = r.querySelector('.seam').getBoundingClientRect(), x0 = (e.left - left) / PX, W = e.width / PX, Y0 = (e.top + e.height / 2 - top) / PX, tall = e.height / PX, days = r.dataset.waits.split(',').map(Number), sum = days.reduce((a, b) => a + b, 0); let from = 0;
        days.forEach((d, k) => { const long = W * d / sum, gap = k < 3 ? 2 : 0, count = Math.max(3, Math.round(long * tall / 17)); for (let q = 0; q < count; q++) {
          const u = (q + .5 * hash(q, i * 9 + k)) / count, x = Math.round(x0 + from + 3 + u * Math.max(1, long - 6 - gap)), swell = tall * .36 * (.55 + .45 * Math.sin(u * Math.PI)), Y = Math.round(Y0 + wave(x0 + from + u * long, i + 3) * .7 + (hash(q, k * 7 + i) - .5) * 2 * swell), rad = 1 + Math.round(1.9 * hash(q + 3, k + i * 5));
          for (let j = -rad; j <= rad; j++) for (let p = -rad; p <= rad; p++) if (Math.abs(p) + Math.abs(j) <= rad * 1.45) { const v = .62 - .32 * (p + j) / rad, m = ore[k ? 1 : 0]; both(x + p, Y + j, tone(m[0], v, x + p, Y + j), tone(m[1], v, x + p, Y + j)); }
        } from += long; });
      });
      // the name, cut into the bedrock
      const wr = word.getBoundingClientRect(), ww = Math.round(wr.width / PX), wh = Math.round(wr.height / PX), wx = Math.round((wr.left - left) / PX), wy = Math.round((wr.top - top) / PX), t = document.createElement('canvas'), two = innerWidth <= 700 && !short, lines = two ? ['Process', 'Miner'] : ['Process Miner']; t.width = ww; t.height = wh;
      const q = t.getContext('2d', { willReadFrequently: true }); let size = 200; const longest = () => { q.font = `400 ${size}px "Geist Pixel"`; return Math.max(...lines.map((l) => q.measureText(l).width)); }; const wide = longest(), full = size * (ww - 2) / wide, beside = !two && q.measureText(' ').width * full / size < 19; size = Math.floor(beside ? size * (ww - 26) / wide : full); longest(); q.textBaseline = 'alphabetic'; g.two = two || beside; g.base = lines.map((l, i) => Math.round(size * (.76 + i * .92))); g.spot = Math.round(two ? q.measureText('Miner').width + 15 : beside ? q.measureText('Process Miner').width + 15 : q.measureText('Process ').width - 14); lines.forEach((l, i) => q.fillText(l, 0, g.base[i]));
      const px = q.getImageData(0, 0, ww, wh).data, ink = (x, Y) => x >= 0 && Y >= 0 && x < ww && Y < wh && px[(Y * ww + x) * 4 + 3] > 120, last = shades[n], cut = pack(short ? mix(base[n], C.rose, .6) : mix(base[n], [0, 0, 0], .42)), rim = pack(mix(base[n], C.rose, short ? .85 : .55)) /* the short name is small, so its edge is light instead of dark */;
      g.word = [wx, wy, ww, wh]; g.name = new Uint8Array(ww * wh);
      for (let Y = 0; Y < wh; Y++) for (let x = 0; x < ww; x++) { if (ink(x, Y)) { g.name[Y * ww + x] = 1; const v = Y / wh; both(wx + x, wy + Y, ink(x, Y - 1) && ink(x - 1, Y) ? tone([last.line, rim], .75 - v * .5, x, Y) : cut, ink(x, Y - 1) && ink(x - 1, Y) ? tone([K.clay, K['clay-2'], K.dawn], 1 - v, x, Y) : cut); } else if (ink(x - 1, Y) || ink(x, Y - 1)) both(wx + x, wy + Y, rim, K['cloud-3']); }
      // the shaft, with timber every few steps and a station at each layer
      const floor = g.rows[n - 1].bottom + (short ? 2 : 10); g.floor = floor; for (let Y = g.ground; Y < floor; Y++) for (let x = -g.half; x <= g.half; x++) { const side = Math.abs(x) >= g.half - 1, tie = (Y - g.ground) % 14 < 2; both(g.x + x, Y, side ? K.rose : tie ? pack(mix(C.deep, C.ink, .45)) : pack(mix(C.ink, [0, 0, 0], .35)), side ? K['cloud-2'] : tie ? K.deep : pack(mix(C.ink, C.deep, .3))); }
      g.rows.forEach((r) => { for (let x = -g.half - 4; x <= g.half + 4; x++) for (let j = 0; j < 2; j++) if (Math.abs(x) >= g.half) both(g.x + x, r.mid + 10 + j, j ? K.deep : K.rose, K['cloud-3']); });
      for (let x = -g.half - 3; x <= g.half + 3; x++) both(g.x + x, floor, K.rose, K['cloud-2']);
      return g;
    }

    const light = (s, x, y, R, k) => { for (let j = Math.max(-R, -y); j <= R; j++) { const Y = y + j; if (Y >= s.h || Y < G.ground) continue; for (let i = -R; i <= R; i++) { const X = x + i; if (X < 0 || X >= s.w) continue; const v = (1 - Math.hypot(i, j) / R) * k * 1.9; if (v > 0 && dither(X, Y) < v) s.buf[Y * s.w + X] = G.light[Y * s.w + X]; } } };

    function surface(s, t, sink) { // evening: the sun goes down behind the works as you go down the page
      const y = G.ground, S = clamp(s.w / 420, .62, 1.15), r = Math.round(25 * S), X = Math.round(s.w * (s.w < 260 ? .74 : .78)), Y = Math.round(y - r * lerp(1.5, -.35, sink));
      const dusk = [K['sky-3'], K['sun-1']], deep = Math.round(y * .5); for (let yy = y - deep; yy < y; yy++) { const v = ((yy - y + deep) / deep) ** 1.6 * (.35 + .5 * sink); for (let x = 0; x < s.w; x++) if (dither(x, yy) < v) s.set(x, yy, tone(dusk, v * .7, x, yy)); }
      for (let k = 0; k < 5; k++) { const u = (t * .012 + .06 * k + .012 * (k % 2)) % 1.2, bx = Math.round((u - .1) * s.w), by = Math.round(y * .62 + (k % 2 ? -1 : 1) * k * 2.2 + Math.sin(t * .6 + k) * 2), up = Math.sin(t * 7 + k * 1.4) > 0; [[-3, up ? -2 : 1], [-2, up ? -1 : 0], [-1, 0], [0, 0], [1, 0], [2, up ? -1 : 0], [3, up ? -2 : 1]].forEach(([a, b]) => s.set(bx + a, by + b, K.deep)); } // birds going home
      halo(s, X, Y, Math.round(r * 2.5), K['sun-1'], .6); s.disc(X, Y, r, [K['sun-2'], K['sun-1']], (a, b) => .45 - b * .55);
      let x = -6; for (let k = 0; x < s.w; k++) { // warehouses on the skyline; their lights come on as the sun goes
        const W = Math.round((26 + 30 * hash(k, 41)) * S), H = Math.round((9 + 13 * hash(k, 42)) * S), kind = k % 3, near = Math.abs(x + W / 2 - G.x) < 34 + W / 2, c = K['cloud-3'], edge = K['cloud-2'];
        if (!near) { s.rect(x, y - H, W, H, c); s.rect(x, y - H, W, 1, edge); if (kind === 0) for (let i = 0; i < W - 7; i += 8) for (let q = 0; q < 5; q++) s.rect(x + i + q, y - H - q, 8 - q - 3, 1, c); if (kind === 1) { s.rect(x + 5, y - H - 11, 4, 11, c); s.rect(x + 5, y - H - 11, 4, 1, edge); for (let q = 0; q < 5; q++) { const a = (t * .22 + q / 5) % 1; if (a < .85) bead(s, x + 7 + a * 11 + Math.sin(a * 9 + k) * 2, y - H - 13 - a * 20, a > .3 ? 2 : 1, a > .55 ? K['cloud-4'] : K['cloud-3']); } }
          for (let i = 4; i < W - 4; i += 6) for (let q = 4; q < H - 3; q += 6) { const lit = sink * 1.5 > .25 + hash(i + k * 50, q); s.rect(x + i, y - H + q, 3, 2, lit ? K['sun-2'] : edge); } }
        x += W + Math.round(5 + 24 * hash(k, 43));
      }
    }
    function headframe(s) { // the winding tower
      const x = G.x, y = G.ground, H = Math.min(46, y - 17), c = K.deep; s.line(x - 6, y - H + 5, x - 17, y, c, 2); s.line(x + 6, y - H + 5, x + 27, y, c, 2); s.line(x - 6, y - H + 5, x - 6, y, c, 1); s.line(x + 6, y - H + 5, x + 6, y, c, 1);
      for (let k = 0; k < 4 && 14 + k * 9 < H; k++) { const a = y - 6 - k * 9; s.line(x - 6, a, x + 6, a - 8, K.rose, 1); s.line(x + 6, a, x - 6, a - 8, K.rose, 1); s.rect(x - 7 - Math.round((k ? 9 - k * 2.6 : 9)), a, 15 + Math.round(k ? 9 - k * 2.6 : 9), 1, c); }
      s.rect(x - 9, y - H + 4, 19, 2, c); for (let k = 0; k < 40; k++) { const a = k / 40 * TAU; s.rect(Math.round(x + Math.cos(a) * 8), Math.round(y - H - 5 + Math.sin(a) * 8), 1, 1, c); }
      for (let k = 0; k < 3; k++) { const a = wheel + k * Math.PI / 3; s.line(x - Math.cos(a) * 7, y - H - 5 - Math.sin(a) * 7, x + Math.cos(a) * 7, y - H - 5 + Math.sin(a) * 7, K.rose, 1); } s.rect(x - 1, y - H - 6, 3, 3, K.clay);
    }
    function train(s, t) { // carts leaving the shaft: more are loaded with copper for every layer the lift has reached
      const haul = Math.ceil(been.reduce((a, b) => a + b, 0) / rows.length * 5), y = G.ground, span = s.w - G.x + 80, u = (t * 9) % (span + 60), x0 = Math.round(G.x + 20 + u - 40); for (let x = G.x + 12; x < s.w; x++) { s.set(x, y - 1, K.deep); if (x % 6 < 2) s.set(x, y, K.deep); }
      for (let k = 0; k < 5; k++) { const x = x0 - k * 15; if (x < G.x + 14) continue; s.rect(x, y - 9, 12, 5, K.deep); s.rect(x + 1, y - 4, 10, 1, K.deep); s.rect(x + 1, y - 3, 3, 2, K.ink); s.rect(x + 8, y - 3, 3, 2, K.ink); s.rect(x + 12, y - 5, 3, 1, K.rose); s.rect(x + 1, y - 11, 4, 2, k < haul ? K.clay : K.rose); s.rect(x + 5, y - 12, 4, 3, k < haul ? K['clay-2'] : K.stone); s.rect(x + 9, y - 10, 2, 1, k < haul ? K.clay : K.rose); }
    }
    function lift(s, y, t) { // the car and its miner
      const x = G.x, h = G.half - 2, w = h * 2 + 1; for (let Y = G.ground - Math.min(46, G.ground - 17) + 2; Y < y - 12; Y++) s.set(x, Y, Y < G.ground ? K.deep : K.rose);
      s.rect(x - h, y - 12, w, 2, K['cloud-3']); s.rect(x - h, y + 10, w, 2, K['cloud-3']); s.rect(x - h, y - 10, 1, 20, K.rose); s.rect(x + h, y - 10, 1, 20, K.rose);
      const nod = Math.abs(speed) > 4 && !reduced.matches ? Math.round(Math.sin(t * 9) * .6) : 0, Y = y + nod; s.rect(x - 3, Y + 1, 7, 6, K['cloud-1']); s.rect(x - 3, y + 7, 2, 3, K.deep); s.rect(x + 2, y + 7, 2, 3, K.deep); s.rect(x - 2, Y - 3, 5, 4, K.dawn); s.set(x + 1, Y - 2, K.ink); s.rect(x - 4, Y - 5, 9, 2, K.clay); s.rect(x - 3, Y - 7, 7, 2, K.clay); s.rect(x + 3, Y - 6, 2, 2, K.white); s.rect(x - 1, Y + 2, 1, 5, K.rose);
    }

    let crumbs = [], struck = -1, font = false; // the name is cut with the pixel font, so nothing is built before it arrives
    function chipper(s, t, still) { // the second miner, forever working on the name
      const [wx, wy, ww, wh] = G.word, two = G.two, face = two ? -1 : 1, foot = wy + G.base[G.base.length - 1], x = wx + G.spot, u = still ? .2 : (t % 1.25) / 1.25, a = u < .5 ? -2.3 * (u / .5) : u < .62 ? -2.3 + 2.6 * ((u - .5) / .12) : .3 * (1 - (u - .62) / .38), hit = Math.floor(t / 1.25 - .62);
      light(s, x + face * 7, foot - 9, 17, .75);
      s.rect(x - 2, foot - 4, 2, 4, K.deep); s.rect(x + 1, foot - 4, 2, 4, K.deep); s.rect(x - 2, foot - 10, 5, 6, K['cloud-1']); s.rect(x - 2, foot - 14, 5, 4, K.dawn); s.set(x + face * 2, foot - 13, K.ink); s.rect(x - 3, foot - 16, 7, 2, K.clay); s.rect(x - 2, foot - 18, 5, 2, K.clay); s.set(x + face * 2, foot - 17, K.white);
      const hx = x + face * 2, hy = foot - 8, ex = hx + face * Math.cos(a) * 9, ey = hy + Math.sin(a) * 9; s.line(hx, hy, Math.round(ex), Math.round(ey), K['clay-2'], 1); const px = -Math.sin(a), py = Math.cos(a); for (let k = -4; k <= 4; k++) s.rect(Math.round(ex + face * px * k - face * Math.cos(a) * Math.abs(k) * .3), Math.round(ey + py * k - Math.sin(a) * Math.abs(k) * .3), 1, 1, K['cloud-4']);
      if (!still && hit !== struck) { struck = hit; for (let k = 0; k < 7; k++) crumbs.push({ x: x + face * 12, y: foot - 6, vx: -face * (8 + 26 * hash(k, hit)), vy: -14 - 26 * hash(k, hit + 9), life: .35 + .3 * hash(k, hit + 4), s: 1, c: k % 2 ? K['clay-2'] : K.white }); }
    }

    const again = stage(canvas, (s, w, h, t) => {
      if (!font) return; if (!G || G.w !== w || G.h !== h || G.stale) G = build(w, h);
      const dt = clamp(t - last, 0, .25) || .03; last = t; const box = root.getBoundingClientRect(), come = clamp((innerHeight - box.top) / box.height), seen = short ? lerp(G.ground - 12, G.rows[G.rows.length - 1].mid, clamp((come - .4) / .5)) : (innerHeight * .56 - box.top) / PX, stops = G.rows.map((r) => r.mid);
      const sink = short ? come * .6 : clamp((innerHeight * .92 - (box.top + G.ground * PX)) / (innerHeight * .75)), halts = [G.ground - 12, ...stops], to = hover >= 0 ? stops[hover] : halts.reduce((a, b) => (Math.abs(b - seen) < Math.abs(a - seen) ? b : a)); // it stops at the nearest layer
      if (car === null || reduced.matches) car = to; const was = car; car += (to - car) * (1 - Math.exp(-dt / .28)); speed = (car - was) / dt; wheel += (car - was) * .13;
      const Y = Math.round(car); if (!reduced.matches) lampOn += ((lamp ? 1 : 0) - lampOn) * (1 - Math.exp(-dt / .15)); else lampOn = lamp ? 1 : 0;
      const above = box.top + G.ground * PX > -300; if (above) surface(s, t, sink); // nobody can see the sky from down here
      s.buf.set(G.dark.subarray(G.ground * w), G.ground * w);
      let near = -1; stops.forEach((m, i) => { const on = Math.abs(m - car) < (G.rows[i].bottom - G.rows[i].top) * .42; if (on) near = i; lit[i] = reduced.matches ? +on : clamp(lit[i] + (on ? dt * 1.6 : -dt * 1.1)); });
      rows.forEach((r, i) => { r.classList.toggle('at', i === near); const k = lit[i]; if (!k) return; const R = G.rows[i], e = 1 - (1 - k) ** 2, reach = e * (w - G.x + 40); for (let yy = R.top; yy < R.bottom; yy++) { const v = 1 - Math.abs(yy - R.mid) / (R.bottom - R.top) * 1.7; if (v <= 0) continue; for (let x = Math.max(0, G.x - Math.round(reach * .6)); x < Math.min(w, G.x + reach); x++) { const d = x < G.x ? (G.x - x) / (reach * .6) : (x - G.x) / reach; if (dither(x, yy) < Math.min(v, (1 - d) * 3) * .95) s.buf[yy * w + x] = G.light[yy * w + x]; } } });
      G.rows.forEach((r, i) => { if (i === near) been[i] = 1; const x = G.x + G.half + 3, y = r.mid + 4; s.rect(x, y - 1, 1, 7, K.rose); s.rect(x - 1, y, 3, 3, been[i] ? K['sun-2'] : K.deep); if (been[i]) { s.set(x, y + 1, K.white); light(s, x, y + 1, 11, .45 + (reduced.matches ? 0 : .05 * Math.sin(t * 5 + i * 2))); s.rect(x - 1, y, 3, 3, K['sun-2']); s.set(x, y + 1, K.white); } }); // a lantern stays lit at every layer the lift has been to
      if (G.word) chipper(s, t, reduced.matches);
      crumbs = crumbs.filter((c) => { c.vy += 90 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.life -= dt; if (c.life > 0) s.rect(Math.round(c.x), Math.round(c.y), c.s, c.s, c.c); return c.life > 0; });
      if (Y > G.ground) light(s, G.x, Y, 34, .8); if (lamp && lampOn > .02) light(s, Math.round(lamp[0] / PX), Math.round((lamp[1] - box.top) / PX), Math.round(38 * lampOn), 1);
      rows.forEach((r, i) => { if (lit[i] < .9 || reduced.matches) return; const e = r.querySelector('.seam'); for (let k = 0; k < 3; k++) { const a = (t * .8 + k / 3) % 1, id = Math.floor(t * .8 + k / 3) + k * 17, X = Math.round((e.getBoundingClientRect().left - box.left + hash(id, i) * e.offsetWidth * .5) / PX), yy = Math.round(G.rows[i].mid + (e.getBoundingClientRect().top + e.offsetHeight / 2 - box.top) / PX - G.rows[i].mid + (hash(id, i + 9) - .5) * 9); if (a < .5) { s.rect(X, yy, 1, 1, K.white); if (a > .12 && a < .36) { s.rect(X - 1, yy, 3, 1, K.white); s.rect(X, yy - 1, 1, 3, K.white); } } } }); // glints on the copper
      if (!reduced.matches && G.word) { const [wx, wy, ww, wh] = G.word, u = (t % 7) / 3.2, at = wx - 40 + u * (ww + 80); if (u < 1) for (let yy = wy; yy < wy + wh; yy++) for (let x = Math.max(wx, Math.round(at - 34 + (yy - wy) * .4)); x < Math.min(wx + ww, at + 34 + (yy - wy) * .4); x++) { const v = 1 - Math.abs(x - at - (yy - wy) * .4) / 34; if (G.name[(yy - wy) * ww + x - wx] && dither(x, yy) < v * 1.5) s.buf[yy * w + x] = G.light[yy * w + x]; } } // a light goes along the name now and then
      if (above) headframe(s); if (above) train(s, reduced.matches ? 8 : t); lift(s, Y, t);
    }, { fps: 30 });

    /* a click on bare rock digs it out; what is underneath stays lit */
    function dig(px, py) {
      if (!G || py < G.ground + 7) return; const R = 8, seed = px * 7 + py; for (let j = -R - 3; j <= R + 3; j++) for (let i = -R - 3; i <= R + 3; i++) { const X = px + i, Y = py + j; if (G.solid.some((b) => X > b[0] - 2 && X < b[2] + 2 && Y > b[1] - 1 && Y < b[3] + 1)) continue; const d = Math.hypot(i, j) + 3.5 * (hash((X >> 1) + seed, Y >> 1) - .5); if (X < 0 || X >= G.w || Y < G.ground + 7 || Y >= G.h || d > R || (Math.abs(X - G.x) <= G.half && Y < G.floor)) continue; G.dark[Y * G.w + X] = d > R - 1.3 ? K.ink : G.light[Y * G.w + X]; }
      if (!reduced.matches) for (let k = 0; k < 16; k++) { const a = Math.PI * (1 + hash(k, seed)), v = 18 + 34 * hash(k, seed + 1); crumbs.push({ x: px, y: py, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: .5 + .5 * hash(k, seed + 2), s: k % 3 ? 1 : 2, c: [K.rose, K.stone, K.clay, K.deep][k % 4] }); }
      const got = G.finds.find((f) => !f.got && px > f.x - 6 && px < f.x + f.w + 6 && py > f.y - 6 && py < f.y + f.h + 6); if (got) {
        got.got = 1; got.cells.forEach((at) => { G.dark[at] = G.light[at]; });
      }
      if (reduced.matches) again();
    }
    root.addEventListener('click', (e) => { if (e.target.closest('a,p,h3') || getSelection().toString()) return; const b = root.getBoundingClientRect(); dig(Math.round((e.clientX - b.left) / PX), Math.round((e.clientY - b.top) / PX)); });

    const redraw = () => { if (reduced.matches) again(); };
    rows.forEach((r, i) => { r.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') { hover = i; redraw(); } }); r.addEventListener('pointerleave', () => { hover = -1; redraw(); }); });
    root.addEventListener('pointermove', (e) => { if (e.pointerType !== 'mouse') return; lamp = [e.clientX - root.getBoundingClientRect().left, e.clientY]; redraw(); }); root.addEventListener('pointerleave', () => { lamp = null; redraw(); }); addEventListener('scroll', () => { redraw(); }, { passive: true });
document.fonts.load('40px "Geist Pixel"', 'Process Miner').catch(() => {}).then(() => { font = true; again(); }); document.fonts.ready.then(() => { if (G) G.stale = true; again(); }); let size = ''; new ResizeObserver(() => { const now = root.offsetWidth + 'x' + root.offsetHeight; if (G && size !== now) G.stale = true; size = now; }).observe(root);
  }

  addEventListener('DOMContentLoaded', () => {
    const root = document.getElementById('mine'), all = window.COMPANIES.filter((c) => c.id !== 'om2023').slice(0, 2); // two levels deep
    root.querySelector('.layers').innerHTML = all.map((c) => `<div class="layer" data-waits="${c.waits.map((w) => w[4]).join(',')}"><span class="seam"></span></div>`).join('');
    mine(root);
  });
})();

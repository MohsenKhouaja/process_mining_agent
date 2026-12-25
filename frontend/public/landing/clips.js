/* Little looping scenes for the labels in the story, 20 x 16 art pixels each. r(x, y, w, h, colour) paints a block; t is seconds. */
(() => {
  'use strict';
  const { K } = window.Miner, D = K.deep, R = K.rose, S = K['cloud-2'], L = K['cloud-4'], W = K.white, C = K.clay, C2 = K['clay-2'];
  const cyc = (t, s) => (t / s) % 1, up = (v, a, b) => Math.min(1, Math.max(0, (v - a) / (b - a))), I = Math.round;
  const box = (r, x, y, w, h) => { r(x, y, w, h, D); r(x + 1, y + 1, w - 2, h - 2, S); r(x + (w >> 1) - 1, y + 1, 2, h - 2, C2); };
  const sheet = (r, x, y, w, h) => { r(x, y, w, h, D); r(x + 1, y + 1, w - 2, h - 2, W); };
  const tick = (r, x, y, c, k = 1) => { [[0, 2], [1, 3], [2, 4], [3, 3], [4, 2], [5, 1], [6, 0]].forEach(([a, b], i) => { if (i < k * 7) r(x + a, y + b, 1, 2, c); }); };
  const cross = (r, x, y, c) => { for (let i = 0; i < 5; i++) { r(x + i, y + i, 1, 1, c); r(x + 4 - i, y + i, 1, 1, c); } };
  const door = (r, x, open) => { r(x, 1, 9, 15, D); r(x + 1, 2, 7, 13, open ? K.ink : R); if (open) r(x + 1, 2, 2, 13, R); else r(x + 6, 8, 1, 2, W); };
  window.CLIPS = {
    // a form fills in line by line, then gets sent
    'order placed'(r, t) { const p = cyc(t, 3.2), y = p > .85 ? -I(up(p, .85, 1) * 16) : 0; sheet(r, 4, y, 12, 16); r(6, 2 + y, 5, 2, D); [6, 9, 12].forEach((q, i) => { r(6, q + y, 1, 1, R); r(8, q + y, I(6 * up(p, .1 + i * .2, .28 + i * .2)), 1, R); }); if (p > .7) r(13, 11 + y, 2, 3, C); },
    // a rubber stamp comes down and leaves a tick
    'order confirmed'(r, t) { const p = cyc(t, 2.6), d = p < .3 ? up(p, .1, .3) : 1 - up(p, .42, .6), y = I(d * 6); sheet(r, 2, 8, 16, 8); r(4, 10, 4, 1, R); r(4, 12, 3, 1, R); if (p > .3) tick(r, 9, 9, D); r(9, y - 4, 4, 4, D); r(10, y, 2, 2, D); r(7, y + 2, 8, 2, C); },
    // boxes leave the shelf until there are none
    'out of stock'(r, t) { const p = cyc(t, 3.4); r(1, 0, 1, 16, D); r(18, 0, 1, 16, D); r(1, 7, 18, 1, D); r(1, 15, 18, 1, D); [[3, 2], [11, 2], [3, 10], [11, 10]].forEach(([x, y], i) => { const go = up(p, .1 + i * .14, .2 + i * .14); if (go < 1) box(r, x, y - I(go * 2), 6, 5); }); if (p > .68 && I(t * 5) % 2) { r(9, 2, 2, 7, C); r(9, 11, 2, 2, C); } },
    // something drops into a box, and the flaps close
    packed(r, t) { const p = cyc(t, 2.8), f = up(p, .1, .35), c = up(p, .45, .6); if (p < .42) r(8, I(-4 + f * 11), 4, 4, C); r(3, 7, 14, 9, D); r(4, 8, 12, 7, S); if (c < 1) { r(4, 7, 12, 1, K.ink); r(1, 6 - I(c * 2), 3, 1, D); r(16, 6 - I(c * 2), 3, 1, D); } else { r(3, 6, 14, 2, D); r(9, 6, 2, 10, C2); } if (p > .7) tick(r, 11, 1, D, up(p, .7, .82)); },
    // a van on the road
    sent(r, t) { const b = I(t * 8) % 2, y = 2 + b; r(1, y, 11, 9, D); r(2, y + 1, 9, 7, S); r(4, y + 3, 5, 3, C); r(12, y + 3, 6, 6, D); r(14, y + 4, 3, 2, W); r(3, 10, 4, 4, K.ink); r(4, 11, 2, 2, S); r(12, 10, 4, 4, K.ink); r(13, 11, 2, 2, S); for (let i = 0; i < 4; i++) { const x = 20 - I((t * 16 + i * 6) % 24); r(x, 15, 3, 1, R); } },
    // the parcel meets a closed door and comes back
    'delivery failed'(r, t) { const p = cyc(t, 2.6), go = p < .35 ? up(p, 0, .35) : 1 - up(p, .38, .8), hop = p > .38 && p < .8 ? Math.abs(Math.sin((p - .38) * 15)) * 3 : 0; door(r, 11, false); box(r, I(-4 + go * 8), 10 - I(hop), 6, 6); if (p > .36 && p < .9) cross(r, 12, 3, C); },
    // the door opens and the parcel goes in
    delivered(r, t) { const p = cyc(t, 3), open = p > .3 && p < .8, go = up(p, 0, .3) * 7 + up(p, .42, .6) * 6; door(r, 11, open); if (p < .62) box(r, I(-3 + go), 10, 6, 6); if (p > .62) tick(r, 1, 6, D, up(p, .62, .74)); },
    // a bell that will not stop
    'payment reminder'(r, t) { const p = cyc(t, 1.8), a = p < .6 ? Math.sin(p * 42) * 2 : 0, x = I(a); r(9, 0, 2, 2, D); [[7, 2, 6], [6, 4, 8], [5, 7, 10]].forEach(([q, y, w], i) => r(q + I(x * i / 2), y, w, i === 2 ? 5 : 3, C)); r(4 + x, 12, 12, 2, D); r(9 - x, 14, 2, 2, D); if (p < .6) { const k = I(p * 12) % 2; r(1 - k, 4, 1, 4, C2); r(18 + k, 4, 1, 4, C2); } },
    // coins stack up
    paid(r, t) { const p = cyc(t, 3); for (let i = 0; i < 4; i++) { const f = up(p, i * .17, i * .17 + .14), y = I(-4 + f * (16 - i * 3)); if (!f) continue; r(4, y, 12, 4, D); r(5, y + 1, 10, 2, i % 2 ? C2 : C); } if (p > .72) tick(r, 12, 0, D, up(p, .72, .84)); },
    // a contact card being typed
    CRM(r, t) { const p = cyc(t, 3); sheet(r, 1, 2, 18, 13); r(4, 5, 3, 3, D); r(3, 9, 5, 3, R); [5, 8, 11].forEach((y, i) => { const k = up(p, .1 + i * .2, .28 + i * .2); r(10, y, I(7 * k), 1, i ? R : D); if (k > 0 && k < 1) r(10 + I(7 * k), y - 1, 1, 3, C); }); },
    // a letter comes out, gets a tick, goes back
    'Email & approvals'(r, t) { const p = cyc(t, 3.2), y = I(6 * (up(p, .1, .3) - up(p, .75, .92))); r(1, 6, 18, 10, D); r(3, 7 - y, 14, 8, D); r(4, 8 - y, 12, 7, W); if (p > .35 && p < .9) tick(r, 7, 8 - y, C, up(p, .35, .5)); r(2, 10, 16, 5, S); for (let i = 0; i < 5; i++) { r(2 + i, 9 + i, 2, 1, D); r(16 - i, 9 + i, 2, 1, D); } r(6, 14, 8, 1, D); },
    // a forklift raises a box
    Warehouse(r, t) { const p = cyc(t, 3.4), y = I(7 * (up(p, .1, .4) - up(p, .6, .9))); r(9, 0, 1, 14, D); r(1, 8, 8, 5, C); r(2, 3, 6, 1, D); r(2, 3, 1, 5, D); r(7, 3, 1, 5, D); r(4, 5, 2, 3, R); r(1, 13, 3, 3, K.ink); r(6, 13, 3, 3, K.ink); r(10, 14 - y, 9, 1, D); box(r, 12, 8 - y, 7, 6); },
    // invoices leave the printer
    'ERP & billing'(r, t) { const p = cyc(t, 2.4), y = I(up(p, .1, .7) * 8), off = p > .8 ? I(up(p, .8, 1) * 14) : 0; if (y) { sheet(r, 5 + off, 7, 10, y + 1); if (y > 3) r(7 + off, 9, 5, 1, R); if (y > 5) r(7 + off, 11, 6, 1, R); if (y > 7) r(10 + off, 13, 3, 1, C); } r(5, 0, 10, 3, S); r(2, 2, 16, 6, D); r(3, 3, 14, 3, R); r(15, 4, 1, 1, I(t * 4) % 2 ? C : W); },
    // a gauge that settles on one number
    average(r, t) { const a = Math.PI * (1.36 + .12 * Math.sin(t * 2.2) * Math.sin(t * .7)); for (let i = 0; i <= 24; i++) { const b = Math.PI * (1 + i / 24); r(I(10 + Math.cos(b) * 8), I(12 + Math.sin(b) * 9), 2, 2, i > 17 ? C : i % 3 ? R : D); } for (let i = 0; i < 7; i++) r(I(10 + Math.cos(a) * i), I(12 + Math.sin(a) * i), 1, 1, K.ink); r(9, 11, 3, 3, D); },
    // days going by
    days(r, t) { const p = cyc(t, 1.1), f = up(p, .55, 1); sheet(r, 3, 2, 14, 14); r(3, 2, 14, 4, D); r(6, 0, 1, 3, R); r(13, 0, 1, 3, R); const n = I(t / 1.1 - .5) % 6; for (let i = 0; i < 6; i++) r(5 + (i % 3) * 4, 8 + (i > 2) * 4, 2, 2, i === n ? C : S); if (f > 0) { const h = I(9 * (1 - f)); r(4, 6, 12, h, L); r(4, 6 + h, 12, 1, R); } },
    // a lens along the line
    line(r, t) { const x = I(2 + 9 * (.5 + .5 * Math.sin(t * 1.4))); r(0, 9, 20, 1, D); [1, 6, 12, 18].forEach((q, i) => r(q, 8, 2, 3, i === 2 ? C : D)); r(x, 4, 6, 1, D); r(x, 13, 6, 1, D); r(x - 1, 5, 1, 8, D); r(x + 6, 5, 1, 8, D); r(x + 6, 13, 2, 2, D); },
  };
  window.CLIPS.reminder = window.CLIPS['payment reminder'];

  /* <canvas data-clip="name"> plays one on its own, only while it can be seen */
  addEventListener('DOMContentLoaded', () => {
    const still = matchMedia('(prefers-reduced-motion: reduce)'), on = new Set(); let going = false;
    const draw = (c, t) => { const g = c.getContext('2d'); g.clearRect(0, 0, 20, 16); window.CLIPS[c.dataset.clip]((x, y, w, h, k) => { g.fillStyle = `rgb(${k & 255},${(k >> 8) & 255},${(k >> 16) & 255})`; g.fillRect(x, y, w, h); }, t); };
    const loop = () => { going = on.size > 0 && !still.matches; if (!going) return; const shown = [...on].filter((c) => !c.checkVisibility || c.checkVisibility({ visibilityProperty: true })); if (shown.length) requestAnimationFrame((ms) => shown.forEach((c) => draw(c, ms / 1000 + +c.dataset.seed))); setTimeout(loop, shown.length ? 50 : 200); }; // the cards wait, hidden, for their chapter
    const io = new IntersectionObserver((l) => { l.forEach((e) => (e.isIntersecting ? on.add(e.target) : on.delete(e.target))); if (!going) loop(); });
    document.querySelectorAll('canvas[data-clip]').forEach((c, i) => { c.width = 20; c.height = 16; c.dataset.seed = i * 1.37; draw(c, 1.7 + i * .3); io.observe(c); });
  });
})();

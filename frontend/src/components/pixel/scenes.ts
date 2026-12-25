/**
 * One scene per company: its trade under the landing page's sky. What moves along the front is the company's own work,
 * and it bunches up where it waits: clay means "stuck here", as everywhere else in the app.
 */
import { PX, Surface, TAU, clamp, dither, hash, pack, stage, tone } from "./draw";

const C = {
  W: pack("#ffffff"), // white
  L: pack("#f8fafb"), // light
  l: pack("#eaf0f4"),
  P: pack("#d5e0e8"),
  S: pack("#bfced9"), // stone
  s: pack("#a9bccb"),
  R: pack("#8ba0b0"), // rose
  M: pack("#647d90"), // mid slate
  D: pack("#3b5263"), // deep
  C: pack("#c98d68"), // clay
  c: pack("#e2b090"),
  w: pack("#f1d3be"), // warm light
  k: pack("#f8ece3"),
} as const;
type Ink = keyof typeof C;
const SKY = ["#f7f9fb", "#e2eaf0", "#f3e6dc"].map(pack);

type Env = { t: number; w: number; h: number; ground: number; tall: number; seed: number };
type Scene = { sun: number; front: number; draw: (s: Surface, e: Env) => void };

/** Little pictures as text, one character per pixel; `.` is clear. `late` recolours the dark parts clay. */
function sprite(s: Surface, x: number, y: number, rows: readonly string[], late = false) {
  x = Math.round(x);
  y = Math.round(y);
  rows.forEach((row, j) => {
    for (let i = 0; i < row.length; i++) {
      const ch = row[i]!;
      if (ch === ".") continue;
      s.set(x + i, y + j, C[late && ch === "D" ? "C" : late && ch === "R" ? "c" : (ch as Ink)]);
    }
  });
}
function line(s: Surface, x0: number, y0: number, x1: number, y1: number, c: number, thick = 1) {
  const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
  for (let i = 0; i <= n; i++) s.rect(Math.round(x0 + ((x1 - x0) * i) / n), Math.round(y0 + ((y1 - y0) * i) / n), thick, thick, c);
}
function ring(s: Surface, cx: number, cy: number, r: number, thick: number, c: number) {
  for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
    const d = Math.hypot(i, j);
    if (d <= r + 0.3 && d > r - thick + 0.3) s.set(Math.round(cx) + i, Math.round(cy) + j, c);
  }
}
/** A flat face lit from the left, dithered. */
function face(s: Surface, x: number, y: number, w: number, h: number, ramp: number[], from = 1, to = 0) {
  x = Math.round(x);
  y = Math.round(y);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) s.set(x + i, y + j, tone(ramp, from + ((to - from) * i) / w, x + i, y + j));
}

/** Things travelling left to right, closer together where they wait. */
function trail({ t, w, seed }: Env, size: number, draw: (x: number, k: number, late: boolean) => void, squeeze = 0.62, speed = 4) {
  const n = Math.max(3, Math.floor((w * 1.2 * (1 - squeeze)) / (size + 1)));
  const phase = (seed * 0.13 + 0.12) % 1;
  for (let k = 0; k < n; k++) {
    const v = (k / n + (t * speed) / (w * 1.2)) % 1;
    const z = TAU * (v + phase);
    draw(Math.round((v + (squeeze * Math.sin(z)) / TAU) * 1.2 * w - 0.1 * w - size / 2), k, -Math.cos(z) > 0.7);
  }
}
function belt(s: Surface, { t, w, h }: Env) {
  s.rect(0, h - 5, w, 2, C.M);
  s.rect(0, h - 3, w, 3, C.S);
  for (let x = Math.round((t * 4) % 8) - 8; x < w; x += 8) s.rect(x, h - 3, 3, 2, C.R);
}
const floor = (s: Surface, { w, h, ground }: Env, ramp: number[]) => {
  for (let y = ground; y < h; y++) for (let x = 0; x < w; x++) s.set(x, y, tone(ramp, 1 - (y - ground) / (h - ground), x, y));
};

/* ── What the companies handle ── */
const SPEAKER = [".RRRRR.", "RWWWWWR", "DDDDDDD", "DRDRDRD", "DDRDRDD", "DRDRDRD", "DDRDRDD", "DRDRDRD", "DDDDDDD", ".DDDDD."];
const SCREEN = ["DDDDDDDDDDD", "DLLLLLLLLLD", "DLRRLLLPPLD", "DLRRLLLPPLD", "DLLLLLLLLLD", "DLSSSSSLLLD", "DLLLLLLLLLD", "DDDDDDDDDDD", "..DDDDDDD.."];
const PARCEL = ["DDDDDDDDDD", "DRRRLLRRRD", "DRRRLLRRRD", "DRRRRRRRRD", "DRRRRRRRRD", "DRRRRRLLRD", "DRRRRRRRRD", "DDDDDDDDDD"];
const VAN = ["DDDDDDDDDDDDD.......", "DRRRRRRRRRRRDDDDD...", "DRRRRRRRRRRRDLLLDD..", "DRRLLLLRRRRRDLLLLD..", "DRRLLLLRRRRRDLLLLDD.", "DRRRRRRRRRRRDDDDDDDD", "DRRRRRRRRRRRDRRRRRRD", "DDDDDDDDDDDDDDDDDDDD", "..MMMM......MMMM....", "..MLLM......MLLM....", "...MM........MM....."];
const CAN = ["...DDDDD...", "..D.....D..", ".D.......D.", "DDDDDDDDDDD", "DLLLLLLLLLD", "DRRRRRRRRRD", "DRLLLLLLLRD", "DRLDDDDDLRD", "DRLDDDDDLRD", "DRLLLLLLLRD", "DRRRRRRRRRD", "DDDDDDDDDDD"];
const PAPERBOAT = ["....DDDDDDD....", "....DWWWWWD....", "....DWDDDWD....", "....DWWWWWD....", "....DWDDDWD....", "....DWWWWWD....", "....DWDDWWD....", "....DWWWWWD....", "DDDDDDDDDDDDDDD", ".DRRRRRRRRRRRD.", "..DDDDDDDDDDD.."];
const COG = ["...DD...", ".DDDDDD.", ".DRRRRD.", "DDRLLRDD", "DDRLLRDD", ".DRRRRD.", ".DDDDDD.", "...DD..."];

/* ── The scenes ── */

/** A warehouse on one side, connected homes on the other, speakers and screens on the belt between them. */
const wholesaler: Scene = {
  sun: 0.56,
  front: 17,
  draw(s, e) {
    const { w, ground: g, tall, t } = e;
    floor(s, e, [C.S, C.P, C.l]);
    const W = Math.round(clamp(w * 0.44, 56, 124));
    const H = Math.min(30, Math.round(tall * 0.72));
    const x = Math.round(w * 0.04);
    face(s, x, g - H, W, H, [C.S, C.P, C.l], 0.9);
    for (let i = 5; i < W; i += 5) s.rect(x + i, g - H, 1, H, C.P);
    s.rect(x - 2, g - H - 3, W + 4, 4, C.D);
    s.rect(x - 2, g - H + 1, W + 4, 1, C.R);
    const doors = Math.max(2, Math.floor((W - 8) / 24));
    const gap = W / doors;
    for (let i = 0; i < doors; i++) {
      const dx = Math.round(x + gap * (i + 0.5) - 8);
      s.rect(dx, g - 16, 16, 16, C.D);
      const up = i === 1 ? 6 : 14; // one door stands open, with parcels inside
      for (let j = 0; j < up; j++) s.rect(dx + 2, g - 14 + j, 12, 1, j % 3 === 2 ? C.R : C.S);
      if (i === 1) {
        s.rect(dx + 3, g - 6, 6, 6, C.R);
        s.rect(dx + 5, g - 6, 2, 2, C.L);
        s.rect(dx + 9, g - 4, 4, 4, C.s);
      }
    }
    let k = 0;
    for (let hx = x + W + 13; hx + 22 < w - 1; hx += 32, k++) {
      const wall = 13 + (k % 2) * 3;
      face(s, hx, g - wall, 22, wall, [C.P, C.L, C.W]);
      for (let j = 0; j < 11; j++) s.rect(hx + 10 - j - 1, g - wall - 11 + j, 4 + j * 2, 1, j > 8 ? C.M : C.D);
      s.rect(hx + 4, g - wall + 3, 6, 6, C.D);
      s.rect(hx + 5, g - wall + 4, 4, 4, Math.sin(t * 0.9 + k * 2) > -0.4 ? C.w : C.S);
      s.rect(hx + 14, g - 9, 5, 9, C.M);
      // the home answers: waves rising from the roof
      const wave = Math.floor((t * 1.6 + k * 1.3) % 4);
      for (let a = 0; a < wave; a++) {
        const r = 3 + a * 3;
        for (let q = -r; q <= r; q++) {
          const y = Math.round(Math.sqrt(Math.max(0, r * r * 1.3 - q * q)));
          if (Math.abs(q) <= r * 0.75) s.set(hx + 11 + q, g - wall - 12 - y + 1, C.M);
        }
      }
    }
    belt(s, e);
    const kinds = [SPEAKER, PARCEL, SCREEN];
    trail(e, 11, (px, i, late) => {
      const art = kinds[i % 3]!;
      sprite(s, px, e.h - 5 - art.length, art, late);
    });
  },
};

/** Office towers with lit rooms and a screen on the wall; courier vans queue on the road. */
const reseller: Scene = {
  sun: 0.3,
  front: 17,
  draw(s, e) {
    const { w, h, ground: g, tall, t } = e;
    const mid = Math.round(w * 0.5);
    let x = mid - 21;
    const towers: { x: number; w: number; h: number; k: number }[] = [{ x, w: 42, h: Math.round(tall * 0.82), k: 0 }];
    for (let k = 1; x > -10; k++) {
      const W = 15 + Math.floor(hash(k, 4) * 5) * 3;
      x -= W + 2;
      towers.push({ x, w: W, h: Math.round(tall * (0.34 + 0.5 * hash(k, 9))), k });
    }
    x = mid + 23;
    for (let k = 30; x < w; k++) {
      const W = 15 + Math.floor(hash(k, 4) * 5) * 3;
      towers.push({ x, w: W, h: Math.round(tall * (0.34 + 0.5 * hash(k, 9))), k });
      x += W + 2;
    }
    for (const b of towers) {
      const dark = b.k === 0 || hash(b.k, 2) > 0.55;
      face(s, b.x, g - b.h, b.w, b.h, dark ? [C.D, C.M] : [C.s, C.S, C.P]);
      s.rect(b.x, g - b.h - 1, b.w, 2, dark ? C.D : C.R);
      if (hash(b.k, 7) > 0.6) s.rect(b.x + (b.w >> 1), g - b.h - 6, 1, 5, C.R);
      for (let y = g - b.h + 4, r = 0; y < g - 4; y += 5, r++)
        for (let c = 3, i = 0; c < b.w - 3; c += 4, i++) {
          const lit = hash(b.k * 31 + i, r * 17 + Math.floor(t / 5 + hash(i, r) * 5)) > 0.62;
          s.rect(b.x + c, y, 2, 3, lit ? C.w : dark ? C.R : C.L);
        }
    }
    // the meeting-room screen
    const sy = g - towers[0]!.h + 5;
    s.rect(mid - 15, sy, 30, 18, C.D);
    s.rect(mid - 14, sy + 1, 28, 16, C.L);
    for (let i = 0; i < 6; i++) {
      const v = 3 + Math.round(4 + 4 * Math.sin(t * 0.5 + i * 1.1));
      s.rect(mid - 11 + i * 4, sy + 15 - v, 3, v, i === 4 ? C.C : C.R);
    }
    for (let y = g; y < h; y++) for (let i = 0; i < w; i++) s.set(i, y, y < g + 2 ? C.L : tone([C.s, C.S], (y - g) / 16, i, y));
    for (let i = 2; i < w; i += 14) s.rect(i, h - 3, 7, 1, C.L);
    trail(e, 21, (px, _, late) => sprite(s, px, h - 16, VAN, late), 0.5, 7);
  },
};

/** A bicycle in front of the sun; its parts roll in along the belt. */
const bikes: Scene = {
  sun: 0.5,
  front: 16,
  draw(s, e) {
    const { w, ground: g, tall, t } = e;
    for (let x = 0; x < w; x++) {
      const a = Math.round(g - 9 - 6 * Math.sin(x / 31 + 1) - 3 * Math.sin(x / 13));
      const b = Math.round(g - 3 - 3 * Math.sin(x / 23 + 4));
      for (let y = a; y < g; y++) s.set(x, y, tone([C.S, C.P, C.l], 1 - (y - a) / 18, x, y));
      for (let y = b; y < g; y++) s.set(x, y, tone([C.s, C.S], 1 - (y - b) / 8, x, y));
    }
    floor(s, e, [C.S, C.P, C.l]);
    s.rect(0, g, w, 1, C.R);
    const r = Math.round(clamp(tall / 2.75, 9, 17));
    const cx = Math.round(w / 2);
    const hub = g - r - 1;
    const back = cx - Math.round(r * 1.3);
    const front = cx + Math.round(r * 1.35);
    const turn = t * 1.1;
    for (const x of [back, front]) {
      for (let i = 0; i < 5; i++) {
        const a = turn + (i * TAU) / 5;
        line(s, x, hub, x + Math.cos(a) * (r - 2), hub + Math.sin(a) * (r - 2), C.R);
      }
      ring(s, x, hub, r, 2, C.D);
      s.rect(x - 1, hub - 1, 3, 3, C.D);
    }
    const crank = [cx - Math.round(r * 0.1), hub + 1] as const;
    const seat = [cx - Math.round(r * 0.48), g - Math.round(r * 2.25)] as const;
    const head = [cx + Math.round(r * 0.92), g - Math.round(r * 2.2)] as const;
    const pipes: [readonly [number, number], readonly [number, number]][] = [
      [seat, crank],
      [[seat[0] + 1, seat[1] + 4], [head[0], head[1] + 3]],
      [crank, [head[0], head[1] + 5]],
      [[back, hub], crank],
      [[back, hub], [seat[0] + 1, seat[1] + 5]],
      [[head[0] - 1, head[1] - 3], [front, hub]],
    ];
    for (const [a, b] of pipes) line(s, a[0], a[1], b[0], b[1], C.M, 2);
    s.rect(seat[0] - 4, seat[1] - 2, 9, 2, C.D);
    s.rect(seat[0] - 5, seat[1] - 3, 5, 2, C.D);
    s.rect(head[0] - 2, head[1] - 5, 7, 2, C.D);
    s.rect(head[0] + 4, head[1] - 4, 2, 4, C.D);
    ring(s, crank[0] + 1, crank[1], 3, 2, C.D);
    const p = [Math.cos(turn * 1.3) * 5, Math.sin(turn * 1.3) * 5] as const;
    line(s, crank[0] + 1 - p[0], crank[1] - p[1], crank[0] + 1 + p[0], crank[1] + p[1], C.D);
    belt(s, e);
    trail(e, 10, (px, i, late) => {
      if (i % 3 === 1) return sprite(s, px, e.h - 13, PARCEL, late);
      if (i % 3 === 2) return sprite(s, px + 1, e.h - 13, COG, late);
      const y = e.h - 10;
      for (let q = 0; q < 2; q++) {
        const a = t * 0.9 + i + (q * TAU) / 4;
        line(s, px + 4 - Math.cos(a) * 3, y - Math.sin(a) * 3, px + 4 + Math.cos(a) * 3, y + Math.sin(a) * 3, late ? C.c : C.R);
      }
      ring(s, px + 4, y, 4, 1, late ? C.C : C.D);
    });
  },
};

const BOX_INKS = [C.R, C.M, C.S, C.D, C.s] as const;
function box(s: Surface, x: number, y: number, c: number) {
  s.rect(x, y, 11, 6, c);
  for (let i = 2; i < 10; i += 2) s.rect(x + i, y + 1, 1, 4, c === C.D ? C.M : c === C.C ? C.c : c === C.S || c === C.s ? C.l : C.S);
}

/** A crane loads a ship; the containers that missed it stay on the quay. */
const harbour: Scene = {
  sun: 0.24,
  front: 13,
  draw(s, e) {
    const { w, h, ground: g, tall, t } = e;
    const sea = g - 5;
    for (let y = sea; y < h; y++) for (let x = 0; x < w; x++) s.set(x, y, tone([C.s, C.S, C.P], 1 - (y - sea) / (h - sea), x, y));
    // the ship, stern to the right
    const bob = Math.round(Math.sin(t * 0.8) * 0.8);
    const quay = Math.round(clamp(w * 0.33, 44, 96));
    const from = quay + 7;
    const len = Math.round(clamp(w - from - 12, 78, 176));
    const deck = g - 9 + bob;
    for (let j = 0; j < 13; j++) {
      const cut = Math.round(j * 0.8);
      s.rect(from + cut, deck + j, len - cut - (j >> 1), 1, j > 9 ? C.R : j === 0 ? C.M : C.D);
    }
    const bridge = from + len - 20;
    const bh = Math.min(26, Math.round(tall * 0.58));
    face(s, bridge, deck - bh, 14, bh, [C.P, C.L, C.W]);
    for (let y = deck - bh + 6; y < deck - 2; y += 5) for (let i = 2; i < 12; i += 4) s.rect(bridge + i, y, 2, 2, C.M);
    s.rect(bridge - 3, deck - bh, 20, 4, C.L);
    s.rect(bridge - 2, deck - bh + 1, 18, 2, C.D);
    s.rect(bridge + 9, deck - bh - 5, 4, 5, C.M);
    for (let i = 0; i < 4; i++) {
      const a = (t * 0.35 + i / 4) % 1;
      const r = 1 + Math.round(a * 3);
      for (let q = -r; q <= r; q++) for (let p = -r; p <= r; p++) if (q * q + p * p <= r * r && dither(bridge + p, q + 40) < 1 - a) s.set(bridge + 12 + p + Math.round(a * 14), deck - bh - 8 - Math.round(a * 9) + q, C.S);
    }
    const bays = Math.floor((bridge - from - 14) / 12);
    const rows = Math.max(2, Math.min(4, Math.floor((tall * 0.62) / 7)));
    for (let b = 0; b < bays; b++) {
      const high = Math.max(1, rows - (b === 0 ? 2 : hash(b, 5) > 0.6 ? 1 : 0));
      for (let j = 0; j < high; j++) box(s, from + 11 + b * 12, deck - 7 * (j + 1) + 1, BOX_INKS[Math.floor(hash(b, j + 11) * 5)]!);
    }
    // waves
    for (let k = 0; k < w / 5; k++) {
      const y = g - 1 + Math.floor(hash(k, 3) * (h - g + 1));
      const x = Math.round((hash(k, 8) * (w + 20) + t * (1 + hash(k, 1) * 2)) % (w + 20)) - 10;
      if (y > deck + 12 || x < from || x > from + len) s.rect(x, y, 4 + Math.floor(hash(k, 6) * 5), 1, C.L);
    }
    // the quay, with what missed the boat
    face(s, 0, g - 3, quay, h - g + 3, [C.R, C.s, C.S], 0.2, 1);
    s.rect(0, g - 4, quay, 2, C.L);
    for (let i = 5; i < quay - 3; i += 13) s.rect(i, g + 2, 4, h - g, C.M);
    const stack = Math.max(1, Math.floor((quay - 34) / 12));
    for (let b = 0; b < stack; b++) for (let j = 0; j < (b === stack - 1 && stack > 1 ? 1 : 2); j++) box(s, 3 + b * 12, g - 10 - j * 7, C.C);
    // the crane
    const top = g - Math.round(tall * 0.92);
    const leg = quay - 24;
    for (const x of [leg, leg + 17]) s.rect(x, top + 8, 3, g - 4 - top - 8, C.D);
    s.rect(leg, top + 24, 20, 2, C.D);
    line(s, leg + 2, g - 8, leg + 17, top + 25, C.M);
    const boom = Math.min(leg + 74, w - 26);
    s.rect(leg - 10, top + 7, boom - leg + 10, 3, C.D);
    for (let i = leg - 8; i < boom - 2; i += 4) s.rect(i, top + 8, 2, 1, C.R);
    line(s, leg + 9, top, leg - 9, top + 7, C.M);
    line(s, leg + 9, top, boom - 4, top + 7, C.M);
    s.rect(leg + 8, top, 3, 8, C.D);
    const trip = (1 - Math.cos(t * 0.45)) / 2;
    const cab = Math.round(leg + 24 + (boom - leg - 34) * trip);
    const drop = Math.round(top + 13 + (1 - Math.sin(Math.PI * trip)) * 3);
    s.rect(cab - 3, top + 10, 7, 2, C.M);
    s.rect(cab - 3, top + 12, 1, drop - top - 11, C.R);
    s.rect(cab + 3, top + 12, 1, drop - top - 11, C.R);
    box(s, cab - 5, drop, C.R);
  },
};

/** Tins of paint, still dripping, and small ones leaving on the belt. */
const paints: Scene = {
  sun: 0.5,
  front: 18,
  draw(s, e) {
    const { w, ground: g, tall, t } = e;
    floor(s, e, [C.S, C.P, C.l]);
    const inks = [C.M, C.c, C.D, C.R, C.w, C.s] as const;
    const step = 47;
    const n = Math.ceil(w / step) + 1;
    const x0 = Math.round(w / 2 - (n * step) / 2 + 5);
    for (let k = 0; k < n; k++) {
      const big = 0.52 + 0.3 * hash(k + (n & 1), 21);
      const H = Math.round(tall * big);
      const W = 36;
      const x = x0 + k * step + Math.round((hash(k, 3) - 0.5) * 5);
      const y = g - H;
      const paint = inks[(k * 5 + 2) % 6]!;
      // wire handle, up behind the tin
      for (let q = -15; q <= 15; q++) {
        const up = Math.round(Math.sqrt(Math.max(0, 1 - (q / 15.5) ** 2)) * Math.min(10, tall * 0.18));
        s.set(x + 18 + q, y - 1 - up, C.R);
        s.set(x + 18 + q, y - up, C.R);
      }
      face(s, x, y, W, H, [C.R, C.S, C.L, C.W], 0.75, 0.05);
      s.rect(x + 3, y + 5, 3, H - 8, C.W); // shine
      s.rect(x - 1, y - 1, W + 2, 4, C.D);
      s.rect(x, y, W, 2, paint);
      s.rect(x - 1, g - 2, W + 2, 2, C.M);
      // label
      const ly = y + Math.round(H * 0.52);
      s.rect(x, ly, W, Math.max(5, Math.round(H * 0.26)), paint);
      s.rect(x + 11, ly + 2, 14, 1, C.L);
      if (H > 22) s.rect(x + 14, ly + 4, 8, 1, C.L);
      // drips, each creeping down and starting again
      for (let i = 0; i < 6; i++) {
        const reach = 3 + hash(k * 9 + i, 5) * H * 0.4;
        const a = Math.min(1, ((t * 0.09 + hash(k, i + 40)) % 1) * 1.6);
        const long = Math.round(reach * (i % 2 ? 1 : 0.35 + 0.65 * a));
        const dx = x + 1 + i * 6;
        s.rect(dx, y + 2, 4, Math.max(2, long - 1), paint);
        s.rect(dx + 1, y + 1 + long, 2, 2, paint);
      }
    }
    belt(s, e);
    trail(e, 11, (px, _, late) => sprite(s, px, e.h - 17, CAN, late));
  },
};

/** A Dutch canal street: gabled houses, the bank, a windmill. Loan applications go by on boats. */
const bank: Scene = {
  sun: 0.7,
  front: 15,
  draw(s, e) {
    const { w, h, ground: g, tall, t } = e;
    const cx = Math.round(w * (w < 170 ? 0.5 : 0.42));
    const house = (x: number, k: number) => {
      const W = 17;
      const H = Math.round(tall * (0.42 + 0.2 * hash(k, 2)));
      const inks = [
        [C.D, C.M],
        [C.M, C.R],
        [C.s, C.S],
        [C.S, C.P],
      ][Math.floor(hash(k, 6) * 4)]!;
      const dark = inks[0] === C.D || inks[0] === C.M;
      face(s, x, g - H, W, H, inks);
      for (let j = 0; j < 4; j++) s.rect(x + 2 * j, g - H - 3 * j, W - 4 * j, 3, j % 2 ? inks[0]! : inks[1]!); // stepped gable
      for (let j = 0; j < 4; j++) s.rect(x + 2 * j, g - H - 3 * j, W - 4 * j, 1, C.L);
      s.rect(x + 7, g - H - 5, 3, 3, dark ? C.w : C.M);
      for (let y = g - H + 4; y < g - 10; y += 7) for (const i of [3, 10]) {
        s.rect(x + i, y, 4, 5, C.L);
        s.rect(x + i + 1, y + 1, 2, 3, hash(k * 7 + i, y + Math.floor(t / 6)) > 0.5 ? C.w : C.R);
      }
      s.rect(x + 6, g - 7, 5, 7, dark ? C.L : C.D);
    };
    for (let x = cx - 33 - 18, k = 1; x > -18; x -= 18, k++) house(x, k);
    const mill = w >= 170 ? Math.round(w * 0.86) : 0;
    for (let x = cx + 34, k = 20; x < (mill ? mill - 24 : w); x += 18, k++) house(x, k);
    if (mill) {
      const H = Math.round(tall * 0.62);
      for (let j = 0; j < H; j++) {
        const half = Math.round(4 + (j / H) * 6);
        face(s, mill - half, g - H + j, half * 2, 1, [C.M, C.S, C.L]);
      }
      s.rect(mill - 10, g - 9, 20, 2, C.D);
      for (let j = 0; j < 5; j++) s.rect(mill - 2 - j, g - H - 5 + j, 4 + 2 * j, 1, C.D);
      s.rect(mill - 2, g - 7, 4, 7, C.D);
      const R = Math.min(22, H - 3);
      const oy = g - H - 1;
      for (let q = 0; q < 4; q++) {
        const a = t * 0.45 + (q * TAU) / 4 + 0.35;
        const [ux, uy] = [Math.cos(a), Math.sin(a)];
        for (let d = 5; d < R; d++) for (let o = 1; o < 5; o++) if ((d + o) % 3) s.set(Math.round(mill + ux * d - uy * o), Math.round(oy + uy * d + ux * o), C.L);
        line(s, mill, oy, mill + ux * R, oy + uy * R, C.D);
      }
      s.rect(mill - 1, oy - 1, 3, 3, C.D);
    }
    // the bank
    const H = Math.min(25, Math.round(tall * 0.56));
    face(s, cx - 30, g - H, 60, H, [C.S, C.P, C.l]);
    s.rect(cx - 32, g - H - 3, 64, 4, C.L);
    s.rect(cx - 32, g - H + 1, 64, 1, C.R);
    for (let j = 0; j < 11; j++) {
      const half = 3 + j * 3;
      s.rect(cx - half, g - H - 14 + j, half * 2, 1, C.D);
      if (j > 2) s.rect(cx - half + 6, g - H - 14 + j, Math.max(0, half * 2 - 12), 1, C.P);
    }
    ring(s, cx, g - H - 7, 2, 3, C.c);
    for (let i = 0; i < 6; i++) {
      const x = cx - 27 + i * 10;
      s.rect(x, g - H + 3, 5, H - 6, C.W);
      s.rect(x + 3, g - H + 3, 2, H - 6, C.S);
      s.rect(x - 1, g - H + 2, 7, 2, C.L);
      if (i < 5) s.rect(x + 6, g - H + 5, 3, H - 8, C.M);
    }
    s.rect(cx - 32, g - 4, 64, 2, C.L);
    s.rect(cx - 35, g - 2, 70, 2, C.P);
    // the canal, with the street mirrored in it
    s.rect(0, g, w, 2, C.L);
    for (let y = g + 2; y < h; y++)
      for (let x = 0; x < w; x++) {
        const from = 2 * g + 2 - y - (y - g) * 2;
        const wob = Math.round(Math.sin(y * 1.3 + t * 1.4));
        const seen = s.buf[clamp(from, 0, h - 1) * w + clamp(x + wob, 0, w - 1)]!;
        s.set(x, y, dither(x, y) < 0.16 ? seen : tone([C.s, C.S, C.P], 1 - (y - g) / (h - g), x, y));
      }
    trail(e, 15, (px, i, late) => sprite(s, px, h - 14 + Math.round(Math.sin(t * 1.3 + i) * 0.6), PAPERBOAT, late), 0.5);
  },
};

/** Clouds only, for a company this file does not know yet. */
const plain: Scene = {
  sun: 0.5,
  front: 14,
  draw(s, e) {
    floor(s, e, [C.L, C.W]);
    trail(e, 5, (x, _, late) => sprite(s, x, e.h - 8, [".DDD.", "DDDDD", "DDDDD", "DDDDD", ".DDD."], late), 0.66, 3);
  },
};

const SCENES: Record<string, Scene> = { om: wholesaler, om2023: reseller, p2p: bikes, container: harbour, bpic19: paints, bpic17: bank };
const SEED: Record<string, number> = { om: 19, om2023: 27, p2p: 33, container: 41, bpic19: 12, bpic17: 58 };

/** Draws the company's scene under its title, which always stays clear. Returns the cleanup. */
export function drawCompany(canvas: HTMLCanvasElement, id: string): () => void {
  const scene = SCENES[id] ?? plain;
  const seed = SEED[id] ?? 7;
  const banks = [26, 19].map((n, i) => Array.from({ length: n }, (_, k) => ({ u: (k + 0.6 * hash(k, seed + i * 7)) / n, r: 0.55 + 0.75 * hash(k, seed + i * 7 + 1), y: hash(k, seed + i * 7 + 2) })).sort((a, b) => b.r - a.r));
  const ramps = [
    [C.S, C.P, C.k],
    [C.P, C.l, C.L],
  ];
  const title = canvas.parentElement?.querySelector("h1") ?? null;
  let sky: Uint32Array | null = null; // the sky never moves: drawn once per size
  let skyW = 0;
  return stage(canvas, (s, t) => {
    const { w, h } = s;
    const free = title ? (title.offsetTop + title.offsetHeight + 9) / PX : h * 0.4;
    const ground = h - scene.front;
    const tall = Math.max(20, ground - free);
    if (!sky || sky.length !== w * h || skyW !== w) {
      sky = new Uint32Array(w * h);
      skyW = w;
      for (let y = 0; y < h; y++) {
        const k = clamp((y / h - 0.12) / 0.7);
        for (let x = 0; x < w; x++) sky[y * w + x] = tone(SKY, k * k * (3 - 2 * k), x, y);
      }
    }
    s.buf.set(sky);

    const cx = Math.round(w * scene.sun);
    const r = Math.round(clamp(tall * 0.5, 13, 26));
    const cy = Math.round(ground - tall * 0.5);
    const R = Math.round(r * 1.9);
    for (let j = -R; j <= R; j++)
      for (let i = -R; i <= R; i++) {
        const d = Math.hypot(i, j);
        if (d <= r) s.set(cx + i, cy + j, tone([C.c, C.w], 0.45 - (j / r) * 0.55, cx + i, cy + j));
        else if (d < R && dither(cx + i, cy + j) < (1 - d / R) * 0.62) s.set(cx + i, cy + j, C.w);
      }

    banks.forEach((bank, i) => {
      const base = Math.round(ground - tall * (i ? 0.16 : 0.36));
      const ramp = ramps[i]!;
      const size = tall * (i ? 0.34 : 0.27);
      for (let y = base; y < ground; y++) for (let x = 0; x < w; x++) s.set(x, y, tone(ramp, 0.6 - (0.5 * (y - base)) / tall, x, y));
      for (const p of bank) {
        const u = (p.u + t * (0.0006 + 0.0008 * i) + i * 0.13) % 1;
        const X = Math.round(w / 2 + (u - 0.5) * w * 1.4);
        const q = Math.max(3, Math.round(size * p.r));
        const Y = Math.round(base - q * (0.1 + 0.35 * p.y));
        for (let j = -q; j <= base - Y; j++) {
          const half = Math.floor(Math.sqrt(Math.max(0, q * q - Math.min(j, 0) ** 2)));
          for (let n = -half; n <= half; n++) s.set(X + n, Y + j, tone(ramp, 1.02 - 0.42 * (j / q + 1) - (0.1 * n) / q, X + n, Y + j));
        }
      }
    });
    scene.draw(s, { t, w, h, ground, tall, seed });
  });
}

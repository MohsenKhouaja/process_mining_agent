/**
 * The landing page's pinned scroll story (ported from docs/design/scroll.html).
 * Scroll progress p in [0, 1] drives one canvas and a few DOM beats: raw events → scattered across systems →
 * stitched into cases → one crowd of journeys → sorted smooth vs stuck → priced → "now just ask".
 * The data is illustrative and seeded, so every visitor sees the same picture.
 */

type Ev = { a: string; lane: number; t: number; warn?: boolean; rx: number; ry: number; ap: number };
type Case = { s: number; ev: Ev[]; dur: number; stuck: boolean };
type Row = { dur: number; stuck: boolean; fg: number; nat: number; sorted: number };

const LANES = ["CRM", "Email & approvals", "Warehouse", "ERP & billing"];
const FG = 6; // cases we follow by eye
const SCATTER_LABELS = [
  ["invoice sent", "Tue 09:14"],
  ["order received", "Mon 16:02"],
  ["approved", "Wed 11:40"],
  ["shipped", "Thu 07:55"],
  ["payment", "Fri 13:21"],
  ["reminder", "Mon 08:00"],
];
/** When each caption is on screen, as [from, to] progress. */
export const CAPS: [number, number][] = [
  [0, 0.12],
  [0.12, 0.27],
  [0.27, 0.44],
  [0.44, 0.58],
  [0.58, 0.72],
  [0.72, 0.86],
  [0.86, 1.5],
];
const QUESTION = "What should we automate first?";

export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const ss = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const lin = (a: number, b: number, x: number) => clamp((x - a) / (b - a));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function buildData() {
  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const makeCase = (c: number): Case => {
    const ev: Omit<Ev, "rx" | "ry" | "ap">[] = [];
    let t = c * 3.2 + rnd() * 2;
    const s = t;
    const add = (a: string, lane: number, dt: number, warn?: boolean) => {
      t += dt;
      ev.push({ a, lane, t, warn });
    };
    add("order received", 0, 0);
    add("approved", 1, 1.2 + rnd() * 1.8);
    if (c % 4 === 1) {
      ev[ev.length - 1].a = "sent back";
      ev[ev.length - 1].warn = true;
      add("approved", 1, 5 + rnd() * 3);
    }
    add("shipped", 2, 2 + rnd() * 2);
    add("delivered", 2, 1.8 + rnd() * 1.5);
    add("invoiced", 3, 1.2 + rnd());
    if (c % 3 === 0) {
      add("reminder", 1, 12 + rnd() * 3, true);
      if (c === 0) add("reminder", 1, 12 + rnd() * 3, true);
      add("paid", 3, 3 + rnd() * 4);
    } else add("paid", 3, 4 + rnd() * 4);
    return { s, ev: ev as Ev[], dur: t - s, stuck: ev.some((e) => e.warn) };
  };
  const fgc = Array.from({ length: FG }, (_, c) => makeCase(c));
  fgc.forEach((k) =>
    k.ev.forEach((e) => {
      e.rx = rnd();
      e.ry = rnd();
      e.ap = rnd();
    }),
  );
  const bg = Array.from({ length: 190 }, () => {
    const stuck = rnd() < 0.22;
    return { dur: stuck ? 24 + rnd() * 36 : 5 + -Math.log(1 - rnd()) * 4, stuck };
  });
  const all: Row[] = bg.map((b) => ({ ...b, fg: -1, nat: 0, sorted: 0 }));
  fgc.forEach((k, i) => all.splice(Math.round(((i + 0.5) * all.length) / FG), 0, { dur: k.dur, stuck: k.stuck, fg: i, nat: 0, sorted: 0 }));
  all.forEach((r, i) => (r.nat = i));
  [...all].sort((a, b) => Number(a.stuck) - Number(b.stuck) || a.dur - b.dur).forEach((r, k) => (r.sorted = k));
  const firstStuck = all.filter((r) => !r.stuck).length;
  const tmax = Math.max(...fgc.flatMap((k) => k.ev.map((e) => e.t))) * 1.03;
  const avgDur = all.reduce((s, r) => s + r.dur, 0) / all.length;
  return { fgc, all, firstStuck, tmax, avgDur };
}

export function mountScene(root: HTMLElement): () => void {
  const q = <T extends Element = HTMLElement>(sel: string) => root.querySelector(sel) as T;
  const qa = <T extends Element = HTMLElement>(sel: string) => [...root.querySelectorAll(sel)] as T[];
  const scene = root;
  const cv = q<HTMLCanvasElement>("canvas");
  const g = cv.getContext("2d");
  if (!g) return () => {};

  const { fgc: FGC, all: ALL, firstStuck, tmax: TMAX, avgDur } = buildData();
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const css = getComputedStyle(root);
  const v = (name: string) => css.getPropertyValue(name).trim();
  const C = { fg: v("--ink"), muted: v("--ink-muted"), line: v("--line"), accent: v("--coral"), base: v("--chart-base"), surface: v("--surface"), good: "#3d7a52", accentInk: "#a8402f" };
  const SANS = v("--font-geist") || "system-ui, sans-serif";
  const MONO = v("--font-geist-mono") || "monospace";

  let W = 0,
    H = 0,
    dpr = 1,
    area = { x: 0, y: 0, w: 0, h: 0 },
    BASE = 1;
  function resize() {
    dpr = devicePixelRatio || 1;
    W = cv.clientWidth;
    H = cv.clientHeight;
    cv.width = W * dpr;
    cv.height = H * dpr;
    const narrow = W < 860,
      ax = Math.max(W * 0.38, 470);
    area = narrow ? { x: 24, y: H * 0.42, w: W - 48, h: H * 0.46 } : { x: ax + 60, y: H * 0.2, w: W - ax - 260, h: H * 0.62 };
  }

  const dot = (x: number, y: number, r: number, fill: string | null, stroke: string | null, lw = 2) => {
    if (r <= 0.2) return;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    if (fill) {
      g.fillStyle = fill;
      g.fill();
    }
    if (stroke) {
      g.lineWidth = lw;
      g.strokeStyle = stroke;
      g.stroke();
    }
  };
  const line = (x1: number, y1: number, x2: number, y2: number, color: string, w: number, dash?: number[]) => {
    g.beginPath();
    g.setLineDash(dash ?? []);
    g.lineWidth = w;
    g.strokeStyle = color;
    g.lineCap = "round";
    g.moveTo(x1, y1);
    g.lineTo(x2, y2);
    g.stroke();
    g.setLineDash([]);
  };
  const text = (t: string, x: number, y: number, o: { size?: number; color?: string; align?: CanvasTextAlign; mono?: boolean; weight?: number; alpha?: number } = {}) => {
    const { size = 12, color = C.fg, align = "left", mono = false, weight = 400, alpha = 1 } = o;
    const keep = g.globalAlpha;
    g.globalAlpha = alpha * BASE;
    g.fillStyle = color;
    g.textAlign = align;
    g.font = `${weight} ${size}px ${mono ? MONO : SANS}`;
    g.fillText(t, x, y);
    g.globalAlpha = keep;
  };

  function render(p: number) {
    g!.setTransform(dpr, 0, 0, dpr, 0, 0);
    g!.clearRect(0, 0, W, H);
    const A = area;
    const toLane = ss(0.13, 0.21, p); // raw events fly into the systems they live in
    const link = ss(0.28, 0.33, p); // events of the same case get joined
    const collapse = ss(0.34, 0.41, p); // each case becomes one timeline
    const zoom = ss(0.45, 0.52, p); // the followed cases join the crowd, aligned at their start
    const crowd = (k: number) => ss(0.47 + k * 0.00025, 0.55 + k * 0.00025, p);
    const sort = ss(0.6, 0.67, p);
    const avgL = ss(0.62, 0.66, p);
    const dim = ss(0.73, 0.77, p);
    const away = ss(0.86, 0.9, p);
    BASE = 1 - away;
    g!.globalAlpha = 1 - away * 0.88;

    const X = (t: number) => A.x + (t / TMAX) * A.w; // calendar time
    const DMAX = 62,
      XD = (d: number) => A.x + (Math.min(d, DMAX) / DMAX) * A.w; // time since the case started
    const laneY = (l: number) => A.y + A.h * (0.14 + l * 0.24);
    const fgRow = (i: number) => A.y + A.h * (0.08 + i * (0.84 / (FG - 1)));
    const rows = ALL.length,
      gap = 16,
      rowH = (A.h - gap) / rows;
    const rowNat = (k: number) => A.y + (k + 0.5) * (A.h / rows);
    const rowSorted = (k: number) => A.y + (k + 0.5) * rowH + (k >= firstStuck ? gap : 0);
    const rowOf = (r: Row) => lerp(rowNat(r.nat), rowSorted(r.sorted), sort);

    // the crowd (behind the followed cases)
    if (zoom > 0) {
      for (const r of ALL) {
        if (r.fg >= 0) continue;
        const len = (XD(r.dur) - A.x) * crowd(r.nat);
        if (len <= 0) continue;
        g!.globalAlpha = (1 - away * 0.88) * (r.stuck ? 1 : 0.9 - dim * 0.72);
        line(A.x, rowOf(r), A.x + len, rowOf(r), r.stuck ? C.accent : C.base, Math.max(0.8, rowH * 0.62));
      }
      g!.globalAlpha = 1 - away * 0.88;
      text("start", A.x, A.y + A.h + 24, { size: 11, color: C.muted, mono: true, alpha: zoom });
      text("time →", A.x + A.w, A.y + A.h + 24, { size: 11, color: C.muted, mono: true, align: "right", alpha: zoom });
      if (avgL > 0) {
        const x = XD(avgDur);
        g!.globalAlpha = avgL * (1 - dim) * (1 - away);
        line(x, A.y - 14, x, A.y + A.h + 6, C.fg, 1.4, [4, 5]);
        g!.globalAlpha = 1 - away * 0.88;
        text("dashboard average", x + 8, A.y - 18, { size: 12, mono: true, alpha: avgL * (1 - dim) });
        text("smooth cases", XD(30), A.y + firstStuck * rowH * 0.5, { size: 13, color: C.muted, alpha: sort * (1 - dim) });
        text("stuck cases: waits, loops, rework", XD(DMAX), A.y + gap + firstStuck * rowH - 6, { size: 13, color: C.accentInk, weight: 600, align: "right", alpha: sort * (1 - dim) });
      }
    }

    // lanes (scattered beat)
    const laneA = toLane * (1 - collapse);
    if (laneA > 0.01) {
      LANES.forEach((name, l) => {
        const y = laneY(l);
        g!.globalAlpha = laneA * (1 - away);
        line(A.x - 8, y, A.x + A.w + 8, y, C.line, 1);
        text(name, A.x - 20, y + 4, { size: 12, color: C.muted, align: "right", alpha: laneA });
        text("● looks fine", A.x - 20, y + 20, { size: 11, color: C.good, mono: true, align: "right", alpha: laneA * ss(0.18, 0.22, p) });
      });
      g!.globalAlpha = 1 - away * 0.88;
    }

    // the followed cases
    FGC.forEach((k, i) => {
      const r = ALL.find((x) => x.fg === i)!;
      const pos = (e: Ev): [number, number] => {
        const sx = A.x + e.rx * A.w,
          sy = A.y + e.ry * A.h; // raw log: anywhere
        const lx = X(e.t),
          ly = laneY(e.lane); // in its system
        const cy = fgRow(i); // one timeline per case
        const zx = XD(e.t - k.s),
          zy = rowOf(r); // aligned at start, among the crowd
        let x = lerp(sx, lx, toLane),
          y = lerp(sy, ly, toLane);
        y = lerp(y, cy, collapse);
        x = lerp(x, zx, zoom);
        y = lerp(y, zy, zoom);
        return [x, y];
      };
      const pts = k.ev.map(pos);
      const caseA = 1 - dim * (k.stuck ? 0 : 0.75);
      if (link > 0) {
        g!.globalAlpha = (1 - away * 0.88) * caseA;
        const w = lerp(2, Math.max(1, rowH * 0.7), zoom);
        const col = zoom > 0.5 ? (k.stuck ? C.accent : C.base) : C.fg;
        const n = Math.max(1, Math.floor(link * (pts.length - 1) + 1e-6));
        g!.beginPath();
        g!.lineWidth = w;
        g!.strokeStyle = col;
        g!.lineCap = "round";
        g!.lineJoin = "round";
        g!.moveTo(...pts[0]);
        for (let j = 1; j <= n; j++) g!.lineTo(...pts[j]);
        if (n < pts.length - 1) {
          const f = link * (pts.length - 1) - n;
          if (f > 0) g!.lineTo(lerp(pts[n][0], pts[n + 1][0], f), lerp(pts[n][1], pts[n + 1][1], f));
        }
        g!.stroke();
      }
      k.ev.forEach((e, j) => {
        const pop = ss(e.ap * 0.08, e.ap * 0.08 + 0.025, p);
        const rad = lerp(e.warn ? 5 : 4.5, 0, zoom) * pop;
        g!.globalAlpha = (1 - away * 0.88) * caseA;
        dot(pts[j][0], pts[j][1], rad, e.warn ? C.accent : C.surface, e.warn ? C.accent : C.fg, 1.8);
      });
      // labels on one case once it's a timeline
      if (i === 0 && collapse > 0.5 && zoom < 0.5) {
        const al = ss(0.39, 0.42, p) * (1 - zoom * 2);
        k.ev.forEach((e, j) => {
          const [x, y] = pts[j];
          const last = j === k.ev.length - 1;
          if (!(j === 0 || e.warn || last)) return;
          text(e.a, x, last ? y + 20 : y - 11, { size: 11, color: e.warn ? C.accentInk : C.fg, align: j === 0 ? "left" : last ? "right" : "center", alpha: al, weight: e.warn ? 600 : 400 });
        });
      }
    });

    // raw-log labels on a few dots (beat 1)
    const rawA = (1 - toLane) * ss(0.03, 0.07, p);
    if (rawA > 0.01) {
      let n = 0;
      for (const k of FGC)
        for (const e of k.ev) {
          if (n >= SCATTER_LABELS.length) break;
          if (e.ap > 0.7) continue;
          const [a, t] = SCATTER_LABELS[n++];
          const x = A.x + e.rx * A.w,
            y = A.y + e.ry * A.h;
          text(a, x + 9, y - 2, { size: 12, alpha: rawA });
          text(t, x + 9, y + 12, { size: 10.5, color: C.muted, mono: true, alpha: rawA });
        }
    }
    if (collapse > 0.5 && zoom < 0.5) text("each line is one case, start to finish", A.x, A.y + A.h + 24, { size: 12, color: C.muted, mono: true, alpha: ss(0.4, 0.43, p) * (1 - zoom * 2) });
    g!.globalAlpha = 1;
  }

  // DOM beats
  const caps = qa(".cap"),
    rail = qa(".rail span");
  const hot = q("[data-hot]"),
    analyst = q("[data-analyst]"),
    typed = q("[data-typed]"),
    ans = q("[data-ans]");
  const hotBars = qa(".hrow .tr i"),
    fills = qa(".analyst .fill"),
    steps = qa(".analyst .step");
  function dom(p: number) {
    const narrow = W < 860;
    caps.forEach((c, i) => {
      const [a, b] = CAPS[i];
      const o = ss(a - 0.005, a + 0.025, p) * (1 - ss(b - 0.03, b, p));
      const k = i === 0 ? Math.max(o, 1 - ss(b - 0.03, b, p)) : o;
      c.style.opacity = String(k);
      c.style.transform = narrow ? `translateY(${(1 - k) * 16}px)` : `translateY(calc(-50% + ${(1 - k) * 16}px))`;
      c.setAttribute("aria-hidden", k < 0.5 ? "true" : "false");
    });
    rail.forEach((r, i) => r.classList.toggle("on", p >= CAPS[i][0] && p < CAPS[i][1]));
    const hk = ss(0.74, 0.78, p) * (1 - ss(0.85, 0.87, p));
    hot.style.opacity = String(hk);
    hot.style.left = (narrow ? 20 : area.x + area.w / 2 - hot.offsetWidth / 2) + "px";
    hot.style.top = (narrow ? H * 0.36 : H / 2 - hot.offsetHeight / 2) + (1 - ss(0.74, 0.78, p)) * 30 + "px";
    hotBars.forEach((b, i) => (b.style.transform = `scaleX(${ss(0.77 + i * 0.015, 0.81 + i * 0.015, p)})`));
    const k = ss(0.87, 0.91, p);
    analyst.style.opacity = String(k);
    analyst.style.left = (narrow ? 20 : area.x + area.w / 2 - analyst.offsetWidth / 2) + "px";
    analyst.style.top = (narrow ? H * 0.3 : H / 2 - analyst.offsetHeight / 2) + (1 - k) * 40 + "px";
    typed.textContent = QUESTION.slice(0, Math.round(QUESTION.length * lin(0.895, 0.93, p)));
    steps.forEach((s, i) => {
      const t = ss(0.93 + i * 0.012, 0.94 + i * 0.012, p);
      s.style.opacity = String(t);
      s.style.transform = `translateY(${(1 - t) * 6}px)`;
    });
    fills.forEach((f, i) => (f.style.transform = `scaleX(${ss(0.96 + i * 0.005, 0.975 + i * 0.005, p)})`));
    ans.style.opacity = String(ss(0.98, 0.995, p));
  }

  // scroll loop
  let target = 0,
    cur = -1,
    raf = 0,
    alive = true;
  const progress = () => {
    const r = scene.getBoundingClientRect();
    return clamp(-r.top / (r.height - innerHeight));
  };
  function frame() {
    if (!alive) return;
    target = progress();
    const next = reduce || cur < 0 ? target : cur + (target - cur) * 0.14;
    const settled = Math.abs(target - next) < 0.0002 ? target : next;
    if (settled !== cur) {
      cur = settled;
      render(cur);
      dom(cur);
    }
    raf = requestAnimationFrame(frame);
  }
  const onResize = () => {
    resize();
    cur = -1;
  };
  addEventListener("resize", onResize);
  resize();
  void document.fonts?.ready.then(onResize);
  raf = requestAnimationFrame(frame);
  return () => {
    alive = false;
    cancelAnimationFrame(raf);
    removeEventListener("resize", onResize);
  };
}

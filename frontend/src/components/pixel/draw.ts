/**
 * Pixel scenery for the analyst, in the style of the landing page (public/landing/miner.js, which stays dependency-free
 * and separate). One art pixel is 3 CSS pixels; light falls off through an ordered 4 × 4 dither, never a blur.
 */
export const PX = 3;
export const TAU = Math.PI * 2;
export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);
export const dither = (x: number, y: number) => BAYER[(y & 3) * 4 + (x & 3)]!;
export const hash = (a: number, b = 0) => {
  let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
/** "#rrggbb" as the little-endian ABGR word a canvas buffer holds. */
export const pack = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return ((255 << 24) | ((n & 255) << 16) | (n & 0xff00) | (n >> 16)) >>> 0;
};
const [ROSE, DEEP, CLAY] = ["#8ba0b0", "#3b5263", "#c98d68"].map(pack) as [number, number, number];
const [CLOUD_2, CLOUD_5] = ["#bfced9", "#f8fafb"].map(pack) as [number, number];

export const tone = (ramp: number[], v: number, x: number, y: number) => ramp[Math.min(ramp.length - 1, Math.floor(clamp(v) * (ramp.length - 1) + dither(x, y)))]!;

export class Surface {
  w = 1;
  h = 1;
  buf = new Uint32Array(1);
  private img: ImageData | null = null;
  constructor(private canvas: HTMLCanvasElement | null, private g: CanvasRenderingContext2D | null, w = 1, h = 1) {
    this.resize(w, h);
  }
  resize(w: number, h: number) {
    this.w = Math.max(1, w);
    this.h = Math.max(1, h);
    if (this.canvas && this.g) {
      this.canvas.width = this.w;
      this.canvas.height = this.h;
      this.img = this.g.createImageData(this.w, this.h);
      this.buf = new Uint32Array(this.img.data.buffer);
    } else this.buf = new Uint32Array(this.w * this.h);
  }
  set(x: number, y: number, c: number) {
    if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.buf[y * this.w + x] = c;
  }
  rect(x: number, y: number, w: number, h: number, c: number) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set((x | 0) + i, (y | 0) + j, c);
  }
  flush() {
    if (this.img) this.g!.putImageData(this.img, 0, 0);
  }
}

export type Draw = (s: Surface, t: number) => void;

/** Redraws a canvas about 12 times a second while it is on screen; one still frame under reduced motion. Returns the cleanup. */
export function stage(canvas: HTMLCanvasElement, draw: Draw, px = PX): () => void {
  const g = canvas.getContext("2d");
  if (!g) return () => {};
  const s = new Surface(canvas, g);
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let ready = false;
  let seen = false;
  let raf = 0;
  let timer = 0;
  const paint = (t: number) => {
    if (!ready) return;
    s.buf.fill(0);
    draw(s, t);
    s.flush();
  };
  const stop = () => {
    cancelAnimationFrame(raf);
    clearTimeout(timer);
  };
  const loop = (ms: number) => {
    paint(ms / 1000);
    timer = window.setTimeout(() => (raf = requestAnimationFrame(loop)), 1000 / 12 - 8);
  };
  const sync = () => {
    stop();
    if (!seen) return;
    if (reduced.matches) paint(3);
    else raf = requestAnimationFrame(loop);
  };
  const ro = new ResizeObserver(() => {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    s.resize(Math.ceil(w / px), Math.ceil(h / px));
    ready = true;
    paint(reduced.matches ? 3 : performance.now() / 1000);
  });
  const io = new IntersectionObserver(([e]) => {
    seen = !!e?.isIntersecting;
    sync();
  });
  ro.observe(canvas);
  io.observe(canvas);
  reduced.addEventListener("change", sync);
  let gone = false;
  void document.fonts?.ready.then(() => !gone && sync()); // the title may have moved
  return () => {
    gone = true;
    stop();
    ro.disconnect();
    io.disconnect();
    reduced.removeEventListener("change", sync);
  };
}

/** A miner's helmet with its lamp sweeping: shown while an answer is being worked out. */
export function drawHelmet(canvas: HTMLCanvasElement): () => void {
  const W = 152;
  const H = 112;
  const sheet = new Surface(null, null, W, H);
  const ramp = [DEEP, ROSE, CLOUD_2, CLOUD_5];
  return stage(
    canvas,
    (s, t) => {
      sheet.buf.fill(0);
      const a = Math.sin(t * 1.1) * 0.32;
      for (let r = 6; r < 74; r++)
        for (let q = -r * 0.36; q <= r * 0.36; q++) {
          const x = Math.round(82 + r * Math.cos(a) - q * Math.sin(a));
          const y = Math.round(47 + r * Math.sin(a) + q * Math.cos(a));
          if (dither(x, y) < 0.8 - r / 88) sheet.set(x, y, r < 26 ? CLOUD_5 : CLOUD_2);
        }
      for (let y = -34; y <= 0; y++) for (let x = -34; x <= 34; x++) if (x * x + y * y <= 34 * 34) sheet.set(54 + x, 74 + y, tone(ramp, 0.4 + x / 90 - y / 95, 54 + x, 74 + y));
      for (let y = -37; y <= 0; y++) sheet.rect(51, 74 + y, 6, 1, y % 2 ? CLOUD_2 : ROSE); // crest
      sheet.rect(14, 74, 86, 4, CLOUD_2);
      sheet.rect(16, 78, 82, 2, DEEP);
      sheet.rect(94, 74, 10, 3, CLOUD_2);
      sheet.rect(73, 40, 6, 15, DEEP);
      sheet.rect(77, 41, 7, 13, CLOUD_5);
      sheet.rect(79, 43, 4, 9, CLAY);
      const ox = Math.round((s.w - W) / 2);
      const oy = Math.round((s.h - H) / 2);
      for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++) {
          const c = sheet.buf[y * W + x]!;
          if (c) s.set(x + ox, y + oy, c);
        }
    },
    2, // a small picture: two CSS pixels per art pixel
  );
}

"""Draws the Observe favicon: the logo mark (three log rows and the case they lead to) in cream on a
Bloom tile (rose crown at the top, coral light rising from below). Writes src/app/icon.svg,
src/app/favicon.ico (16/32/48) and src/app/apple-icon.png (180). Pure Pillow, no SVG renderer.

    python3 frontend/scripts/favicon.py
"""
from pathlib import Path

from PIL import Image, ImageDraw

APP = Path(__file__).resolve().parents[1] / "src" / "app"
CREAM = (250, 246, 243)
# radial ramp from the bottom centre outwards (offset, rgb): coral glow -> rose -> crown
RAMP = [(0.0, (242, 169, 160)), (0.32, (226, 85, 63)), (0.68, (122, 46, 50)), (1.0, (43, 25, 30))]
CX, CY, R = 0.5, 1.12, 1.18  # gradient centre (fractions of the tile) and radius


def ramp(t: float) -> tuple[int, int, int]:
    t = min(1.0, max(0.0, t))
    for (a, ca), (b, cb) in zip(RAMP, RAMP[1:]):
        if t <= b:
            k = (t - a) / (b - a)
            return tuple(round(x + (y - x) * k) for x, y in zip(ca, cb))
    return RAMP[-1][1]


def tile(size: int, radius: float) -> Image.Image:
    s = size * 4  # supersample, then downscale
    img = Image.new("RGB", (s, s))
    px = img.load()
    for y in range(s):
        for x in range(s):
            dx, dy = x / s - CX, y / s - CY
            px[x, y] = ramp((dx * dx + dy * dy) ** 0.5 / R)
    d = ImageDraw.Draw(img)
    u = s / 32  # drawing units: a 32×32 grid
    w = 2.6 * u
    for y, x2 in ((11, 14), (16, 18.5), (21, 16)):
        d.line([(7.5 * u, y * u), (x2 * u, y * u)], fill=CREAM, width=round(w))
        for x in (7.5, x2):  # round caps
            d.ellipse([x * u - w / 2, y * u - w / 2, x * u + w / 2, y * u + w / 2], fill=CREAM)
    c, cw = (24.5 * u, 16 * u), 2.2 * u
    r = 2.5 * u + cw / 2  # PIL strokes inward; SVG strokes centred on the radius
    d.ellipse([c[0] - r, c[1] - r, c[0] + r, c[1] + r], outline=CREAM, width=round(cw))
    mask = Image.new("L", (s, s), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, s - 1, s - 1], radius=radius * s, fill=255)
    out = img.convert("RGBA")
    out.putalpha(mask)
    return out.resize((size, size), Image.LANCZOS)


SVG = f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">
  <defs>
    <radialGradient id="g" cx="{CX}" cy="{CY}" r="{R}">
      {"".join(f'<stop offset="{o}" stop-color="rgb{c}"/>' for o, c in RAMP)}
    </radialGradient>
  </defs>
  <rect width="32" height="32" rx="8" fill="url(#g)"/>
  <g fill="none" stroke="rgb{CREAM}" stroke-linecap="round">
    <path d="M7.5 11H14M7.5 16H18.5M7.5 21H16" stroke-width="2.6"/>
    <circle cx="24.5" cy="16" r="2.5" stroke-width="2.2"/>
  </g>
</svg>
"""

if __name__ == "__main__":
    (APP / "icon.svg").write_text(SVG)
    big = tile(256, 0.25)
    big.save(APP / "favicon.ico", sizes=[(16, 16), (32, 32), (48, 48)])
    # Apple draws its own rounded mask: give it the full square
    tile(180, 0.0).save(APP / "apple-icon.png")
    print("wrote", *(p.name for p in APP.glob("*icon*")), "favicon.ico")

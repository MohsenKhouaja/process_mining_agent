"""Draws the Process Miner favicon: a slate-blue pixel pickaxe on a white tile with stepped corners.
Reads public/landing/mark.svg (the landing page's icon) and writes src/app/icon.svg, src/app/favicon.ico
(16/32/48) and src/app/apple-icon.png (180). Pure Pillow, no SVG renderer.

    python3 frontend/scripts/favicon.py
"""
import re
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
APP, MARK = ROOT / "src" / "app", ROOT / "public" / "landing" / "mark.svg"
BLUE, WHITE = (59, 82, 99, 255), (255, 255, 255, 255)
GRID = 9  # the mark's viewBox: 9 x 9, starting at -1


def tile(size: int, corners: bool = True) -> Image.Image:
    img = Image.new("RGBA", (GRID, GRID), WHITE)
    if corners:
        for x in (0, GRID - 1):
            for y in (0, GRID - 1):
                img.putpixel((x, y), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    pick = re.findall(r'd="([^"]+)"', MARK.read_text())[1]
    for x, y, w in re.findall(r"M(\d) ?(\d)h(\d)v1H\d", pick):  # one-row blocks
        d.rectangle([int(x) + 1, int(y) + 1, int(x) + int(w), int(y) + 1], fill=BLUE)
    k = -(-size // GRID)  # whole blocks first, then down to size
    return img.resize((GRID * k, GRID * k), Image.NEAREST).resize((size, size), Image.BOX)


if __name__ == "__main__":
    (APP / "icon.svg").write_text(MARK.read_text())
    tile(48).save(APP / "favicon.ico", sizes=[(16, 16), (32, 32), (48, 48)], append_images=[tile(16), tile(32)])
    tile(180, corners=False).save(APP / "apple-icon.png")  # Apple draws its own rounded mask
    print("wrote icon.svg, favicon.ico, apple-icon.png")

"""Draws a product's price history (from a JSON spec) as the picture of one scene."""
import json
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

W, H, SCALE = 1080, 902, 2
BG, GRID, LINE, USUAL, TEXT = "#0f172a", "#26334d", "#22c55e", "#f59e0b", "#ffffff"
FONT = Path(__file__).resolve().parent.parent / "assets" / "fonts" / "Poppins-ExtraBold.ttf"


def font(size):
    return ImageFont.truetype(str(FONT), size * SCALE)


def draw(spec):
    s = SCALE
    img = Image.new("RGB", (W * s, H * s), BG)
    d = ImageDraw.Draw(img)
    prices, usual = spec["prices"], spec["usual"]
    left, right, top, bottom = 80 * s, (W - 80) * s, 260 * s, (H - 90) * s
    low, high = min([*prices, usual]), max([*prices, usual])
    span = (high - low) or 1

    def y(price):
        return bottom - (price - low) / span * (bottom - top)

    d.text((left, 40 * s), spec["title"], font=font(56), fill=TEXT)
    for i in range(4):
        gy = top + i * (bottom - top) / 3
        d.line([(left, gy), (right, gy)], fill=GRID, width=2 * s)
    step = (right - left) / max(1, len(prices) - 1)
    for x in range(int(left), int(right), 36 * s):
        d.line([(x, y(usual)), (min(x + 20 * s, right), y(usual))], fill=USUAL, width=4 * s)
    # Prices hold until the next reading, so the line moves in steps, never in invented slopes.
    points = [(left, y(prices[0]))]
    for i, price in enumerate(prices[1:], 1):
        points += [(left + i * step, points[-1][1]), (left + i * step, y(price))]
    if len(points) == 1:
        points.append((right, points[0][1]))
    d.line(points, fill=LINE, width=12 * s, joint="curve")
    ex, ey = points[-1]
    d.ellipse([ex - 16 * s, ey - 16 * s, ex + 16 * s, ey + 16 * s], fill=LINE)
    # At the top, because a two-line caption covers the bottom of the chart.
    d.text((left, 135 * s), spec["usualLabel"], font=font(42), fill=USUAL)
    d.text((right, 135 * s), spec["nowLabel"], font=font(42), fill=LINE, anchor="ra")
    img.resize((W, H), Image.LANCZOS).save(spec["out"])


if __name__ == "__main__":
    draw(json.loads(Path(sys.argv[1]).read_text(encoding="utf-8")))

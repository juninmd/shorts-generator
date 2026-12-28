import sys
import tempfile
import unittest
from pathlib import Path

from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts"))
import price_chart  # noqa: E402

LINE = (0x22, 0xC5, 0x5E)


class PriceChartTest(unittest.TestCase):
    def draw(self, prices, usual=100):
        out = Path(tempfile.mkdtemp()) / "chart.png"
        spec = {"prices": prices, "usual": usual, "title": "T", "usualLabel": "mais comum", "nowLabel": "agora", "out": str(out)}
        price_chart.draw(spec)
        return Image.open(out).convert("RGB")

    def line_rows(self, img, x):
        return [y for y in range(230, 850) if sum(abs(a - b) for a, b in zip(img.getpixel((x, y)), LINE)) < 60]

    def test_price_holds_until_the_next_reading_instead_of_sloping(self):
        img = self.draw([100, 50])
        self.assertEqual(self.line_rows(img, 200), self.line_rows(img, 800))

    def test_a_drop_is_drawn_lower(self):
        img = self.draw([100, 100, 100, 50, 50])
        self.assertLess(max(self.line_rows(img, 150)), min(self.line_rows(img, 950)))

    def test_flat_and_single_prices_do_not_divide_by_zero(self):
        for prices in ([100], [100, 100]):
            self.assertEqual(self.draw(prices).size, (1080, 902))

    def test_labels_stay_above_the_line_where_captions_never_reach(self):
        img = self.draw([100, 50])
        amber = [y for y in range(img.height) for x in range(80, 400, 2) if sum(abs(a - b) for a, b in zip(img.getpixel((x, y)), (0xF5, 0x9E, 0x0B))) < 60]
        self.assertLess(min(amber), 200)
        self.assertLess(max(amber), 270)


if __name__ == "__main__":
    unittest.main()

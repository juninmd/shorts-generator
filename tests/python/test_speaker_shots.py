"""Shot-aware speaker tracking: `python -m unittest discover -s tests/python`."""
import json
import os
import subprocess
import sys
import tempfile
import unittest

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..")
sys.path.insert(0, os.path.join(ROOT, "scripts"))

import speaker_seats  # noqa: E402
import track_speaker  # noqa: E402
from speaker_shots import HIST_CUT, split_shots, track_shots  # noqa: E402

CLOSE = [(0.5, 900, 3.0)]            # close-up: one big face, talking
WIDE = [(0.25, 90, 0.2), (0.75, 90, 3.0)]  # wide two-shot: the right guest talks


def gap(a, b):
    return abs(a - b)


JUMP = HIST_CUT + 0.2  # one "histogram" value per sample; two shots differ by JUMP


class SplitShotsTest(unittest.TestCase):
    def test_a_histogram_jump_starts_a_new_shot(self):
        offsets = [0.25, 0.75, 1.25, 1.75]
        self.assertEqual(split_shots(offsets, [0, 0, JUMP, JUMP], gap), [(0, 2), (2, 4)])

    def test_a_cut_from_the_caller_splits_even_without_a_histogram_jump(self):
        self.assertEqual(split_shots([0.25, 0.75, 1.25, 1.75], [0] * 4, gap, cuts=[0.9]), [(0, 2), (2, 4)])

    def test_a_one_sample_flash_is_not_a_cut(self):
        self.assertEqual(split_shots([0.25, 0.75, 1.25, 1.75, 2.25], [0, 0, JUMP, 0, 0], gap), [(0, 5)])

    def test_a_shot_shorter_than_two_samples_joins_its_neighbour(self):
        offsets = [0.25, 0.75, 1.25, 1.75]
        self.assertEqual(split_shots(offsets, [0] * 4, gap, cuts=[0.5]), [(0, 4)])
        self.assertEqual(split_shots(offsets, [0] * 4, gap, cuts=[1.5]), [(0, 4)])

    def test_one_shot_without_jumps_and_none_without_samples(self):
        self.assertEqual(split_shots([0.25, 0.75], [0, 0.01], gap, cuts=[5.0]), [(0, 2)])
        self.assertEqual(split_shots([], [], gap), [])


class TrackShotsTest(unittest.TestCase):
    def test_short_wide_shot_keeps_its_guests_and_follows_the_talker(self):
        per_sample = [CLOSE] * 8 + [WIDE] * 2 + [CLOSE] * 8  # wide shot: 11% of the clip
        whole_clip = speaker_seats.follow_speaker(per_sample, speaker_seats.assign_seats(per_sample))
        self.assertEqual(whole_clip[8:10], [0.5, 0.5])  # the old behaviour: the empty table
        xs = track_shots(per_sample, [(0, 8), (8, 10), (10, 18)])
        self.assertEqual(xs[8:10], [0.75, 0.75])
        self.assertEqual(xs[:8] + xs[10:], [0.5] * 16)

    def test_a_shot_without_faces_reports_none(self):
        xs = track_shots([CLOSE, CLOSE, [], [], []], [(0, 2), (2, 5)])
        self.assertEqual(xs, [0.5, 0.5, None, None, None])

    def test_a_stray_detection_is_not_trusted(self):
        stray = [[], [], [], [(0.9, 50, 0.0)], [], [], [], [], [], []]
        self.assertEqual(track_shots(stray, [(0, 10)]), [None] * 10)
        self.assertEqual(track_shots([[(0.9, 50, 0.0)], []], [(0, 2)]), [None, None])


class TrackerHelpersTest(unittest.TestCase):
    def test_cuts_argument_ignores_junk(self):
        self.assertEqual(track_speaker.parse_cuts("1.5,x,,3"), [1.5, 3.0])
        self.assertEqual(track_speaker.parse_cuts(None), [])


def _clip_tools():
    try:
        import cv2  # noqa: F401
        import skimage  # noqa: F401
        return True
    except ImportError:
        return False


@unittest.skipUnless(_clip_tools(), "needs opencv-python and scikit-image")
class SyntheticPodcastTest(unittest.TestCase):
    """End to end on the synthetic multi-camera clip used for the PR evidence."""

    def test_wide_shot_follows_the_talking_guest_and_tiny_faces_go_wide(self):
        maker = os.path.join(ROOT, "docs", "evidence", "speaker-framing", "make_podcast_clip.py")
        with tempfile.TemporaryDirectory() as tmp:
            clip = os.path.join(tmp, "podcast.mp4")
            subprocess.run([sys.executable, maker, clip], check=True)
            out = subprocess.run([sys.executable, os.path.join(ROOT, "scripts", "track_speaker.py"),
                                  clip, "0", "18"], check=True, capture_output=True, text=True).stdout
        samples = json.loads(out)
        wide = [x for t, x in samples if 5.2 < t < 9]   # two-shot, the right guest talks
        close = [x for t, x in samples if t < 5 or 9 < t < 16]
        tiny = [x for t, x in samples if t > 16.1]      # faces too small to follow
        self.assertTrue(all(abs(x - 0.745) < 0.03 for x in wide), wide)
        self.assertTrue(all(abs(x - 0.5) < 0.03 for x in close), close)
        self.assertEqual(set(tiny), {None})


if __name__ == "__main__":
    unittest.main()

"""Camera-shot segmentation and per-shot speaker following for track_speaker.py.

Multi-camera podcasts cut between close-ups and wide shots of the table. Seats
clustered over the whole clip drop the people of a short wide shot (each is
seen in under MIN_PRESENCE of the samples) and the crop then sits where the
close-up face was: between the guests, on an empty table. Clustering and
following the speaker per shot keeps every shot's own people, and a shot where
nobody can be followed is reported as None so the caller shows the whole frame.
"""
from speaker_seats import MIN_PRESENCE, assign_seats, follow_speaker

# Bhattacharyya distance between the colour histograms of consecutive samples
# above which the camera is taken to have cut (one shot measures well under 0.1;
# ffmpeg scene cuts passed by the caller catch cuts between similar-looking angles).
HIST_CUT = 0.35
# A "shot" shorter than this (a flash, a graphic, a one-sample histogram spike)
# is merged into the shot before it instead of resetting the tracking.
MIN_SHOT_SAMPLES = 2


def split_shots(offsets, hists, distance, cuts=()):
    """Sample index ranges [(start, end)] of the camera shots.

    hists are per-sample colour histograms compared with distance(a, b); cuts
    are camera cuts found by the caller (seconds from the clip start). A
    one-sample outlier (a flash, a graphic) is not a cut: the samples on
    either side of it still look alike.
    """
    def jump(a, b):
        return 0 <= a < len(hists) and 0 <= b < len(hists) and distance(hists[a], hists[b]) > HIST_CUT

    def alike(a, b):
        return 0 <= a < len(hists) and 0 <= b < len(hists) and not jump(a, b)

    shots, start = [], 0
    for i in range(1, len(offsets)):
        cut = any(offsets[i - 1] < c <= offsets[i] for c in cuts)
        if cut or (jump(i - 1, i) and not alike(i - 1, i + 1) and not alike(i - 2, i)):
            shots.append((start, i))
            start = i
    if offsets:
        shots.append((start, len(offsets)))
    return _merge_short(shots)


def _merge_short(shots):
    merged = []
    for start, end in shots:
        if merged and (end - start < MIN_SHOT_SAMPLES or merged[-1][1] - merged[-1][0] < MIN_SHOT_SAMPLES):
            merged[-1] = (merged[-1][0], end)
        else:
            merged.append((start, end))
    return merged


def _trusted(seats, samples):
    """A seat seen often enough in its shot (and at least twice) to be a real person, not a stray detection."""
    floor = max(MIN_PRESENCE * samples, min(2, samples))
    return any(seat["seen"] >= floor for seat in seats)


def track_shots(per_sample, shots):
    """Per sample, the active speaker's x within its own shot; None where nobody can be followed."""
    xs = []
    for start, end in shots:
        part = per_sample[start:end]
        seats = assign_seats(part)
        if not seats or not _trusted(seats, len(part)):
            xs.extend([None] * len(part))
            continue
        xs.extend(follow_speaker(part, seats))
    return xs

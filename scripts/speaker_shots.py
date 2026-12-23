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


def split_shots(offsets, distances, cuts=()):
    """Sample index ranges [(start, end)] of the camera shots.

    distances[i] is the histogram distance between samples i-1 and i; cuts are
    camera cuts found by the caller (seconds from the clip start).
    """
    shots, start = [], 0
    for i in range(1, len(offsets)):
        cut = any(offsets[i - 1] < c <= offsets[i] for c in cuts)
        if cut or distances[i] > HIST_CUT:
            shots.append((start, i))
            start = i
    if offsets:
        shots.append((start, len(offsets)))
    return shots


def _trusted(seats, samples):
    """A seat seen often enough in its shot to be a real person, not a stray detection."""
    return any(seat["seen"] >= MIN_PRESENCE * samples for seat in seats)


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

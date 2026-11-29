"""Impact punch-in: the whole frame snaps closer on an impact beat and settles back (motionmaxxing
"punch": jump in one frame, soft_land tail). Impact = explicit `punch`, an `alarm` pose or a `danger` state."""
from PIL import Image

from .eases import soft_land

AMP, TAIL = 0.07, 0.45  # 7% closer, settled after ~13 frames


def is_impact(beat: dict) -> bool:
    return bool(beat.get("punch")) or beat.get("pose") == "alarm" or beat.get("set", {}).get("state") == "danger"


def zoom_at(impacts: list, t: float) -> float:
    """Zoom factor at t from the most recent impact time at or before t (1.0 = no punch)."""
    fired = [bt for bt in impacts if bt <= t]
    if not fired:
        return 1.0
    age = t - max(fired)
    return 1.0 + AMP * (1 - soft_land(age / TAIL)) if age < TAIL else 1.0


def punch(img: Image.Image, zoom: float, focus: tuple) -> Image.Image:
    """Crops around `focus` (kept inside the frame) and scales back up; a no-op at zoom 1."""
    if zoom <= 1.0005:
        return img
    w, h = img.size
    cw, ch = w / zoom, h / zoom
    x0 = min(max(focus[0] - cw / 2, 0), w - cw)
    y0 = min(max(focus[1] - ch / 2, 0), h - ch)
    return img.resize((w, h), Image.BICUBIC, box=(x0, y0, x0 + cw, y0 + ch))

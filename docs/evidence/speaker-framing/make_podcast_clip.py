"""Synthetic multi-camera "podcast" clip for the speaker-framing evidence.

Faces come from scikit-image's public-domain astronaut photo (A) and its
mirrored, re-tinted copy (B). The talking person's mouth is animated with
noise, which is what the tracker's mouth-motion measure reacts to.

Shots (1280x720, 25 fps, 18 s):
  0-5   close-up of A (A talks)
  5-9   wide two-shot of the table, A left and B right (B talks)   <- 22% of the clip
  9-13  close-up of B (B talks)
  13-16 close-up of A (A talks)
  16-18 very wide shot of three people, faces too small to detect (A talks)

Usage: python3 make_podcast_clip.py <out.mp4>   (writes video only; add audio with ffmpeg)
"""
import os
import sys

import cv2
import numpy as np
from skimage import data

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "..", "scripts"))
from speaker_faces import FaceFinder  # noqa: E402

W, H, FPS = 1280, 720, 25
SRC = cv2.cvtColor(data.astronaut(), cv2.COLOR_RGB2BGR)
FACE_CX, FACE_CY = 222, 120  # face centre in the 512px photo (YuNet box 178,62 89x113)


def person(scale, mirrored=False):
    im = cv2.resize(SRC, None, fx=scale, fy=scale, interpolation=cv2.INTER_CUBIC)
    x0, y0 = int((FACE_CX - 100) * scale), int((FACE_CY - 105) * scale)
    x1, y1 = int((FACE_CX + 100) * scale), int((FACE_CY + 160) * scale)
    patch = im[y0:y1, x0:x1].copy()
    if mirrored:
        patch = cv2.flip(patch, 1)
        patch = np.clip(patch.astype(int) + (-25, 5, 30), 0, 255).astype(np.uint8)
    return patch


def paste(canvas, patch, cx, cy):
    h, w = patch.shape[:2]
    x0, y0 = cx - w // 2, cy - h // 2
    canvas[y0:y0 + h, x0:x0 + w] = patch


def studio(wall, table=True):
    frame = np.full((H, W, 3), wall, np.uint8)
    if table:
        cv2.rectangle(frame, (0, int(H * 0.72)), (W, H), (40, 70, 110), -1)  # wooden table
        for mx in (W // 4, W // 2, 3 * W // 4):
            cv2.rectangle(frame, (mx - 12, int(H * 0.6)), (mx + 12, int(H * 0.72)), (30, 30, 30), -1)
    return frame


A_BIG, B_BIG = person(2.2), person(2.2, True)
A_SMALL, B_SMALL = person(0.9), person(0.9, True)
TINY = [person(0.28), person(0.28, True), person(0.28)]


def layout(shot):
    """(background frame, [(patch, cx, cy, talks)])."""
    if shot == "closeA":
        return studio((90, 60, 30), table=False), [(A_BIG, W // 2, H // 2 + 20, True)]
    if shot == "closeB":
        return studio((40, 80, 60), table=False), [(B_BIG, W // 2, H // 2 + 20, True)]
    if shot == "wide":
        return studio((120, 110, 100)), [(A_SMALL, W // 4, int(H * 0.52), False),
                                          (B_SMALL, 3 * W // 4, int(H * 0.52), True)]
    return studio((100, 100, 120)), [(p, x, int(H * 0.62), i == 0)
                                     for i, (p, x) in enumerate(zip(TINY, (W // 4, W // 2, 3 * W // 4)))]


SHOTS = [("closeA", 5), ("wide", 4), ("closeB", 4), ("closeA", 3), ("verywide", 2)]


def mouth_boxes(shot, finder):
    bg, people = layout(shot)
    frame = bg.copy()
    for patch, cx, cy, _ in people:
        paste(frame, patch, cx, cy)
    boxes = []
    for patch, cx, cy, talks in people:
        if not talks:
            continue
        near = [m for f, m in finder.find(frame) if abs(f[0] + f[2] / 2 - cx) < patch.shape[1] / 2]
        h, w = patch.shape[:2]
        boxes.append(near[0] if near else (cx - w // 6, cy + h // 8, w // 3, h // 8))
    return boxes


def build(out):
    finder = FaceFinder(cv2)
    rng = np.random.default_rng(0)
    writer = cv2.VideoWriter(out, cv2.VideoWriter_fourcc(*"mp4v"), FPS, (W, H))
    for shot, seconds in SHOTS:
        bg, people = layout(shot)
        base = bg.copy()
        for patch, cx, cy, _ in people:
            paste(base, patch, cx, cy)
        boxes = mouth_boxes(shot, finder)
        for _ in range(FPS * seconds):
            frame = base.copy()
            for mx, my, mw, mh in boxes:
                region = frame[my:my + mh, mx:mx + mw].astype(int)
                noise = rng.integers(-60, 60, (mh, mw, 1))
                frame[my:my + mh, mx:mx + mw] = np.clip(region + noise, 0, 255).astype(np.uint8)
            writer.write(frame)
    writer.release()


if __name__ == "__main__":
    build(sys.argv[1])

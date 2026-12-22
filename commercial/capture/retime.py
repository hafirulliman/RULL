#!/usr/bin/env python3
"""Smooth the recorded scrolls.

The DevTools screencast stamps each frame when it is sent, which can be a few
milliseconds off from when the browser drew it, so an eased scroll plays slightly
unevenly. During every vertical scroll the recorder logged (start time + duration,
easing known: cubic in-out), this measures how far the content really moved in each
frame (image registration) and moves the frame's timestamp to the exact moment the
easing curve reaches that position. Pixels are untouched; only meta.json times change
(the original times are kept as "t_raw").

Usage: python3 capture/retime.py [clip ...]
"""
import json
import os
import sys

import numpy as np
from PIL import Image

ROOT = os.path.join(os.path.dirname(__file__), "..", "build", "footage")
BAND = (130, 770)  # rows between the app header and the tab bar


def ease(x):
    return 4 * x ** 3 if x < 0.5 else 1 - (-2 * x + 2) ** 3 / 2


def ease_inv(y):
    lo, hi = 0.0, 1.0
    for _ in range(40):
        mid = (lo + hi) / 2
        lo, hi = (mid, hi) if ease(mid) < y else (lo, mid)
    return (lo + hi) / 2


def gray(path):
    a = np.asarray(Image.open(path).convert("L"), dtype=np.float32)
    return a[BAND[0]:BAND[1], 16:-16]


def shift(prev, cur, rng=70):
    """Content moved up by d px between prev and cur (cur[y] == prev[y + d])."""
    m = rng
    best, err = 0, None
    for d in range(-rng, rng + 1):
        e = float(np.abs(cur[m:-m] - prev[m + d:len(prev) - m + d]).mean())
        if err is None or e < err:
            best, err = d, e
    return best


def retime(clip):
    path = os.path.join(ROOT, clip, "meta.json")
    meta = json.load(open(path))
    frames = meta["frames"]
    for f in frames:
        f.setdefault("t_raw", f["t"])
        f["t"] = f["t_raw"]
    fixed = 0
    for ev in [e for e in meta["events"] if e["type"] == "scroll"]:
        dur = ev["ms"] / 1000
        idx = [i for i, f in enumerate(frames) if ev["t"] - 0.05 <= f["t_raw"] <= ev["t"] + dur + 0.25]
        if len(idx) < 4:
            continue
        cum, total, prev = [0], 0, gray(os.path.join(ROOT, clip, frames[idx[0]]["file"]))
        for i in idx[1:]:
            cur = gray(os.path.join(ROOT, clip, frames[i]["file"]))
            total += shift(prev, cur)
            cum.append(total)
            prev = cur
        if abs(total) < 20:
            continue
        # Progress 0..1 of each frame along the scroll → time along the easing curve.
        taus = [ease_inv(min(1, max(0, c / total))) * dur for c in cum]
        moving = [(frames[i]["t_raw"], tau) for i, tau in zip(idx, taus) if 0.02 < tau < dur - 0.02]
        if len(moving) < 3:
            continue
        t0 = float(np.median([t - tau for t, tau in moving]))
        for i, tau, c in zip(idx, taus, cum):
            if 0 < c / total < 1:
                frames[i]["t"] = round(t0 + tau, 4)
                fixed += 1
    # Keep frame order strictly increasing.
    for a, b in zip(frames, frames[1:]):
        if b["t"] <= a["t"]:
            b["t"] = round(a["t"] + 0.001, 4)
    json.dump(meta, open(path, "w"), indent=1)
    print(f"{clip}: retimed {fixed} scrolling frames")


for c in sys.argv[1:] or ["dashboard", "switch", "receipt", "tax", "reports"]:
    retime(c)

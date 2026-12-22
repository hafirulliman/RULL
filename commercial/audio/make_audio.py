#!/usr/bin/env python3
"""RULL commercial soundtrack: an original score synthesised from scratch (no samples,
no third-party music), plus sound effects placed on the video's timeline.

Driving electronic / house, 120 BPM, A minor → C major (every scene change is on a beat). Taps, the camera shutter and
transitions are synced to the recorded app events (build/footage/*/meta.json) mapped
through src/timeline.json. Output: build/audio/rull_soundtrack.wav (48 kHz, 16-bit stereo).
"""
import json
import os
import wave

import numpy as np

SR = 48_000
DUR = 60.0
N = int(SR * DUR)
ROOT = os.path.join(os.path.dirname(__file__), "..")
rng = np.random.default_rng(20261222)
# V7=1 builds the v7 soundtrack (v7/timeline.json → build/audio/rull_soundtrack_v7.wav):
# same score, sections moved to the v7 scenes, and its own sound effects.
V7 = os.environ.get("V7") == "1"
D0, C0, UP = (35, 39, 47) if V7 else (34, 40, 46)  # breakdown start, drop, hook octave-up

L = np.zeros(N)
R = np.zeros(N)
duck = np.ones(N)  # sidechain gain for music under the kick


def add(sig, t, gain=1.0, pan=0.0, bus=None):
    """Mix a mono or stereo signal in at time t (s). pan -1..1."""
    i = int(round(t * SR))
    if i >= N:
        return
    if sig.ndim == 1:
        lg, rg = np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)
        sl, sr_ = sig * lg * np.sqrt(2), sig * rg * np.sqrt(2)
    else:
        sl, sr_ = sig[0], sig[1]
    j = min(N, i + len(sl))
    a = max(0, -i)
    tl, tr = (L, R) if bus is None else bus
    tl[max(i, 0):j] += gain * sl[a:j - i]
    tr[max(i, 0):j] += gain * sr_[a:j - i]


def tvec(d):
    return np.arange(int(d * SR)) / SR


def env_adsr(d, a=0.01, r=0.2, hold=None):
    n = int(d * SR)
    e = np.ones(n)
    na, nr = max(1, int(a * SR)), max(1, int(r * SR))
    e[:na] = np.linspace(0, 1, na)
    e[-nr:] *= np.linspace(1, 0, nr)
    return e


def fft_filter(x, lo=None, hi=None):
    """Brick-ish band filter with soft edges (offline, fine for sound design)."""
    X = np.fft.rfft(x)
    f = np.fft.rfftfreq(len(x), 1 / SR)
    g = np.ones_like(f)
    if lo:
        g *= 1 / (1 + (lo / np.maximum(f, 1)) ** 4)
    if hi:
        g *= 1 / (1 + (f / hi) ** 4)
    return np.fft.irfft(X * g, len(x))


def one_pole_sweep(x, f0, f1):
    """Time-varying one-pole low-pass (exponential cutoff sweep f0 → f1)."""
    n = len(x)
    fc = f0 * (f1 / f0) ** (np.arange(n) / max(1, n - 1))
    a = np.exp(-2 * np.pi * fc / SR)
    y = np.empty(n)
    acc = 0.0
    for i in range(n):
        acc = (1 - a[i]) * x[i] + a[i] * acc
        y[i] = acc
    return y


# ------------------------------------------------------------------ instruments
def osc_saw(freq, d, harmonics=18, detune=0.0):
    t = tvec(d)
    s = np.zeros_like(t)
    for k in range(1, harmonics + 1):
        s += np.sin(2 * np.pi * freq * (1 + detune) * k * t + k * 0.3) / k * (0.86 ** k)
    return s


def pad_chord(freqs, d, bright=1.0):
    outL = np.zeros(int(d * SR))
    outR = np.zeros(int(d * SR))
    for f in freqs:
        outL += osc_saw(f, d, harmonics=int(10 * bright) + 4, detune=-0.0035)
        outR += osc_saw(f, d, harmonics=int(10 * bright) + 4, detune=+0.0035)
    e = env_adsr(d, a=1.2, r=1.4)
    lfo = 1 + 0.06 * np.sin(2 * np.pi * 0.25 * tvec(d))
    return np.vstack([outL * e * lfo, outR * e * lfo]) / (len(freqs) * 2.2)


def pluck(freq, d=0.45):
    t = tvec(d)
    s = np.sin(2 * np.pi * freq * t) + 0.35 * np.sin(2 * np.pi * freq * 2 * t) + 0.12 * np.sin(2 * np.pi * freq * 3 * t)
    return s * np.exp(-t * 9) * env_adsr(d, a=0.002, r=0.05)


def bell(freq, d=2.2):
    t = tvec(d)
    parts = [(1, 1.0, 2.2), (2.76, 0.45, 3.5), (5.4, 0.22, 5.0), (8.93, 0.1, 7.0)]
    s = sum(a * np.sin(2 * np.pi * freq * m * t) * np.exp(-t * k) for m, a, k in parts)
    return s * env_adsr(d, a=0.002, r=0.3)


def kick(d=0.45):
    t = tvec(d)
    f = 45 + 85 * np.exp(-t * 28)
    ph = 2 * np.pi * np.cumsum(f) / SR
    s = np.sin(ph) * np.exp(-t * 7.5)
    s[:120] += rng.standard_normal(120) * 0.15 * np.linspace(1, 0, 120)
    return s


def clap(d=0.25):
    n = rng.standard_normal(int(d * SR))
    n = fft_filter(n, lo=900, hi=6000)
    t = tvec(d)
    e = np.exp(-t * 22)
    for off in (0.0, 0.011, 0.022):  # three quick bursts
        i = int(off * SR)
        e[i:i + 300] += 0.6 * np.exp(-np.arange(300) / 60)[: len(e[i:i + 300])]
    return n * e * 0.6


def hat(d=0.06):
    n = fft_filter(rng.standard_normal(int(d * SR)), lo=7000)
    return n * np.exp(-tvec(d) * 70)


def sub(freq, d):
    t = tvec(d)
    return (np.sin(2 * np.pi * freq * t) + 0.25 * np.sin(2 * np.pi * freq * 2 * t)) * env_adsr(d, a=0.01, r=0.08)


# ---------------------------------------------------------------------- sfx
def whoosh(d=1.0, f0=300, f1=5000, rev=False):
    n = rng.standard_normal(int(d * SR))
    y = one_pole_sweep(n, f0, f1) if not rev else one_pole_sweep(n, f1, f0)
    t = np.linspace(0, 1, len(y))
    e = np.sin(np.pi * t) ** 1.6 if not rev else np.sin(np.pi * t) ** 2.4
    y = y * e
    return y / (np.abs(y).max() + 1e-9)


def riser(d=1.2):
    return whoosh(d, 200, 9000) * np.linspace(0.2, 1, int(d * SR))


def impact(d=2.0):
    t = tvec(d)
    boom = np.sin(2 * np.pi * (38 + 40 * np.exp(-t * 12)) * t) * np.exp(-t * 2.4)
    noise = fft_filter(rng.standard_normal(len(t)), hi=2500) * np.exp(-t * 18) * 0.5
    return boom + noise


def ui_click():
    t = tvec(0.03)
    s = np.sin(2 * np.pi * 2300 * t) * np.exp(-t * 260) + 0.4 * np.sin(2 * np.pi * 1100 * t) * np.exp(-t * 180)
    return s * 0.9


def shutter():
    def burst(d, lo, hi, k):
        return fft_filter(rng.standard_normal(int(d * SR)), lo=lo, hi=hi) * np.exp(-tvec(d) * k)
    a = burst(0.05, 1500, 9000, 120) + 0.6 * np.sin(2 * np.pi * 180 * tvec(0.05)) * np.exp(-tvec(0.05) * 90)
    b = burst(0.07, 1200, 7000, 90)
    out = np.zeros(int(0.16 * SR))
    out[: len(a)] += a
    i = int(0.075 * SR)
    out[i:i + len(b)] += b * 0.8
    return out


def shimmer(d=1.6, base=1318.5):
    s = sum(bell(base * m, d) * a for m, a in ((1, 0.5), (1.5, 0.35), (2, 0.25), (3, 0.12)))
    return s


# ------------------------------------------------------------- the timeline
# 120 BPM: one beat = 0.5 s, so every scene change (15, 23, 30, 39, 46 s) is on a beat.
# Bars (4 beats = 2 s) start on odd seconds: 1, 3, 5 … 15 (the drop), … 55, 57.
NOTE = lambda n: 440.0 * 2 ** ((n - 69) / 12)  # MIDI → Hz
BEAT = 0.5
CHORDS = {
    "Am": [57, 60, 64, 69], "F": [53, 57, 60, 65], "C": [52, 55, 60, 64], "G": [55, 59, 62, 67], "Cadd9": [48, 55, 62, 64, 67],
}
ROOTS = {"Am": 45, "F": 41, "C": 48, "G": 43, "Cadd9": 36}


def kick_punch(d=0.42):
    t = tvec(d)
    f = 48 + 110 * np.exp(-t * 32)
    s = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 6.5)
    s = np.tanh(s * 2.2) / np.tanh(2.2)
    click = fft_filter(rng.standard_normal(len(t)), lo=2500) * np.exp(-t * 400) * 0.35
    return s + click


def snare(d=0.22):
    t = tvec(d)
    body = np.sin(2 * np.pi * 190 * t) * np.exp(-t * 30) * 0.6
    n = fft_filter(rng.standard_normal(len(t)), lo=1200, hi=9000) * np.exp(-t * 20)
    return body + n


def open_hat(d=0.22):
    return fft_filter(rng.standard_normal(int(d * SR)), lo=7500) * np.exp(-tvec(d) * 16)


def crash(d=1.8):
    return fft_filter(rng.standard_normal(int(d * SR)), lo=5000) * np.exp(-tvec(d) * 2.6)


def bass_note(freq, d):
    t = tvec(d)
    s = np.sin(2 * np.pi * freq * t) + 0.45 * np.sin(2 * np.pi * freq * 2 * t + 0.4) + 0.2 * np.sin(2 * np.pi * freq * 3 * t)
    return np.tanh(s * 1.6) * env_adsr(d, a=0.004, r=0.05)


def stab(freqs, d=0.32):
    t = tvec(d)
    out = sum(osc_saw(f, d, harmonics=9, detune=dt) for f in freqs for dt in (-0.004, 0.004))
    return out / (2 * len(freqs)) * np.exp(-t * 7) * env_adsr(d, a=0.003, r=0.06)


music = (np.zeros(N), np.zeros(N))
drums = (np.zeros(N), np.zeros(N))


def sidechain(at, depth=0.6, rel=0.18):
    i = int(at * SR)
    n = int(0.36 * SR)
    g = 1 - depth * np.exp(-np.arange(n) / (rel * SR))
    j = min(N, i + n)
    duck[i:j] = np.minimum(duck[i:j], g[: j - i])


# --- 0–5 s: low drone, muffled heartbeat kick from bar 1, riser into the story.
drone = (np.sin(2 * np.pi * 55 * tvec(5.6)) + 0.4 * np.sin(2 * np.pi * 110 * tvec(5.6))) * env_adsr(5.6, a=0.6, r=1.0) * 0.2
add(drone, 0.0, bus=music)
for k in range(8):
    at = 1.0 + k * BEAT
    add(fft_filter(kick_punch(), hi=180), at, gain=0.55 * (0.6 + 0.4 * k / 7), bus=drums)
add(riser(1.2), 3.8, gain=0.12, bus=drums)

# --- chord plan. The story moves 4 s per chord; from the drop the song travels through
# sections so it never restarts when a scene changes:
#   A 15–25 groove (Am F C G) · B 25–34 new progression + bell motif · breakdown 34–40
#   (receipt: drums out, plucks, build) · C 40–50.6 drop with a lead hook.
CHORDS.update({"Em": [52, 55, 59, 64], "Dm": [50, 53, 57, 62]})
ROOTS.update({"Em": 40, "Dm": 38})
plan = [("Am", 5.0, 4.0, "S"), ("F", 9.0, 4.0, "S"), ("G", 13.0, 2.0, "S")]


def section(names, a, b, tag, step=2.0):
    t, k = a, 0
    while t < b - 1e-6:
        plan.append((names[k % len(names)], t, min(step, b - t), tag))
        t += step
        k += 1


section(["Am", "F", "C", "G"], 15, 25, "A")
section(["F", "G", "Em", "Am", "Dm", "Em", "F", "G"], 25, D0, "B")
section(["Am", "F"], D0, C0, "D", (C0 - D0) / 2)
section(["Am", "F", "C", "G"], C0, 50.6, "C")
PAD = {"S": (0.5, 1.0), "A": (0.3, 1.3), "B": (0.3, 1.1), "D": (0.46, 0.7), "C": (0.32, 1.5)}
for name, start, d, tag in plan:
    g, br = PAD[tag]
    add(pad_chord([NOTE(n) for n in CHORDS[name]], d + 0.8, bright=br), start, gain=g, bus=music)

# --- 5–15 s: half-time groove (kick on 1 and 3, snap on 3, soft hats).
t = 5.0
while t < 14.0 - 1e-6:
    b = round((t - 1.0) / BEAT) % 4
    if b in (0, 2):
        add(kick_punch(), t, gain=0.7, bus=drums); sidechain(t, 0.45)
    if b == 2:
        add(clap(), t, gain=0.3, bus=drums)
    add(hat(), t + BEAT / 2, gain=0.1, pan=0.3, bus=drums)
    t += BEAT
for i in range(16):  # snare roll building into the drop
    add(snare(0.12), 14.0 + i / 16, gain=0.12 + 0.3 * i / 15, pan=0.1, bus=drums)
add(riser(2.0), 13.0, gain=0.22, bus=drums)

# --- arpeggios: a different figure per section.
ARP = {  # (step, pattern over chord tones, gain)
    "S": (BEAT / 2, [0, 2, 1, 3, 4, 3, 2, 1], 0.13),
    "A": (BEAT / 4, [0, 2, 1, 3, 4, 3, 2, 1], 0.085),
    "B": (BEAT / 2, [0, 1, 2, 4, 2, 1], 0.08),
    "D": (BEAT / 2, [4, 2, 3, 1], 0.12),
    "C": (BEAT / 4, [0, 4, 2, 4, 1, 4, 3, 4], 0.075),
}
arp_bus = (np.zeros(N), np.zeros(N))
for name, start, d, tag in plan:
    step, pat, g = ARP[tag]
    notes = CHORDS[name] + [CHORDS[name][1] + 12]
    tt, k = max(start, 9.5), 0
    while tt < start + d - 1e-6 and tt < 50.6:
        n = notes[pat[k % len(pat)]] + 12
        add(pluck(NOTE(n), 0.3 if tag != "D" else 0.6), tt, gain=g, pan=0.3 if k % 2 else -0.3, bus=arp_bus)
        tt += step
        k += 1
d3 = int(BEAT * 0.75 * SR)
for s_ in range(1, 4):  # dotted-8th ping-pong echo
    g = 0.35 ** s_
    a, b = (1, 0) if s_ % 2 else (0, 1)
    music[a][d3 * s_:] += g * arp_bus[0][: N - d3 * s_]
    music[b][d3 * s_:] += g * arp_bus[1][: N - d3 * s_]
music[0][:] += arp_bus[0]
music[1][:] += arp_bus[1]


def tom(f0=140, d=0.3):
    t = tvec(d)
    return np.sin(2 * np.pi * np.cumsum(f0 * (1 + 0.6 * np.exp(-t * 20))) / SR) * np.exp(-t * 9)


def beat_of(t):
    return round((t - 1.0) / BEAT) % 4


# --- drums by section.
add(crash(2.2), 15.0, gain=0.2, bus=drums)
t = 15.0
while t < 50.5 - 1e-6:
    b = beat_of(t)
    if 15 <= t < 25:  # A: four-on-the-floor, claps, 16th hats; open hats join at 20
        if not (24.5 <= t < 25):
            add(kick_punch(), t, gain=0.95, bus=drums); sidechain(t)
            if b in (1, 3):
                add(clap(), t, gain=0.7, bus=drums)
        for q in range(4):
            add(hat(0.05), t + q * BEAT / 4, gain=(0.24, 0.09, 0.16, 0.1)[q], pan=(-0.25, 0.3, -0.1, 0.35)[q], bus=drums)
        if t >= 20:
            add(open_hat(), t + BEAT / 2, gain=0.14, pan=0.2, bus=drums)
    elif 25 <= t < D0:  # B: snare backbeat, 8th hats, an extra kick before each bar
        add(kick_punch(), t, gain=0.9, bus=drums); sidechain(t, 0.5)
        if b == 3:
            add(kick_punch(), t + 0.75 * BEAT, gain=0.55, bus=drums)
        if b in (1, 3):
            add(snare(), t, gain=0.42, bus=drums); add(clap(), t, gain=0.25, bus=drums)
        for q in (0, 2):
            add(hat(0.07), t + q * BEAT / 4, gain=0.17 if q else 0.1, pan=0.25, bus=drums)
        add(fft_filter(rng.standard_normal(int(0.05 * SR)), lo=5000) * np.exp(-tvec(0.05) * 60), t + 0.75 * BEAT, gain=0.07, pan=-0.3, bus=drums)
    elif D0 <= t < C0:  # breakdown: drums out; a muffled heartbeat for its last 3 s
        if t >= C0 - 3 and b in (0, 2):
            add(fft_filter(kick_punch(), hi=200), t, gain=0.6, bus=drums)
    else:  # C: the drop, everything plus 16th hats and open hats
        add(kick_punch(), t, gain=1.0, bus=drums); sidechain(t, 0.65)
        if b in (1, 3):
            add(clap(), t, gain=0.72, bus=drums); add(snare(0.18), t, gain=0.22, bus=drums)
        for q in range(4):
            add(hat(0.05), t + q * BEAT / 4, gain=(0.22, 0.1, 0.18, 0.12)[q], pan=(-0.25, 0.3, -0.1, 0.35)[q], bus=drums)
        add(open_hat(), t + BEAT / 2, gain=0.16, pan=0.2, bus=drums)
    t += BEAT
for i, f0 in enumerate((220, 190, 160, 130)):  # tom fill into section B
    add(tom(f0), 24.5 + i * BEAT / 4, gain=0.5, pan=-0.3 + 0.2 * i, bus=drums)
add(crash(2.0), 25.0, gain=0.16, bus=drums)
for i in range(24):  # snare build out of the breakdown
    at = C0 - 1.5 + 1.5 * (1 - (1 - i / 24) ** 1.7)
    add(snare(0.1), at, gain=0.08 + 0.3 * i / 23, bus=drums)
add(riser(2.6), C0 - 2.6, gain=0.24, bus=drums)
add(crash(2.4), C0, gain=0.24, bus=drums)
add(crash(1.8), UP, gain=0.15, pan=-0.2, bus=drums)

# --- bass by section.
for name, start, d, tag in plan:
    if tag == "S":
        continue
    root = NOTE(ROOTS[name] - 12 if ROOTS[name] > 44 else ROOTS[name])
    if tag == "D":
        add(sub(root, d), start, gain=0.4, bus=music)
        continue
    tt = start
    while tt < start + d - 1e-6:
        if tag == "A":
            add(bass_note(root, BEAT / 2 * 0.85), tt + BEAT / 2, gain=0.36, bus=music)  # off-beat
        elif tag == "B":
            for h in (0, 1):  # rolling 8ths, octave jump on the "and"
                add(bass_note(root * (2 if h else 1), BEAT / 2 * 0.8), tt + h * BEAT / 2, gain=0.3, bus=music)
        else:
            add(bass_note(root, BEAT / 2 * 0.85), tt + BEAT / 2, gain=0.38, bus=music)
            add(bass_note(root * 2, BEAT / 4 * 0.8), tt + 0.75 * BEAT, gain=0.2, bus=music)
        tt += BEAT
    if tag in ("A", "C") and (tag == "C" or start >= 20):  # stabs on the "and" of 2 and 4
        freqs = [NOTE(n) for n in CHORDS[name]]
        for off in (0.75, 1.75):
            if start + off < min(start + d, 50.5):
                add(stab(freqs), start + off, gain=0.36, pan=-0.15 if off < 1 else 0.15, bus=music)

# --- melodies: a bell call in B, the lead hook in the drop (octave higher from 46 s).
for name, start, d, tag in plan:
    if tag != "B":
        continue
    top = CHORDS[name][-1] + 12
    for dt, n in ((0.0, top), (0.75, top + 3 if name in ("Am", "Dm", "Em") else top + 4), (1.5, top - 5)):
        if dt < d:
            add(bell(NOTE(n), 1.4), start + dt, gain=0.08, pan=(-0.25, 0.25, 0)[int(dt / 0.75)], bus=music)


def lead(freq, d):
    t = tvec(d)
    vib = 1 + 0.004 * np.sin(2 * np.pi * 5.5 * t) * np.clip(t * 4, 0, 1)
    ph = 2 * np.pi * np.cumsum(freq * vib) / SR
    s = sum(np.sin(ph * k) / k * (0.7 ** k) for k in range(1, 8))
    return s * env_adsr(d, a=0.01, r=0.12)


HOOK = {  # eighth notes per bar (None = rest), MIDI
    "Am": [76, None, 74, 76, 79, None, 76, 74],
    "F": [72, None, 72, 74, 76, None, 74, 72],
    "C": [72, 74, 76, None, 79, None, 81, 79],
    "G": [74, None, 71, 74, 79, None, 76, None],
}
for name, start, d, tag in plan:
    if tag != "C":
        continue
    up = 12 if start >= UP else 0
    for i, n in enumerate(HOOK[name]):
        at = start + i * BEAT / 2
        if n is None or at >= min(start + d, 50.4):
            continue
        ln = BEAT / 2 * 0.9
        add(lead(NOTE(n), ln), at, gain=0.11, pan=-0.1, bus=music)
        if up:
            add(lead(NOTE(n + up), ln), at, gain=0.05, pan=0.2, bus=music)

# --- 50.5–53 s: the phone's 360° turn — drums drop out, roll + riser into the logo.
for i in range(24):
    at = 51.0 + 2.0 * (1 - (1 - i / 24) ** 1.6)  # accelerating
    add(snare(0.1), at, gain=0.08 + 0.3 * i / 23, bus=drums)
add(riser(2.4), 50.6, gain=0.26, bus=drums)
add(pad_chord([NOTE(n) for n in CHORDS["G"]], 2.8, bright=1.6), 50.5, gain=0.4, bus=music)

# --- 53 s: logo lands — big hit, C major; light groove until the flip.
add(crash(2.6), 53.0, gain=0.24, bus=drums)
add(pad_chord([NOTE(n) for n in CHORDS["Cadd9"]], 5.0, bright=1.5), 53.0, gain=0.6, bus=music)
add(stab([NOTE(n) for n in CHORDS["Cadd9"]], 0.6), 53.0, gain=0.5, bus=music)
t = 53.0
while t < 54.0 - 1e-6:
    add(kick_punch(), t, gain=0.85, bus=drums); sidechain(t)
    add(bass_note(NOTE(36), BEAT / 2 * 0.85), t + BEAT / 2, gain=0.34, bus=music)
    add(hat(0.05), t + BEAT / 2, gain=0.12, bus=drums)
    t += BEAT
# --- 55 s: favicon lands — final hit and a bell motif, then ring-out.
add(stab([NOTE(n) for n in CHORDS["Cadd9"]], 0.8), 55.0, gain=0.5, bus=music)
add(fft_filter(kick_punch(0.6), hi=400), 55.0, gain=0.9, bus=drums)
for k, (n, dt) in enumerate([(76, 0.0), (79, 0.25), (84, 0.5), (83, 1.0), (79, 1.5)]):
    add(bell(NOTE(n), 2.6), 55.0 + dt, gain=0.15, pan=(-0.3, 0.3)[k % 2], bus=music)
add(pad_chord([NOTE(n) for n in CHORDS["Cadd9"]], 5.0, bright=1.0), 55.0, gain=0.45, bus=music)

# --------------------------------------------------------------------- SFX
sfx = (np.zeros(N), np.zeros(N))
tl = json.load(open(os.path.join(ROOT, "v7" if V7 else "src", "timeline.json")))
for s in tl["segments"]:
    if s["clip"] == "home":
        continue
    meta = json.load(open(os.path.join(ROOT, "build", "footage", s["clip"], "meta.json")))
    for e in meta["events"]:
        ct = e["t"]
        if not (s["ca"] <= ct <= s["cb"]):
            continue
        at = s["a"] + (ct - s["ca"]) * (s["b"] - s["a"]) / (s["cb"] - s["ca"])
        if e["type"] == "tap":
            add(ui_click(), at, gain=0.32, pan=(e["x"] / 393 - 0.5) * 0.6, bus=sfx)
        if V7 and e["type"] == "type":  # soft key ticks while a field is typed
            for q in range(e["text"]):
                add(fft_filter(rng.standard_normal(int(0.012 * SR)), lo=3000) * np.exp(-tvec(0.012) * 300), at + q * 0.085 * (s["b"] - s["a"]) / (s["cb"] - s["ca"]), gain=0.05, pan=0.1, bus=sfx)
        if e["type"] == "mark" and e["label"] == "shutter":
            add(shutter(), at, gain=0.65, bus=sfx)

# Scene 1 word hits, story transitions, the logo, phone moves, the ending.
for at in (0.5, 1.0, 1.5, 2.0):
    add(impact(0.9) * 0.5 + np.pad(ui_click(), (0, int(0.9 * SR) - len(ui_click()))), at, gain=0.26, bus=sfx)
add(whoosh(0.7, 500, 6000, rev=True), 2.7, gain=0.22, pan=-0.2, bus=sfx)
add(impact(2.2), 3.45, gain=0.4, bus=sfx)
add(whoosh(0.8), 4.4, gain=0.2, pan=0.2, bus=sfx)
add(shimmer(1.8, 880), 5.2, gain=0.1, bus=sfx)
add(whoosh(1.1, 2000, 9000), 6.75, gain=0.16, pan=-0.3, bus=sfx)          # letters dissolve
add(riser(1.4), 7.95, gain=0.18, bus=sfx)                                 # convergence
add(impact(2.5), 9.35, gain=0.45, bus=sfx)                                # merge
add(shimmer(2.2), 10.05, gain=0.2, bus=sfx)                               # official logo
for k in range(4):
    add(ui_click(), 10.95 + k * 0.32, gain=0.18, pan=-0.2 + k * 0.13, bus=sfx)
add(whoosh(2.0, 120, 3500), 14.3, gain=0.4, bus=sfx)                      # phone enters
def tick(f=3200, d=0.03):
    t = tvec(d)
    return np.sin(2 * np.pi * f * t) * np.exp(-t * 240)


def zap_down(d=0.5, f0=1400, f1=90):  # pitch falls like a tape stop
    t = tvec(d)
    f = f1 + (f0 - f1) * np.exp(-t * 7)
    s = np.sin(2 * np.pi * np.cumsum(f) / SR) + 0.3 * fft_filter(rng.standard_normal(len(t)), lo=800, hi=4000)
    return s * env_adsr(d, a=0.005, r=0.1) * np.exp(-t * 2)


def flash_pop(d=0.5):
    t = tvec(d)
    n = fft_filter(rng.standard_normal(len(t)), lo=2500) * np.exp(-t * 30)
    ping = np.sin(2 * np.pi * 2900 * t) * np.exp(-t * 14) * 0.4
    return n + ping


def stutter(d=0.3, n=6):  # chopped noise, glitch
    out = np.zeros(int(d * SR))
    seg_ = int(d * SR / n)
    for k in range(n):
        if k % 2 == 0:
            out[k * seg_:(k + 1) * seg_] = fft_filter(rng.standard_normal(seg_), lo=600, hi=8000) * (0.5 + 0.5 * k / n)
    return out


def ding(f):
    return bell(f, 1.2) + 0.5 * bell(f * 1.5, 1.2)


if not V7:
    # Scene joins: each one sounds different, like the move it goes with.
    add(whoosh(0.6, 600, 9000), 19.7, gain=0.26, pan=-0.3, bus=sfx)                   # 20 spin
    add(tick(2600), 20.0, gain=0.15, bus=sfx)
    add(fft_filter(whoosh(0.8, 300, 2500), hi=3000), 24.6, gain=0.22, pan=0.15, bus=sfx)   # 25 soft glide
    add(pluck(1318.5, 0.5), 25.0, gain=0.07, bus=sfx)
    add(fft_filter(whoosh(0.35, 1500, 6000), lo=900), 29.72, gain=0.24, pan=-0.6, bus=sfx)   # 30 slide out…
    add(fft_filter(whoosh(0.35, 6000, 1500), lo=900), 30.0, gain=0.24, pan=0.6, bus=sfx)     # …and in
    add(whoosh(0.6, 250, 6000), 33.7, gain=0.24, bus=sfx)                              # 34 phone rises out and back
    add(impact(1.2) * 0.45, 34.0, gain=0.26, bus=sfx)
    add(fft_filter(rng.standard_normal(int(0.9 * SR)), lo=1500, hi=7000) * env_adsr(0.9, a=0.2, r=0.4) * 0.5, 34.2, gain=0.12, pan=-0.2, bus=sfx)  # paper rustle
    for i in range(4):                                                                  # each receipt lands in the phone
        add(whoosh(0.35, 800, 5000), 35.45 + i * 0.25, gain=0.09, pan=(-0.4, 0.4, -0.3, 0.3)[i], bus=sfx)
        add(tick((1568, 1760, 1976, 2349)[i], 0.05), 35.9 + i * 0.25, gain=0.16, pan=(-0.2, 0.2, -0.1, 0.1)[i], bus=sfx)
    add(stutter(0.28), 39.72, gain=0.18, pan=0.2, bus=sfx)                              # 40 flash
    add(flash_pop(), 40.0, gain=0.34, bus=sfx)
    add(zap_down(0.55), 45.72, gain=0.2, pan=0.25, bus=sfx)                             # 46 spin back
    add(tick(1800), 46.0, gain=0.16, bus=sfx)

    # Moments inside scenes.
    add(shimmer(1.0, 1568), 16.45, gain=0.08, bus=sfx)                                 # balance card rises
    add(whoosh(0.5, 900, 6000), 16.3, gain=0.1, bus=sfx)
    add(whoosh(0.45, 5000, 900), 17.3, gain=0.08, bus=sfx)                             # card settles back
    for i in range(4):                                                                  # account-type chips
        add(tick((1760, 1975, 2217, 2637)[i]), 21.0 + i * 0.25, gain=0.2, pan=-0.3 + 0.2 * i, bus=sfx)
    for k, f in enumerate((523.3, 784.0)):                                              # budget card: soft two-note bloop
        add(pluck(f, 0.35), 26.6 + k * 0.12, gain=0.18, bus=sfx)
    add(ding(1046.5), 30.5, gain=0.12, pan=-0.2, bus=sfx)                               # Netflix due in 5 days
    add(ding(1318.5), 31.0, gain=0.12, pan=0.2, bus=sfx)                                # TNB due in 6 days
    ct = 40.8                                                                           # refund counting up
    while ct < 42.6:
        add(tick(2400 + 900 * (ct - 40.8)), ct, gain=0.07, bus=sfx)
        ct += 0.045 + 0.07 * ((ct - 40.8) / 1.8) ** 2
    add(bell(NOTE(88), 1.4), 42.6, gain=0.14, bus=sfx); add(bell(NOTE(93), 1.6), 42.68, gain=0.12, bus=sfx)
    add(tick(1400), 48.15, gain=0.2, bus=sfx); add(shimmer(0.9, 1975), 48.2, gain=0.06, bus=sfx)   # PERSONAL → BUSINESS
else:
    # v7: every join is the same soft, filtered glide (the camera eases, nothing whips),
    # with one quiet pluck on the new scene; pitches climb through the tour.
    for k, at in enumerate((19.0, 23.5, 27.5, 31.0, 35.0, 39.0, 43.0, 47.0)):
        add(fft_filter(whoosh(0.9, 250, 3200), hi=3500), at - 0.55, gain=0.2, pan=(-0.25, 0.25)[k % 2], bus=sfx)
        add(pluck(NOTE((69, 72, 74, 76, 79, 81, 84, 86)[k]), 0.5), at + 0.02, gain=0.06, bus=sfx)
    add(tick(1760), 15.9, gain=0.12, pan=-0.3, bus=sfx); add(tick(2093), 16.0, gain=0.12, pan=0.3, bus=sfx)  # names
    add(riser(0.8) * 0.6 + fft_filter(whoosh(0.8, 200, 4000), hi=5000), 20.95, gain=0.22, bus=sfx)          # push in to the icon
    add(ui_click(), 21.8, gain=0.34, bus=sfx)                                                                 # tap RULL
    add(fft_filter(whoosh(0.6, 700, 6000), lo=500), 22.0, gain=0.16, bus=sfx); add(shimmer(1.2, 1568), 22.1, gain=0.12, bus=sfx)  # app opens
    add(fft_filter(whoosh(0.5, 4000, 600), lo=300), 25.4, gain=0.12, bus=sfx)                                 # light → dark
    for i in range(4):                                                                                          # account-type chips
        add(tick((1760, 1975, 2217, 2637)[i]), 31.6 + i * 0.22, gain=0.18, pan=-0.3 + 0.2 * i, bus=sfx)
    add(ding(1046.5), 36.4, gain=0.12, pan=-0.2, bus=sfx); add(ding(1318.5), 36.75, gain=0.12, pan=0.2, bus=sfx)  # reminders
    add(shimmer(0.8, 1975), 39.7, gain=0.08, bus=sfx)                                                         # receipt added
    ct = 43.5                                                                                                   # refund counting up
    while ct < 45.3:
        add(tick(2400 + 900 * (ct - 43.5)), ct, gain=0.07, bus=sfx)
        ct += 0.045 + 0.07 * ((ct - 43.5) / 1.8) ** 2
    add(bell(NOTE(88), 1.4), 45.3, gain=0.14, bus=sfx); add(bell(NOTE(93), 1.6), 45.38, gain=0.12, bus=sfx)
    add(tick(1400), 48.65, gain=0.2, bus=sfx); add(shimmer(0.9, 1975), 48.7, gain=0.06, bus=sfx)                # PERSONAL → BUSINESS
add(whoosh(2.4, 150, 6000), 50.6, gain=0.34, bus=sfx)                     # 360° turn
add(impact(3.0), 53.0, gain=0.5, bus=sfx)                                 # wordmark lands
add(shimmer(2.4), 53.02, gain=0.22, bus=sfx)
add(whoosh(0.8, 800, 7000), 54.2, gain=0.24, pan=0.2, bus=sfx)            # flip
add(impact(2.4) * 0.7, 55.0, gain=0.4, bus=sfx)                           # favicon lands
add(shimmer(2.6, 1760), 55.02, gain=0.18, bus=sfx)
add(whoosh(0.9, 400, 5000), 55.35, gain=0.18, pan=-0.3, bus=sfx)          # favicon slides left, RULL in


# ------------------------------------------------------------------ reverb & mix
def reverb(x, seconds=2.4, mix=0.25, seed=1):
    r = np.random.default_rng(seed)
    n = int(seconds * SR)
    ir = r.standard_normal(n) * np.exp(-np.arange(n) / (seconds / 6.9 * SR))
    ir = fft_filter(ir, hi=7000)
    ir /= np.sqrt((ir ** 2).sum())
    size = 1 << int(np.ceil(np.log2(len(x) + n)))
    y = np.fft.irfft(np.fft.rfft(x, size) * np.fft.rfft(ir, size), size)[: len(x)]
    return x * (1 - mix) + y * mix * 2.2


mL = reverb(music[0] * duck, 3.0, 0.32, 1)
mR = reverb(music[1] * duck, 3.0, 0.32, 2)
dL, dR = reverb(drums[0], 0.8, 0.08, 3), reverb(drums[1], 0.8, 0.08, 4)
sL, sR = reverb(sfx[0], 1.8, 0.2, 5), reverb(sfx[1], 1.8, 0.2, 6)
L = mL * 0.85 + dL * 0.95 + sL
R = mR * 0.85 + dR * 0.95 + sR

fade = np.ones(N)
fi, fo = int(0.25 * SR), int(0.6 * SR)
fade[:fi] = np.linspace(0, 1, fi)
fade[-fo:] = np.linspace(1, 0, fo) ** 1.5
L *= fade
R *= fade

# Gentle master: normalise loudness, soft-clip, peak at −1 dBFS.
mix = np.vstack([L, R])
rms = np.sqrt((mix ** 2).mean())
mix *= 10 ** (-17.5 / 20) / rms
mix = np.tanh(mix * 1.1) / np.tanh(1.1)
mix *= 10 ** (-1 / 20) / np.abs(mix).max()

out = os.path.join(ROOT, "build", "audio")
os.makedirs(out, exist_ok=True)
pcm = (mix.T * 32767).astype("<i2")
with wave.open(os.path.join(out, "rull_soundtrack_v7.wav" if V7 else "rull_soundtrack.wav"), "wb") as w:
    w.setnchannels(2)
    w.setsampwidth(2)
    w.setframerate(SR)
    w.writeframes(pcm.tobytes())
print(f"wrote {out}/rull_soundtrack{'_v7' if V7 else ''}.wav · {N / SR:.2f} s · RMS {20 * np.log10(np.sqrt((mix ** 2).mean())):.1f} dBFS")

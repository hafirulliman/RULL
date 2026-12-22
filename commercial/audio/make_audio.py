#!/usr/bin/env python3
"""RULL commercial soundtrack: an original score synthesised from scratch (no samples,
no third-party music), plus sound effects placed on the video's timeline.

Minimal premium electronic, 96 BPM, A minor → C major. Taps, the camera shutter and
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
NOTE = lambda n: 440.0 * 2 ** ((n - 69) / 12)  # MIDI → Hz
CHORDS = {
    "Am": [57, 60, 64, 69], "F": [53, 57, 60, 65], "C": [48, 55, 60, 64], "G": [55, 59, 62, 67], "Cadd9": [48, 55, 62, 64, 67],
}
ROOTS = {"Am": 45, "F": 41, "C": 36, "G": 43, "Cadd9": 36}
BEAT = 60 / 96

music = (np.zeros(N), np.zeros(N))

# 0–5 s: a low A drone with air.
drone = (np.sin(2 * np.pi * 55 * tvec(5.6)) + 0.4 * np.sin(2 * np.pi * 110 * tvec(5.6))) * env_adsr(5.6, a=0.6, r=1.2) * 0.2
add(drone, 0.0, bus=music)
add(fft_filter(rng.standard_normal(int(5.2 * SR)), lo=2000, hi=9000) * np.linspace(0, 1, int(5.2 * SR)) ** 2 * 0.05, 0.0, bus=music)

# Chords: Am F (story) → Am F C G ×2 (app) → Cadd9 (close).
plan = [("Am", 5.0, 5.0), ("F", 10.0, 5.0)]
t = 15.0
for name in ["Am", "F", "C", "G", "Am", "F", "C", "G"]:
    plan.append((name, t, 5.0))
    t += 5.0
plan[-1] = ("G", 50.0, 3.75)
plan.append(("Cadd9", 53.7, 6.3))
for name, start, d in plan:
    freqs = [NOTE(n + 12) for n in CHORDS[name]]
    add(pad_chord(freqs, d + 1.2, bright=1.4 if start >= 15 else 0.9), start, gain=(0.8 if start < 15 else 0.55) if start < 53 else 0.9, bus=music)

# Arpeggio plucks (8ths) from the logo merge, with a ping-pong echo.
arp_bus = (np.zeros(N), np.zeros(N))
for name, start, d in plan:
    if start < 9.35 and name == "Am":
        start2 = 9.375
    else:
        start2 = start
    if name == "Cadd9":
        continue
    notes = CHORDS[name] + [CHORDS[name][1] + 12]
    k = 0
    tt = max(start2, 9.375)
    while tt < start + d - 0.01 and tt < 52.6:
        n = notes[[0, 2, 1, 3, 4, 3, 2, 1][k % 8]] + 12
        add(pluck(NOTE(n)), tt, gain=0.16 if tt < 15 else 0.2, pan=0.25 if k % 2 else -0.25, bus=arp_bus)
        tt += BEAT / 2
        k += 1
d3 = int(BEAT * 0.75 * SR)
for s in range(1, 4):  # dotted-8th echoes, alternating sides, decaying
    g = 0.38 ** s
    src_l, src_r = arp_bus
    if s % 2:
        music[1][d3 * s:] += g * src_l[: N - d3 * s]
        music[0][d3 * s:] += g * src_r[: N - d3 * s]
    else:
        music[0][d3 * s:] += g * src_l[: N - d3 * s]
        music[1][d3 * s:] += g * src_r[: N - d3 * s]
music[0][:] += arp_bus[0]
music[1][:] += arp_bus[1]

# Groove 15–52.2 s: kick on beats, clap on 2 & 4, hats on 8ths, sub bass in 8ths.
drums = (np.zeros(N), np.zeros(N))
beat_t = 15.0
b = 0
while beat_t < 52.2:
    add(kick(), beat_t, gain=0.9, bus=drums)
    i = int(beat_t * SR)
    dk = np.ones(int(0.32 * SR))
    dk[: int(0.32 * SR)] = 1 - 0.55 * np.exp(-np.arange(int(0.32 * SR)) / (0.07 * SR))
    duck[i:i + len(dk)] = np.minimum(duck[i:i + len(dk)], dk[: max(0, min(len(dk), N - i))])
    if b % 4 in (1, 3) and beat_t >= 16.25:
        add(clap(), beat_t, gain=0.42, bus=drums)
    for h in (0.0, 0.5):
        if beat_t >= 15.6 or h:
            add(hat(), beat_t + h * BEAT, gain=0.18 if h else 0.1, pan=0.35 if h else -0.2, bus=drums)
    beat_t += BEAT
    b += 1
for name, start, d in plan:
    if start < 15 or name == "Cadd9":
        continue
    tt = start
    while tt < min(start + d, 52.2) - 0.01:
        add(sub(NOTE(ROOTS[name]), BEAT / 2 * 0.9), tt, gain=0.42, bus=music)
        tt += BEAT / 2
# Build into the reports scene: an extra high hat layer 46–52 s and a riser into the ending.
tt = 46.0
while tt < 52.0:
    add(hat(0.04), tt + BEAT / 4, gain=0.07, pan=0.5, bus=drums)
    tt += BEAT / 2
add(riser(1.5), 52.2, gain=0.22, bus=drums)

# Ending: bell motif over Cadd9.
for k, (n, dt) in enumerate([(76, 0.0), (79, 0.47), (84, 0.94), (83, 1.88), (79, 2.35)]):
    add(bell(NOTE(n), 3.0), 54.0 + dt, gain=0.16, pan=(-0.3, 0.3)[k % 2], bus=music)

# --------------------------------------------------------------------- SFX
sfx = (np.zeros(N), np.zeros(N))
tl = json.load(open(os.path.join(ROOT, "src", "timeline.json")))
for s in tl["segments"]:
    meta = json.load(open(os.path.join(ROOT, "build", "footage", s["clip"], "meta.json")))
    for e in meta["events"]:
        ct = e["t"]
        if not (s["ca"] <= ct <= s["cb"]):
            continue
        at = s["a"] + (ct - s["ca"]) * (s["b"] - s["a"]) / (s["cb"] - s["ca"])
        if e["type"] == "tap":
            add(ui_click(), at, gain=0.32, pan=(e["x"] / 393 - 0.5) * 0.6, bus=sfx)
        if e["type"] == "mark" and e["label"] == "shutter":
            add(shutter(), at, gain=0.65, bus=sfx)

# Scene 1 word hits, story transitions, the logo, phone moves, the ending.
for at in (0.55, 1.2, 1.85):
    add(impact(0.9) * 0.5 + np.pad(ui_click(), (0, int(0.9 * SR) - len(ui_click()))), at, gain=0.26, bus=sfx)
add(whoosh(0.7, 500, 6000, rev=True), 2.7, gain=0.22, pan=-0.2, bus=sfx)
add(impact(2.2), 3.45, gain=0.4, bus=sfx)
add(whoosh(0.8), 4.4, gain=0.2, pan=0.2, bus=sfx)
add(shimmer(1.8, 880), 5.2, gain=0.12, bus=sfx)
add(whoosh(1.1, 2000, 9000), 6.75, gain=0.16, pan=-0.3, bus=sfx)          # letters dissolve
add(riser(1.4), 7.95, gain=0.2, bus=sfx)                                  # convergence
add(impact(2.5), 9.35, gain=0.5, bus=sfx)                                 # merge
add(shimmer(2.2), 10.05, gain=0.2, bus=sfx)                               # official logo
add(impact(2.0) * 0.6, 10.05, gain=0.35, bus=sfx)
for k in range(4):
    add(ui_click(), 10.95 + k * 0.32, gain=0.18, pan=-0.2 + k * 0.13, bus=sfx)
add(whoosh(2.0, 120, 3500), 14.3, gain=0.42, bus=sfx)                     # phone enters
for at in (22.6, 29.6, 38.6, 45.6):
    add(whoosh(1.1, 300, 4500), at, gain=0.2, pan=(-0.3 if int(at) % 2 else 0.3), bus=sfx)
add(whoosh(1.4, 4000, 200, rev=True), 52.15, gain=0.32, bus=sfx)          # phone leaves
add(impact(3.0), 53.7, gain=0.55, bus=sfx)
add(shimmer(2.6), 53.75, gain=0.24, bus=sfx)
for at in (55.1, 56.0, 57.0):
    add(impact(1.2) * 0.35, at, gain=0.3, bus=sfx)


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
dL, dR = reverb(drums[0], 0.9, 0.12, 3), reverb(drums[1], 0.9, 0.12, 4)
sL, sR = reverb(sfx[0], 1.8, 0.2, 5), reverb(sfx[1], 1.8, 0.2, 6)
L = mL * 0.85 + dL * 0.75 + sL
R = mR * 0.85 + dR * 0.75 + sR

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
with wave.open(os.path.join(out, "rull_soundtrack.wav"), "wb") as w:
    w.setnchannels(2)
    w.setsampwidth(2)
    w.setframerate(SR)
    w.writeframes(pcm.tobytes())
print(f"wrote {out}/rull_soundtrack.wav · {N / SR:.2f} s · RMS {20 * np.log10(np.sqrt((mix ** 2).mean())):.1f} dBFS")

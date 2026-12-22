#!/bin/bash
# Turns each recorded clip (build/footage/<clip>/ frames + meta.json) into a reusable
# 30 fps MP4 at real-time speed in assets/footage/, keeping the tap/mark log beside it.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p assets/footage
for c in dashboard accounts budgets recurring library tax switch; do
  python3 - "$c" <<'PY'
import json, sys
c = sys.argv[1]
fr = json.load(open(f"build/footage/{c}/meta.json"))["frames"]
with open(f"build/footage/{c}/concat.txt", "w") as f:
    for a, b in zip(fr, fr[1:]):
        f.write(f"file '{a['file']}'\nduration {max(0.001, b['t'] - a['t']):.4f}\n")
    f.write(f"file '{fr[-1]['file']}'\nduration 0.1\nfile '{fr[-1]['file']}'\n")
PY
  # Recorded frames are 393 px wide; H.264 needs an even width, so drop 1 px column.
  ffmpeg -v error -y -f concat -safe 0 -i "build/footage/$c/concat.txt" \
    -vf "crop=392:852:0:0,fps=30,format=yuv420p" -c:v libx264 -crf 14 -preset slow \
    -movflags +faststart "assets/footage/$c.mp4"
  cp "build/footage/$c/meta.json" "assets/footage/$c.meta.json"
done

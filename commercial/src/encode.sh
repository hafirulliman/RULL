#!/bin/bash
# Encodes build/frames + build/audio into RULL_COMMERCIAL_FINAL.mp4:
# 1080×1920, 30 fps, H.264 High (yuv420p, BT.709), AAC 48 kHz stereo at −14 LUFS, exactly 60.000 s.
set -euo pipefail
cd "$(dirname "$0")/.."
# V7=1 encodes the v7 cut: build/frames_v7 + rull_soundtrack_v7.wav → RULL_COMMERCIAL_V7.mp4
if [ "${V7:-}" = "1" ]; then FR=build/frames_v7; WAV=build/audio/rull_soundtrack_v7.wav; OUT=RULL_COMMERCIAL_V7.mp4
else FR=build/frames; WAV=build/audio/rull_soundtrack.wav; OUT=RULL_COMMERCIAL_FINAL.mp4; fi
# Pass 1: measure the soundtrack so pass 2 can apply one linear gain (no dynamic squashing).
M=$(ffmpeg -hide_banner -nostats -i "$WAV" \
  -af loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json -f null - 2>&1 | sed -n '/^{/,/^}/p')
get() { echo "$M" | python3 -c "import json,sys; print(json.load(sys.stdin)['$1'])"; }
LN="loudnorm=I=-14:TP=-1.5:LRA=11:linear=true:measured_I=$(get input_i):measured_TP=$(get input_tp):measured_LRA=$(get input_lra):measured_thresh=$(get input_thresh):offset=$(get target_offset)"
ffmpeg -y -v error -stats \
  -framerate 30 -start_number 0 -i "$FR/f%05d.jpg" \
  -i "$WAV" \
  -filter_complex "[0:v]scale=1080:1920:flags=lanczos,format=yuv420p,setsar=1[v];[1:a]${LN},aresample=48000,atrim=0:60,apad=whole_dur=60[a]" \
  -map "[v]" -map "[a]" \
  -c:v libx264 -profile:v high -level:v 4.1 -preset slow -crf 16 -pix_fmt yuv420p \
  -color_primaries bt709 -color_trc bt709 -colorspace bt709 -r 30 \
  -c:a aac -b:a 256k -ar 48000 -ac 2 \
  -t 60 -movflags +faststart \
  "$OUT"

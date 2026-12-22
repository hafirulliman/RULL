# RULL commercial · render report

## Final file: `RULL_COMMERCIAL_FINAL.mp4`

Checked with `ffprobe` and `ffmpeg ebur128` on the delivered file:

| Check | Required | Measured |
| --- | --- | --- |
| Duration | exactly 60 s | **60.000 s** (container, video and audio streams) |
| Frames | 1,800 | **1,800** |
| Resolution | 1080 × 1920 | **1080 × 1920**, SAR 1:1 |
| Aspect ratio | 9:16 | **9:16** |
| Frame rate | 30 fps constant | **30/1** (r and avg) |
| Video codec | H.264 | **H.264 High**, yuv420p, BT.709, CRF 16, `+faststart` |
| Audio | present | **AAC-LC 256 kb/s, 48 kHz stereo**, measured **−13.9 LUFS** integrated, peak −1.1 dBFS (two-pass linear loudness normalisation to −14 LUFS) |
| File size | – | 17.1 MB (≈ 2.3 Mb/s) |

A 26-frame contact sheet was pulled from the encoded file at every scene and join and reviewed by eye. Text placement, phone framing (no part of the phone cut off where it shouldn't be), the cards, the spotlight, the floating receipts, the counting number, the logo hand-off and the ending fade were all checked.

## How it was produced

1. **Isolated demo data.** `capture/demo-reset.sh` rebuilds a local-only demo user with `capture/demo-seed.sql`. Production was not used.
2. **Real app recording.**
   * The production build (`dist/`) is served by `capture/serve-app.cjs` on 127.0.0.1:4181.
   * `capture/capture.cjs` drives it with Playwright in an iPhone-sized Chromium.
   * It records seven clips through the Chrome DevTools screencast, about 40–57 fps, with every frame time-stamped.
   * `capture/retime.py` corrects the timestamps of late frames during scrolls, so scrolling eases smoothly.
3. **Receipts.** No camera, physical or virtual, is used in this version. Four generated demonstration receipts were uploaded through the app's own **Upload** button. Their merchant, total and date were typed in, and each was linked to its transaction with **Link existing**, as a user would. RULL has **no OCR or automatic reading**, and the video does not claim any.
4. **3D phone and compositing (`src/stage.html` + `src/stage.js`, Three.js r171).**
   * **Phone model:** a procedural dark-titanium model at real iPhone 15 Pro proportions (70.6 × 146.6 × 8.25 mm): rounded extruded frame, glass front and back, side buttons, and a camera plateau with three lenses.
   * **Lighting:** physically based materials, a studio environment map, and an orange rim light.
   * **Screen:** the recorded frames are mapped onto the screen as a live texture, plus the drawn status bar, tap circles and the bills spotlight.
   * **Extras:** cards cropped from recorded frames rise out of the screen; the four demonstration receipts float as 3D paper and fly into the phone.
   * **Animation:** keyframes all use `cubic-bezier(0.65, 0, 0.35, 1)`. Each app scene has its own shot, and each scene change its own join (spin, glide, slide, rise, flash), with a short CSS blur during the fast ones.
   * **Typography and logo:** HTML/CSS layers over the 3D canvas, in the same page.
   * **Rendering:** every frame is a pure function of its time (`renderFrame(n)`). Headless Chromium (SwiftShader WebGL) captured 1,800 frames one at a time (`src/render.cjs`, about 0.28 s per frame, 8.3 min). The result is deterministic, so no frames are dropped or duplicated.
   * **Not used:** Blender, Remotion and After Effects are not installed. Three.js, which the brief allows, was used instead.
5. **Footage timing** (`src/timeline.json`).
   * Each scene plays a stretch of its clip mapped onto its slot: dashboard 0.67× (while the card rises) then 1.17×, accounts 0.96×, budgets 0.89×, bills 1.25×, receipts 0.97×, tax 1.02×, business 0.87×.
   * Two frames (about 65 ms) are cut from the business switch, where the app briefly shows the business header with personal numbers while it swaps workspaces.
6. **Audio** (`audio/make_audio.py`, NumPy).
   * **Score:** an original 120 BPM electronic piece (A minor → C major), synthesised from scratch. It moves through sections instead of looping: story, groove A (dashboard and accounts), a new progression with a bell motif (budgets and bills), a breakdown (receipts), and a drop with a lead hook (tax and business), then the logo.
   * **Sound effects:** each scene join and in-scene moment has its own synthesised sound: whooshes, swipes, ticks, dings, a flash pop, paper rustle, impacts and shimmers.
   * **Sync:** every scene change lands on a beat. UI clicks are placed from the **logged tap times** of the recording, mapped through `timeline.json`.
7. **Encoding.** `src/encode.sh` runs ffmpeg 6.1 with libx264 and AAC, two-pass linear `loudnorm` to −14 LUFS, and a hard limit of `-t 60`.

## Rebuilding

```bash
cd commercial
npm install                       # three.js only
# with the local Supabase stack running and the app built (npm run build in the repo root):
node capture/serve-app.cjs &      # serves ../dist on :4181
bash capture/demo-reset.sh        # needs API_URL / SECRET_KEY of the LOCAL stack; refuses anything else
node capture/capture.cjs          # → build/footage/*
python3 audio/make_audio.py       # → build/audio/rull_soundtrack.wav
node src/render.cjs               # → build/frames/f00000–f01799.jpg
bash src/encode.sh                # → RULL_COMMERCIAL_FINAL.mp4
bash src/export-clips.sh          # optional: assets/footage/*.mp4
```

## Deviations from the brief, and limitations

* **No voice-over.** No text-to-speech engine is available in this environment, and the brief asks for one only "if available". The on-screen text carries the message, and the score leaves room for a voice-over to be added later.
* **Screen resolution of the footage.**
  * Headless Chromium's screencast sends 393 × 852 px frames (CSS pixels) even with a 2× device pixel ratio, and the phone screen is about 560 px wide in the frame. The app footage is therefore scaled up about 1.45×.
  * Everything is readable, but the finest text (for example the chart axis labels) is slightly softer than a native 2× capture would be.
  * Per-frame 2× screenshots would be sharper but only reach a few frames a second, which would make scrolling jerky. Smooth motion was chosen instead.
* **iPhone safe areas in the capture browser.** A desktop browser reports no notch or home-indicator areas. For the recording only, a small style gave the app the iPhone's insets: 54 pt top, 30 pt bottom, and toasts 66 pt down. The status bar and Dynamic Island are drawn on in compositing. **The app itself was not changed.**
* **The receipt step changes the local demo data.** The four demonstration receipts are uploaded and linked in the local demo database only. `demo-reset.sh` wipes and rebuilds the demo user.
* **"Savings" is not an expense.** In RULL, money moved to savings is a transfer between your own accounts, and transfers are never counted as income or expenses. The RM 1,000 a month goes to a *Savings* account and is not part of the RM 2,180.
* **Total balance vs bank balance.** The dashboard's *Total balance* is RM 25,640.50 (all four accounts). The Maybank account alone is RM 12,850.50, as the brief asked.
* **Workspace-switch flicker.** The app shows the business header with personal numbers for about 65 ms while it swaps workspaces. These two frames are cut from the video; the app itself still has this quirk.
* **Dark mode only.** The app has a light theme too. The commercial uses dark mode to match its black and orange art direction.
* **Tax.** The YA 2025 figure comes from the app's own engine (rule set checked against LHDN sources on 21 Dec 2026). The video labels it *"Estimated refund"*; the app shows its own estimate notice on screen. The footnotes were removed at the owner's request.
* **No changes to the application.** The only app change made during this work was a fix the owner asked for: the transaction and receipt dialogs no longer jump when they open (focus without scrolling). The only repository change outside `commercial/` is adding `commercial` to the app's lint ignore list (`.oxlintrc.json`), so the app's CI does not lint the video tooling. Nothing was deployed: the commercial is not part of the app build or the Vercel site.

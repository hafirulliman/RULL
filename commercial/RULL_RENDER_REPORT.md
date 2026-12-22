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
| Audio | present | **AAC-LC 256 kb/s, 48 kHz stereo**, measured **−13.9 LUFS** integrated, peak −2.1 dBFS (two-pass linear loudness normalisation to −14 LUFS) |
| File size | – | 16.5 MB (≈ 2.2 Mb/s) |

A 28-frame contact sheet was pulled from the encoded file every 1–3 seconds and reviewed by eye. Text placement, phone framing, footnotes, the logo hand-off and the ending fade were all checked.

## How it was produced

1. **Isolated demo data.** `capture/demo-reset.sh` rebuilds a local-only demo user with `capture/demo-seed.sql`. Production was not used.
2. **Real app recording.**
   * The production build (`dist/`) is served by `capture/serve-app.cjs` on 127.0.0.1:4181.
   * `capture/capture.cjs` drives it with Playwright in an iPhone-sized Chromium.
   * It records five clips through the Chrome DevTools screencast, about 40–52 fps, with every frame time-stamped.
3. **Virtual camera.** The receipt is captured by the app's real **Take photo** control. Instead of a physical camera, Playwright's file-chooser hook hands it `sample-mart-receipt.jpg`, a generated image of a sample receipt. This is the same input the iPhone camera fills in for a PWA. A physical camera was **not** used. RULL has **no OCR or automatic reading**: the merchant and the total were typed in, as a user would.
4. **3D phone and compositing (`src/stage.html` + `src/stage.js`, Three.js r171).**
   * **Phone model:** a procedural dark-titanium model at real iPhone 15 Pro proportions (70.6 × 146.6 × 8.25 mm): rounded extruded frame, glass front and back, side buttons, and a camera plateau with three lenses.
   * **Lighting:** physically based materials, a studio environment map, and an orange rim light.
   * **Screen:** the recorded frames are mapped onto the screen as a live texture, plus the drawn status bar, tap circles and the shutter flash.
   * **Animation:** keyframes all use `cubic-bezier(0.65, 0, 0.35, 1)`.
   * **Typography and logo:** HTML/CSS layers over the 3D canvas, in the same page.
   * **Rendering:** every frame is a pure function of its time (`renderFrame(n)`). Headless Chromium (SwiftShader WebGL) captured 1,800 frames one at a time (`src/render.cjs`, about 0.35 s per frame, 10.6 min). The result is deterministic, so no frames are dropped or duplicated.
   * **Not used:** Blender, Remotion and After Effects are not installed. Three.js, which the brief allows, was used instead.
5. **Footage timing** (`src/timeline.json`).
   * Each scene plays a stretch of its clip mapped onto its slot in the commercial: dashboard 1.01×, workspaces 1.02×, receipt 0.97×, tax 1.31×, reports 1.48×.
   * Joins between stretches cross-fade over 0.22 s. Nothing is cut out of the middle of an action.
6. **Audio** (`audio/make_audio.py`, NumPy).
   * **Score:** an original 96 BPM minimal electronic piece (A minor → C major), synthesised from scratch: pad, sub bass, plucked arpeggio with echo, and soft kick, clap and hats.
   * **Sound effects:** whooshes, risers, impacts, UI clicks, a camera shutter and a logo shimmer, also synthesised.
   * **Sync:** every UI click and the shutter is placed from the **logged tap times** of the recording, mapped through `timeline.json`, so each sound lands on its touch.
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
* **The receipt step changes the local demo data.** Saving the receipt and opening *Create transaction* uploads the sample image and opens a prefilled form in the local demo database. The form is not submitted. `demo-reset.sh` wipes and rebuilds the demo user before each capture.
* **"Savings" is not an expense.** In RULL, money moved to savings is a transfer between your own accounts, and transfers are never counted as income or expenses. The RM 1,000 a month goes to a *Savings* account and is not part of the RM 2,180.
* **Total balance vs bank balance.** The dashboard's *Total balance* is RM 25,640.50 (all four accounts). The Maybank account alone is RM 12,850.50, as the brief asked.
* **The + button in the workspaces scene.** The *New transaction* sheet opened in the workspaces scene comes from the app's real **+** button, to show how quick entry is; nothing is saved.
* **Dark mode only.** The app has a light theme too. The commercial uses dark mode to match its black and orange art direction.
* **Tax.** The YA 2025 figures come from the app's own engine (rule set checked against LHDN sources on 21 Dec 2026). The video labels them *"Estimate only · not an official LHDN assessment"*, as the app does.
* **No changes to the application.** The app's source is unchanged by this work. The only repository change outside `commercial/` is adding `commercial` to the app's lint ignore list (`.oxlintrc.json`), so the app's CI does not lint the video tooling. Nothing was deployed: the commercial is not part of the app build or the Vercel site.

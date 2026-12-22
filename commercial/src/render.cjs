// Renders the stage frame by frame with headless Chromium (WebGL) into build/frames/.
// Usage: node src/render.cjs               → all 1800 frames
//        node src/render.cjs 0 900          → frames [0, 900)
//        node src/render.cjs --at 3.5 16 40 → preview stills (seconds) into build/preview/
//        node src/render.cjs --draft         → every 2nd frame (15 fps) into build/draft/, for a quick review copy
// STAGE=v7 renders v7/stage.html instead, into build/<preview|draft|frames>_v7/.
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path");
const { start } = require("./serve.cjs");

(async () => {
  const args = process.argv.slice(2);
  const preview = args[0] === "--at";
  const draft = args[0] === "--draft";
  const server = await start(4190 + Math.floor(Math.random() * 50));
  const port = server.address().port;
  const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
  const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  const STAGE = process.env.STAGE || "src";
  await page.goto(`http://localhost:${port}/${STAGE}/stage.html`);
  await page.evaluate(() => window.stageReady);
  const outDir = path.join(__dirname, "..", "build", (preview ? "preview" : draft ? "draft" : "frames") + (STAGE === "src" ? "" : "_" + STAGE));
  fs.mkdirSync(outDir, { recursive: true });
  const total = await page.evaluate(() => window.TOTAL_FRAMES);
  const frames = preview
    ? args.slice(1).map((s) => Math.round(parseFloat(s) * 30))
    : draft
    ? Array.from({ length: total / 2 }, (_, i) => i * 2)
    : Array.from({ length: (Number(args[1] ?? total)) - Number(args[0] ?? 0) }, (_, i) => i + Number(args[0] ?? 0));
  const t0 = Date.now();
  for (const [i, f] of frames.entries()) {
    await page.evaluate((f) => window.renderFrame(f), f);
    const file = preview ? `t${(f / 30).toFixed(2)}.jpg` : `f${String(draft ? f / 2 : f).padStart(5, "0")}.jpg`;
    await page.screenshot({ path: path.join(outDir, file), type: "jpeg", quality: draft ? 80 : 94 });
    if (!preview && i % 60 === 0) console.log(`frame ${f} · ${((Date.now() - t0) / (i + 1)).toFixed(0)} ms/frame`);
  }
  if (errors.length) console.log("PAGE ERRORS:\n" + errors.join("\n"));
  await browser.close(); server.close();
  console.log(`done ${frames.length} frames in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
})();

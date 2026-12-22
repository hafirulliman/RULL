// Renders every v7 preview still (3 looks × all scenes) and one labelled sheet per look.
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path");
const { start } = require("../src/serve.cjs");
const OUT = path.join(__dirname, "../build/v7/preview");
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const server = await start(4260), port = server.address().port;
  const b = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const tf = `${OUT}/titles.json`, titles = fs.existsSync(tf) ? JSON.parse(fs.readFileSync(tf)) : {};
  for (const look of (process.argv[2] || "ABC").split("")) {
    for (let s = 0; ; s++) {
      const p = await b.newPage({ viewport: { width: 1080, height: 1920 } });
      p.on("pageerror", (e) => console.error(look, s, e.message));
      await p.goto(`http://localhost:${port}/v7/preview.html?look=${look}&s=${s}`);
      await p.evaluate(() => window.ready);
      await p.screenshot({ path: `${OUT}/${look}_${s}.jpg`, type: "jpeg", quality: 90 });
      if (s === 0) titles[look] = [];
      titles[look].push(await p.evaluate(() => window.TITLE));
      const n = await p.evaluate(() => window.N); await p.close();
      if (s + 1 >= n) break;
    }
  }
  fs.writeFileSync(`${OUT}/titles.json`, JSON.stringify(titles));
  await b.close(); server.close();
})();

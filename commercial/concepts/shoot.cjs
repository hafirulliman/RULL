// Renders every concept still to build/concepts/c<N>_<S>.jpg and one labelled sheet per concept.
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path");
const OUT = path.join(__dirname, "../build/concepts");
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1080, height: 1920 } });
  const titles = {};
  for (const c of [1, 2, 3]) {
    for (let s = 0; ; s++) {
      await p.goto(`file://${__dirname}/concepts.html?c=${c}&s=${s}`);
      await p.evaluate(() => document.fonts.ready);
      await p.waitForTimeout(150);
      await p.screenshot({ path: `${OUT}/c${c}_${s}.jpg`, type: "jpeg", quality: 90 });
      (titles[c] ??= []).push(await p.evaluate(() => window.TITLE));
      if (s + 1 >= (await p.evaluate(() => window.N))) break;
    }
  }
  fs.writeFileSync(`${OUT}/titles.json`, JSON.stringify(titles));
  await b.close();
})();

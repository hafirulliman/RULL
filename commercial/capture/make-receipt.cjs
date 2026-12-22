const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1200, height: 1600 } });
  await p.goto("file://" + __dirname + "/receipt.html");
  await p.screenshot({ path: __dirname + "/sample-mart-receipt.jpg", type: "jpeg", quality: 88 });
  await b.close();
})();

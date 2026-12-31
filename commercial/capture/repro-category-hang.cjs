// Reproduces "adding a category gets stuck" on a bad mobile connection (LOCAL demo only).
// After the insert succeeds, every data read (GET /rest/v1) hangs, like a stalled
// request on a phone that just came back from the background.
// Prints how long the Save button stayed busy and whether the sheet closed.
const { chromium } = require("playwright");
const { BASE, newPhone, signIn } = require("./common.cjs");

(async () => {
  const b = await chromium.launch();
  const ctx = await newPhone(b), p = await ctx.newPage();
  await signIn(p);
  await p.goto(BASE + "/settings/categories");
  await p.getByRole("button", { name: "Add", exact: true }).click();
  await p.getByRole("dialog").getByLabel("Name").fill("Test " + Date.now().toString().slice(-5));
  let hang = false;
  await p.route("**/rest/v1/**", (route) => (hang && route.request().method() === "GET" ? undefined : route.continue()));
  hang = true;
  const t0 = Date.now();
  await p.getByRole("button", { name: "Add category" }).click();
  const closed = await p.getByRole("dialog").waitFor({ state: "detached", timeout: 30000 }).then(() => true, () => false);
  const toast = await p.locator("[data-sonner-toast]").allTextContents().catch(() => []);
  console.log(JSON.stringify({ closedWithin30s: closed, seconds: ((Date.now() - t0) / 1000).toFixed(1), toast }));
  await b.close();
})();

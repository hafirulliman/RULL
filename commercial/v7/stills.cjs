// Sharp (2×) still screenshots of the real app for the v7 storyboard previews.
// Local demo data only (demo@rull.local = Hafirull, demo2@rull.local = Atiqah).
const { chromium } = require("playwright");
const path = require("path"), fs = require("fs");
const { BASE, newPhone, signIn } = require("../capture/common.cjs");
const OUT = path.join(__dirname, "../build/v7/stills");
fs.mkdirSync(OUT, { recursive: true });
const shot = (p, n) => p.screenshot({ path: `${OUT}/${n}.png` });
const settle = (p, ms = 900) => p.waitForTimeout(ms);
(async () => {
  const b = await chromium.launch();
  // Atiqah
  {
    const ctx = await newPhone(b), p = await ctx.newPage();
    await signIn(p, "demo2@rull.local"); await settle(p, 1500); await shot(p, "w_dash");
    await ctx.close();
  }
  const ctx = await newPhone(b), p = await ctx.newPage();
  await signIn(p); await settle(p, 1500); await shot(p, "h_dash");
  // Light mode through the app's own theme switch.
  await p.getByRole("button", { name: /account|menu|profile/i }).last().click().catch(() => {});
  await settle(p, 700); await shot(p, "h_menu");
  const light = p.getByRole("radio", { name: "Light" });
  if (await light.count()) { await light.first().click(); await settle(p, 400); await p.keyboard.press("Escape"); await settle(p, 900); await shot(p, "h_dash_light"); }
  await p.goto(BASE + "/accounts"); await p.getByText("Total balance").first().waitFor(); await settle(p); await shot(p, "h_accounts_light");
  // back to dark (menu opened from the dashboard, where the avatar is the last match)
  await p.goto(BASE + "/"); await p.getByText("Total balance").first().waitFor(); await settle(p, 600);
  await p.getByRole("button", { name: /account|menu|profile/i }).last().click();
  await settle(p, 500);
  if (await p.getByRole("radio", { name: "Dark" }).count()) { await p.getByRole("radio", { name: "Dark" }).first().click(); await settle(p, 300); await p.keyboard.press("Escape"); }
  await p.goto(BASE + "/accounts"); await p.getByText("Total balance").first().waitFor(); await settle(p); await shot(p, "h_accounts");
  await p.evaluate(() => window.scrollTo(0, 230)); await settle(p, 600); await shot(p, "h_accounts_scrolled");
  await p.goto(BASE + "/recurring"); await p.getByText("Netflix").first().waitFor(); await settle(p); await shot(p, "h_bills");
  await p.getByRole("button", { name: /^Reminders/ }).first().click(); await settle(p, 1300); await shot(p, "h_reminders");
  await p.keyboard.press("Escape");
  await p.goto(BASE + "/receipts"); await p.getByText("Stesen Minyak Contoh").first().waitFor(); await settle(p, 1500); await shot(p, "h_receipts");
  await p.goto(BASE + "/tax"); await p.getByText("Estimated refund").first().waitFor(); await settle(p, 1200); await shot(p, "h_tax");
  await b.close();
})();

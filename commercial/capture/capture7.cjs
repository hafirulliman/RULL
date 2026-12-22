// v7 clips, recorded from the production build with LOCAL demo users only
// (run demo-reset.sh first). Reuses: dashboard, accounts, tax, switch (capture.cjs).
//   wife      Atiqah's own dashboard (demo2@rull.local)
//   theme     light → dark through the app's own theme switch
//   reminders the bills page, then a real tap on the reminders bell
//   upload    a demonstration receipt added with the Upload button
const { chromium } = require("playwright");
const path = require("path");
const { BASE, newPhone, signIn } = require("./common.cjs");
const { Recorder } = require("./recorder.cjs");

const only = process.argv.slice(2);
const want = (n) => !only.length || only.includes(n);
const vis = (l) => l.filter({ visible: true }).first();
const offsetOf = (p, loc) => loc.first().evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
const top0 = async (p, ms = 1500) => { await p.mouse.move(2, 2); await p.evaluate(() => { document.activeElement?.blur(); window.scrollTo(0, 0); }); await p.waitForTimeout(ms); };

async function setTheme(p, name) {
  await vis(p.getByRole("button", { name: "Account menu" })).click();
  await p.getByRole("radio", { name }).first().click();
  await p.waitForTimeout(400);
  await p.keyboard.press("Escape");
  await p.waitForTimeout(600);
}

(async () => {
  const browser = await chromium.launch();

  if (want("wife")) {
    const ctx = await newPhone(browser), p = await ctx.newPage();
    await signIn(p, "demo2@rull.local"); await top0(p);
    const r = new Recorder(p, "wife"); await r.start();
    await r.hold(1600);
    r.mark("scroll"); await r.scrollTo((await offsetOf(p, p.getByText("Income vs expenses"))) - 150, 1500);
    await r.hold(1600);
    await r.stop(); await ctx.close();
  }

  const ctx = await newPhone(browser), p = await ctx.newPage();
  await signIn(p);

  if (want("theme")) {
    await setTheme(p, "Light");
    await p.goto(BASE + "/"); await p.getByText("Total balance").waitFor(); await top0(p, 1800);
    const r = new Recorder(p, "theme"); await r.start();
    await r.hold(1000);
    await r.tap(vis(p.getByRole("button", { name: "Account menu" })), "menu");
    await r.hold(800);
    await r.tap(p.getByRole("radio", { name: "Dark" }).first(), "dark");
    r.mark("dark");
    await r.hold(900);
    await p.keyboard.press("Escape"); r.mark("close");
    await p.waitForTimeout(250); await p.evaluate(() => document.activeElement?.blur());
    await r.hold(1500);
    await r.stop();
  }

  if (want("reminders")) {
    await p.goto(BASE + "/recurring"); await p.getByText("Netflix").first().waitFor(); await top0(p);
    const r = new Recorder(p, "reminders"); await r.start();
    await r.hold(1300);
    await r.tap(vis(p.getByRole("button", { name: /^Reminders/ })), "bell");
    await p.getByRole("dialog").getByText("Netflix").first().waitFor();
    r.mark("panel");
    await r.hold(2600);
    await r.stop();
    await p.keyboard.press("Escape");
  }

  if (want("upload")) {
    // Three demonstration receipts are added first (not recorded); the recording adds the fourth.
    const RS = require("./make-receipts.cjs");
    const NAME = { fuel: "Stesen Minyak Contoh", dinner: "Restoran Contoh", home: "Kedai Rumah Contoh", breakfast: "Kedai Makan Contoh" };
    const add = async (rc, r) => {
      const ch = p.waitForEvent("filechooser");
      if (r) await r.tap(p.getByRole("button", { name: "Upload" }).first(), "upload");
      else await p.getByRole("button", { name: "Upload" }).first().click();
      await (await ch).setFiles(path.join(__dirname, "receipts", rc.id + ".jpg"));
      const dlg = p.getByRole("dialog");
      await dlg.getByLabel("Merchant").waitFor();
      if (r) { r.mark("uploaded"); await r.hold(1500); await r.type(dlg.getByLabel("Merchant"), NAME[rc.id]); await r.hold(900); return; }
      await dlg.getByLabel("Merchant").fill(NAME[rc.id]);
      await dlg.getByLabel("Total (optional)").fill(rc.total);
      await dlg.getByLabel("Date").fill(rc.iso);
      await dlg.getByRole("button", { name: "Save details" }).click();
      await p.waitForTimeout(800);
      for (let i = 0; i < 3 && (await p.getByRole("dialog").count()); i++) { await p.keyboard.press("Escape"); await p.waitForTimeout(400); }
    };
    await p.goto(BASE + "/receipts");
    await p.getByText(/\d+ documents?|No receipts yet/).first().waitFor(); await p.waitForTimeout(800);
    for (const rc of RS.filter((x) => x.id !== "breakfast")) if (!(await p.getByText(NAME[rc.id]).count())) await add(rc);
    await p.reload(); await p.getByText(NAME.fuel).first().waitFor(); await top0(p, 1800);
    const r = new Recorder(p, "upload"); await r.start();
    await r.hold(1100);
    await add(RS.find((x) => x.id === "breakfast"), r);
    await r.stop();
    await p.keyboard.press("Escape");
  }
  await browser.close();
})();

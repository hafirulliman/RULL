// Captures the five real RULL journeys used in the commercial, from the
// production build, signed in as the LOCAL demo user (run demo-reset.sh first).
const { chromium } = require("playwright");
const path = require("path");
const { BASE, newPhone, signIn } = require("./common.cjs");
const { Recorder } = require("./recorder.cjs");
const RECEIPT = path.join(__dirname, "sample-mart-receipt.jpg");

const only = process.argv.slice(2);
const want = (n) => !only.length || only.includes(n);
const vis = (l) => l.filter({ visible: true }).first();
const offsetOf = (p, loc) => loc.first().evaluate((el) => el.getBoundingClientRect().top + window.scrollY);

async function home(p, workspace) {
  await p.goto(BASE + "/");
  await p.getByText("Total balance").waitFor();
  const head = await p.locator("header").first().innerText();
  if (!head.includes(workspace)) {
    await vis(p.getByRole("button", { name: /Switch workspace/ })).click();
    await p.getByRole("option", { name: new RegExp(workspace) }).click();
    await p.waitForTimeout(800);
  }
  await p.evaluate(() => window.scrollTo(0, 0));
  await p.waitForTimeout(1500);
}

(async () => {
  const browser = await chromium.launch();
  const ctx = await newPhone(browser);
  const p = await ctx.newPage();
  await signIn(p);

  // 1 · Dashboard (personal): balance, income, expenses, net, chart, categories.
  if (want("dashboard")) {
    await home(p, "Personal");
    const r = new Recorder(p, "dashboard"); await r.start();
    await r.hold(1800);
    r.mark("chart"); await r.scrollTo((await offsetOf(p, p.getByText("Income vs expenses"))) - 150, 1300);
    await r.hold(1700);
    r.mark("categories"); await r.scrollTo((await offsetOf(p, p.getByText("Spending by category"))) - 150, 1200);
    await r.hold(1800);
    await r.stop();
  }

  // 2 · Personal → Business, then Transactions and the orange + button.
  if (want("switch")) {
    await home(p, "Personal");
    const r = new Recorder(p, "switch"); await r.start();
    await r.hold(900);
    await r.tap(vis(p.getByRole("button", { name: /Switch workspace/ })), "switcher");
    await r.hold(1000);
    await r.tap(p.getByRole("option", { name: /RULL Demo Enterprise/ }), "business");
    await p.getByText("Profit").first().waitFor();
    r.mark("business");
    await r.hold(2000);
    await r.tap(vis(p.getByRole("link", { name: "Activity" })), "activity");
    await r.hold(1300);
    await r.tap(vis(p.getByRole("button", { name: "Add transaction" })), "plus");
    r.mark("sheet");
    await r.hold(1600);
    await r.stop();
    await p.keyboard.press("Escape");
  }

  // Personal pages: accounts, budgets, recurring bills. Each starts on its page
  // (the commercial joins scenes with a phone turn, so no navigation is shown).
  const pageClip = async (name, route, waitText, scrollText, offset, before = 1600, after = 1700) => {
    await p.goto(BASE + route);
    await p.getByText(waitText).first().waitFor();
    await p.evaluate(() => window.scrollTo(0, 0));
    await p.waitForTimeout(1500);
    const r = new Recorder(p, name); await r.start();
    await r.hold(before);
    r.mark("scroll"); await r.scrollTo((await offsetOf(p, p.getByText(scrollText))) - offset, 1500);
    await r.hold(after);
    await r.stop();
  };
  if (want("accounts")) await pageClip("accounts", "/accounts", "Total balance", /^Touch 'n Go eWallet$/, 520);
  if (want("budgets")) {
    // November first, then a real tap on "Next month": December's bars slide to their values.
    await p.goto(BASE + "/budgets");
    await p.getByText("Total spending").first().waitFor();
    await p.getByRole("button", { name: "Previous month" }).click();
    await p.getByText("November 2026").waitFor();
    await p.waitForTimeout(1500);
    const r = new Recorder(p, "budgets"); await r.start();
    await r.hold(1300);
    await r.tap(p.getByRole("button", { name: "Next month" }), "next-month");
    await p.getByText("December 2026").waitFor();
    await r.hold(3200);
    await r.stop();
  }
  if (want("recurring")) await pageClip("recurring", "/recurring", "Netflix", /^Takaful protection$/, 560, 2800, 900);

  // 3 · Receipts: Take photo (test image stands in for the camera), save, create transaction.
  if (want("receipt")) {
    // Load the Receipts page and the transaction form once first, so the recording
    // never shows them half-loaded on first open.
    await home(p, "Personal");
    await vis(p.getByRole("link", { name: "Receipts" })).click();
    await p.getByRole("button", { name: "Take photo" }).first().waitFor();
    await vis(p.getByRole("button", { name: "Add transaction" })).click();
    await p.getByRole("dialog").getByLabel("Description").waitFor();
    await p.keyboard.press("Escape");
    await p.waitForTimeout(600);
    await home(p, "Personal");
    const r = new Recorder(p, "receipt"); await r.start();
    await r.hold(700);
    await r.tap(vis(p.getByRole("link", { name: "Receipts" })), "receipts");
    await p.getByRole("button", { name: "Take photo" }).first().waitFor();
    await r.hold(1100);
    const chooser = p.waitForEvent("filechooser");
    await r.tap(p.getByRole("button", { name: "Take photo" }).first(), "take-photo");
    await (await chooser).setFiles(RECEIPT);
    r.mark("shutter");
    const dlg = p.getByRole("dialog");
    await dlg.getByLabel("Merchant").waitFor();
    await r.hold(1300);
    await r.type(dlg.getByLabel("Merchant"), "Sample Mart");
    await r.type(dlg.getByLabel("Total (optional)"), "86.40");
    // Ease the sheet down to the Save button (a plain tap would jump-scroll to it).
    const saveTop = await dlg.evaluate((d) => {
      const b = [...d.querySelectorAll("button")].find((x) => x.textContent.trim() === "Save details");
      return d.scrollTop + b.getBoundingClientRect().bottom - d.getBoundingClientRect().bottom + 48;
    });
    await r.scrollTo(Math.max(0, saveTop), 900, '[role="dialog"]');
    await r.hold(150);
    await r.tap(dlg.getByRole("button", { name: "Save details" }), "save");
    r.mark("saved");
    await r.hold(1200);
    await r.tap(dlg.getByRole("button", { name: "Create transaction" }), "create");
    await p.getByRole("dialog").getByLabel("Description").waitFor();
    r.mark("form");
    await r.hold(1800);
    await r.stop();
  }

  // 3b · Receipt library: four demonstration receipts uploaded through the app's own Upload
  // button, given their merchant/total/date and linked to the matching demo transactions
  // (setup, not recorded); then the recording browses the library and opens one.
  if (want("library")) {
    const RS = require("./make-receipts.cjs");
    const NAME = { fuel: "Stesen Minyak Contoh", dinner: "Restoran Contoh", home: "Kedai Rumah Contoh", breakfast: "Kedai Makan Contoh" };
    await p.goto(BASE + "/receipts");
    await p.getByRole("button", { name: "Upload" }).first().waitFor();
    await p.getByText(/\d+ documents?|No receipts yet/).first().waitFor(); await p.waitForTimeout(800);
    for (const rc of [...RS].reverse()) {
      if (await p.getByText(NAME[rc.id]).count()) continue;
      const ch = p.waitForEvent("filechooser");
      await p.getByRole("button", { name: "Upload" }).first().click();
      await (await ch).setFiles(path.join(__dirname, "receipts", rc.id + ".jpg"));
      const dlg = p.getByRole("dialog");
      await dlg.getByLabel("Merchant").waitFor();
      await dlg.getByLabel("Merchant").fill(NAME[rc.id]);
      await dlg.getByLabel("Total (optional)").fill(rc.total);
      await dlg.getByLabel("Date").fill(rc.iso);
      await dlg.getByRole("button", { name: "Save details" }).click();
      await p.waitForTimeout(800);
      await dlg.getByRole("button", { name: "Link existing" }).click();
      await p.getByPlaceholder("Search description or notes").fill(rc.match);
      await p.waitForTimeout(900);
      await p.getByRole("dialog").last().getByRole("button").filter({ hasText: rc.amt }).first().click();
      await p.waitForTimeout(1000);
      for (let i = 0; i < 3 && (await p.getByRole("dialog").count()); i++) { await p.keyboard.press("Escape"); await p.waitForTimeout(400); }
    }
    // Warm the dialog once so its photo is already loaded when the recording opens it.
    await p.reload(); await p.getByText(NAME.fuel).first().waitFor();
    await p.getByText(NAME.fuel).first().click();
    await p.getByRole("dialog").getByText("Petrol RON95").first().waitFor();
    await p.waitForTimeout(1200); await p.keyboard.press("Escape"); await p.waitForTimeout(600);
    await p.evaluate(() => { document.activeElement?.blur(); window.scrollTo(0, 0); }); await p.waitForTimeout(1200);
    const r = new Recorder(p, "library"); await r.start();
    await r.hold(900);
    r.mark("scroll"); await r.scrollTo((await offsetOf(p, p.getByRole("button", { name: "Not linked" }))) - 150, 1300);
    await r.hold(1000);
    await r.tap(p.getByText(NAME.fuel).first(), "open");
    await p.getByRole("dialog").getByText("Petrol RON95").first().waitFor();
    await r.hold(2600);
    await r.stop();
    await p.keyboard.press("Escape");
  }

  // 4 · Tax: YA 2025 estimator.
  if (want("tax")) {
    await p.keyboard.press("Escape").catch(() => {});
    await home(p, "Personal");
    const r = new Recorder(p, "tax"); await r.start();
    await r.hold(600);
    await r.tap(vis(p.getByRole("button", { name: "More" })), "more");
    await r.hold(800);
    await r.tap(p.getByRole("dialog").getByRole("link", { name: "Tax" }), "tax");
    await p.getByText("Estimated refund").first().waitFor();
    r.mark("estimate");
    await r.hold(1900);
    r.mark("breakdown"); await r.scrollTo((await offsetOf(p, p.getByText("Chargeable income"))) - 300, 1200);
    await r.hold(1400);
    r.mark("reliefs"); await r.scrollTo((await offsetOf(p, p.getByText(/^Lifestyle$/i))) - 140, 1400);
    await r.hold(1800);
    await r.stop();
  }

  // 5 · Reports (business): profit & loss with comparison, cash flow, export options.
  if (want("reports")) {
    await home(p, "RULL Demo Enterprise");
    await p.goto(BASE + "/reports?period=this_month");
    await p.getByText("Net profit").first().waitFor().catch(() => {});
    await p.evaluate(() => window.scrollTo(0, 0));
    await p.waitForTimeout(1200);
    const r = new Recorder(p, "reports"); await r.start();
    await r.hold(1100);
    r.mark("pl"); await r.scrollTo((await offsetOf(p, p.getByRole("heading", { name: "Profit and loss" }))) - 120, 1200);
    await r.hold(900);
    r.mark("compare");
    await r.scrollLeft("main .overflow-x-auto", 400, 1100);
    await r.hold(900);
    await r.scrollLeft("main .overflow-x-auto", 0, 700);
    await r.scrollTo(0, 900);
    await r.tap(p.getByRole("radio", { name: "Cash flow" }), "cashflow");
    r.mark("cashflow");
    await r.hold(1500);
    await r.tap(p.getByRole("button", { name: "Export" }), "export");
    r.mark("export");
    await r.hold(1900);
    await r.stop();
  }
  await browser.close();
})();

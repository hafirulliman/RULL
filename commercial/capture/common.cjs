// Shared capture setup: a dark-mode iPhone 15 Pro-sized viewport (393 × 852 pt at 2×),
// with the iPhone's safe areas applied the way iOS applies them to the installed PWA.
// Toast pop-ups are hidden in the recording: they sit over the top of open sheets.
const BASE = process.env.APP_URL || "http://localhost:4181";
const EMAIL = "demo@rull.local";
const PASSWORD = "RullDemo2026";
const SAFE_CSS = ".pt-safe{padding-top:54px!important}.pb-safe{padding-bottom:30px!important}[data-sonner-toaster]{display:none!important}";
async function newPhone(browser) {
  const ctx = await browser.newContext({
    viewport: { width: 393, height: 852 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
    colorScheme: "dark", locale: "en-MY", timezoneId: "Asia/Kuala_Lumpur",
    userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
    serviceWorkers: "block",
  });
  await ctx.addInitScript((css) => {
    const add = () => { const s = document.createElement("style"); s.textContent = css; document.head.appendChild(s); };
    document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", add) : add();
  }, SAFE_CSS);
  return ctx;
}
async function signIn(page, email = EMAIL) {
  await page.goto(BASE + "/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL(BASE + "/");
  await page.getByText("Total balance").waitFor();
}
module.exports = { BASE, newPhone, signIn };

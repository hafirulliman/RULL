// Records a page with Chrome's screencast (JPEG frames + timestamps) and logs taps,
// so the compositor can rebuild constant-30fps footage and draw touch indicators.
const fs = require("fs");
const path = require("path");

class Recorder {
  constructor(page, name) {
    this.page = page;
    this.dir = path.join(__dirname, "..", "build", "footage", name);
    fs.rmSync(this.dir, { recursive: true, force: true });
    fs.mkdirSync(this.dir, { recursive: true });
    this.frames = [];
    this.events = [];
    this.n = 0;
  }
  async start() {
    this.cdp = await this.page.context().newCDPSession(this.page);
    this.cdp.on("Page.screencastFrame", async (f) => {
      const file = `f${String(this.n++).padStart(5, "0")}.jpg`;
      fs.writeFileSync(path.join(this.dir, file), Buffer.from(f.data, "base64"));
      this.frames.push({ file, t: f.metadata.timestamp });
      await this.cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {});
    });
    await this.cdp.send("Page.startScreencast", { format: "jpeg", quality: 92, maxWidth: 786, maxHeight: 1704, everyNthFrame: 1 });
    // Keep frames flowing even when nothing moves (a 1×1 invisible repaint).
    await this.page.evaluate(() => {
      const d = document.createElement("div");
      d.style.cssText = "position:fixed;left:0;top:0;width:1px;height:1px;pointer-events:none;z-index:2147483647;opacity:0.01";
      document.body.appendChild(d);
      let k = 0;
      window.__tick = setInterval(() => { d.style.background = k++ % 2 ? "#000" : "#010101"; }, 16);
    });
    this.t0 = Date.now() / 1000;
    await this.page.waitForTimeout(150);
    this.mark("start");
  }
  now() { return Date.now() / 1000; }
  mark(label) { this.events.push({ type: "mark", label, t: this.now() }); }
  async tap(locator, label) {
    await locator.scrollIntoViewIfNeeded().catch(() => {});
    const box = await locator.boundingBox();
    if (!box) throw new Error("no box for " + label);
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    this.events.push({ type: "tap", label, x, y, t: this.now() });
    await this.page.touchscreen.tap(x, y);
  }
  async hold(ms) { await this.page.waitForTimeout(ms); }
  // Eased programmatic scroll (cubic-bezier-like ease in-out), like a finger flick.
  async scrollTo(top, ms = 1000, selector) {
    this.events.push({ type: "scroll", t: this.now(), ms });
    await this.page.evaluate(({ top, ms, selector }) => new Promise((res) => {
      const el = selector ? document.querySelector(selector) : document.scrollingElement;
      const from = el.scrollTop, t0 = performance.now();
      const e = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
      const step = (now) => {
        const k = Math.min(1, (now - t0) / ms);
        el.scrollTop = from + (top - from) * e(k);
        k < 1 ? requestAnimationFrame(step) : res();
      };
      requestAnimationFrame(step);
    }), { top, ms, selector });
  }
  async scrollLeft(selector, left, ms = 900) {
    await this.page.evaluate(({ selector, left, ms }) => new Promise((res) => {
      const all = document.querySelectorAll(selector); const el = all[all.length - 1]; if (!el) return res();
      const from = el.scrollLeft, t0 = performance.now();
      const e = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
      const step = (now) => { const k = Math.min(1, (now - t0) / ms); el.scrollLeft = from + (left - from) * e(k); k < 1 ? requestAnimationFrame(step) : res(); };
      requestAnimationFrame(step);
    }), { selector, left, ms });
  }
  async type(locator, text) {
    await locator.click();
    this.events.push({ type: "type", t: this.now(), text: text.length });
    await locator.pressSequentially(text, { delay: 85 });
  }
  async stop() {
    this.mark("end");
    await this.page.waitForTimeout(150);
    await this.cdp.send("Page.stopScreencast");
    await this.page.evaluate(() => clearInterval(window.__tick)).catch(() => {});
    const t0 = this.frames[0]?.t ?? this.t0;
    const meta = {
      frames: this.frames.map((f) => ({ file: f.file, t: +(f.t - t0).toFixed(4) })),
      events: this.events.map((e) => ({ ...e, t: +(e.t - t0).toFixed(4) })),
      viewport: { width: 393, height: 852, scale: 2 },
    };
    fs.writeFileSync(path.join(this.dir, "meta.json"), JSON.stringify(meta, null, 1));
    const dur = meta.frames.at(-1).t;
    console.log(`${path.basename(this.dir)}: ${meta.frames.length} frames over ${dur.toFixed(1)}s (${(meta.frames.length / dur).toFixed(1)} fps)`);
    return meta;
  }
}
module.exports = { Recorder };

// RULL commercial v7: deterministic 60 s stage (1080 × 1920, 30 fps).
// Story intro (0–15 s) and ending (50.6–60 s) are the approved final's; 15–50.6 s is the v7 feature tour.
// Every frame is a pure function of time: window.renderFrame(f) draws frame f.
// The phone screen shows the recorded RULL app footage (build/footage/*), never mock UI.
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

const FPS = 30;
export const DURATION = 60;

// ---------------------------------------------------------------- easing ----
// cubic-bezier(0.65, 0, 0.35, 1), solved for x → y.
function bezier(p1x, p1y, p2x, p2y) {
  const cx = 3 * p1x, bx = 3 * (p2x - p1x) - cx, ax = 1 - cx - bx;
  const cy = 3 * p1y, by = 3 * (p2y - p1y) - cy, ay = 1 - cy - by;
  const sx = (t) => ((ax * t + bx) * t + cx) * t;
  const sy = (t) => ((ay * t + by) * t + cy) * t;
  const dx = (t) => (3 * ax * t + 2 * bx) * t + cx;
  return (x) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let t = x;
    for (let i = 0; i < 8; i++) { const e = sx(t) - x; const d = dx(t); if (Math.abs(e) < 1e-6 || !d) break; t -= e / d; }
    return sy(Math.min(1, Math.max(0, t)));
  };
}
const ease = bezier(0.65, 0, 0.35, 1);
const clamp01 = (v) => Math.min(1, Math.max(0, v));
const seg = (t, a, b) => ease(clamp01((t - a) / (b - a)));
const lerp = (a, b, k) => a + (b - a) * k;
/** In over [a, a+fi], out over [b-fo, b]. */
const inOut = (t, a, b, fi = 0.6, fo = 0.5) => Math.min(seg(t, a, a + fi), 1 - seg(t, b - fo, b));

// --------------------------------------------------------------- footage ----
// Scene time → recorded clip time. Speeds are close to 1× (see RULL_RENDER_REPORT.md).
let SEGMENTS = []; // from timeline.json (shared with the soundtrack generator)
const XFADE = 0.1; // v7: every scene join is a soft crossfade under an eased phone move
const clips = {};
let SEGMENTS2 = [];
async function loadClips() {
  const tl = await (await fetch("./timeline.json")).json();
  SEGMENTS = tl.segments; SEGMENTS2 = tl.segments2;
  for (const s of [...SEGMENTS, ...SEGMENTS2]) {
    if (s.clip === "home" || clips[s.clip]) continue;
    const meta = await (await fetch(`../build/footage/${s.clip}/meta.json`)).json();
    const cut = s.skip ?? [];
    meta.frames = meta.frames.filter((f) => !cut.some(([a, b]) => f.t >= a && f.t <= b));
    clips[s.clip] = meta;
  }
}
const clipTime = (s, t) => lerp(s.ca, s.cb, clamp01((t - s.a) / (s.b - s.a)));
const speedOf = (s) => (s.cb - s.ca) / (s.b - s.a);
function frameFile(clip, ct) {
  const fr = clips[clip].frames;
  let lo = 0, hi = fr.length - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (fr[mid].t <= ct) lo = mid; else hi = mid - 1; }
  return `../build/footage/${clip}/${fr[lo].file}`;
}
const imgCache = new Map();
function loadImg(src) {
  if (imgCache.has(src)) return imgCache.get(src);
  const p = new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = src; });
  imgCache.set(src, p);
  if (imgCache.size > 40) imgCache.delete(imgCache.keys().next().value);
  return p;
}

// ---------------------------------------------------------- phone screen ----
const SW = 786, SH = 1704; // 393 × 852 pt at 2×
const screenCanvas = document.createElement("canvas");
screenCanvas.width = SW; screenCanvas.height = SH;
const sctx = screenCanvas.getContext("2d");

function drawStatusBar(c, ink = "#ffffff") {
  c.save();
  c.fillStyle = ink;
  c.font = "600 33px Inter";
  c.textBaseline = "alphabetic";
  c.textAlign = "center";
  c.fillText("9:41", 132, 74);
  // signal
  for (let i = 0; i < 4; i++) { const h = 9 + i * 5; roundRect(c, 560 + i * 10, 70 - h, 7, h, 2); c.fill(); }
  // wi-fi (three arcs)
  c.strokeStyle = ink; c.lineWidth = 4.2; c.lineCap = "round";
  for (let i = 0; i < 3; i++) { c.beginPath(); c.arc(625, 72, 6 + i * 8, Math.PI * 1.25, Math.PI * 1.75); c.stroke(); }
  c.beginPath(); c.arc(625, 70, 2.5, 0, Math.PI * 2); c.fill();
  // battery
  c.lineWidth = 2.4; c.globalAlpha = 0.45; roundRect(c, 660, 51, 50, 24, 7); c.stroke();
  roundRect(c, 713, 59, 3.5, 8, 1.5); c.fill(); c.globalAlpha = 1;
  roundRect(c, 664, 55, 38, 16, 4); c.fill();
  // Dynamic Island
  c.fillStyle = "#000"; roundRect(c, 393 - 125, 22, 250, 74, 37); c.fill();
  c.restore();
}
function roundRect(c, x, y, w, h, r) {
  c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
}

// ------------------------------------------------- iPhone home screen (drawn) ----
// iOS-style dark home screen: dark squircle tiles with coloured glyphs, badges, the
// Search pill and a glass dock. Generic apps only (no real brands); RULL's icon is the
// real app icon (assets/pwa-512.png).
const HOME_APPS = [
  ["Files", "folder", "#3b8bf5"], ["Photos", "flower", null], ["Camera", "lens", "#d0d0d6"], ["Shop", "bag", "#ff7a2f", 15],
  ["Chat", "bubble", "#34c759", 15], ["Social", "people", "#bf5af2"], ["Video", "play", "#ff453a", 2], ["Music", "note", "#ff375f"],
  ["Maps", "pin", "#30d158"], ["RULL", "rull"], ["Mail", "mail", "#0a84ff", 25], ["Notes", "lines", "#ffd60a"],
  ["Weather", "cloud", "#64d2ff"], ["Calendar", "cal", "#ff453a"], ["Fitness", "ring", "#30d158"], ["News", "paper", "#ff375f"],
  ["Bank", "bankico", "#ffd60a", 6], ["eWallet", "wallet", "#0a84ff"], ["Podcasts", "mic", "#bf5af2"], ["Clock", "clock", "#f2f2f7"],
  ["Health", "heart", "#ff375f"], ["Books", "book", "#ff9f0a"], ["Translate", "globe", "#64d2ff"], ["Games", "pad", "#5e5ce6"],
];
const COLS = [119, 301, 483, 665], ROWS = [223, 421, 618, 815, 1013, 1210], ICON = 128;
const RULL_AT = { x: COLS[1], y: ROWS[2] }; // the RULL icon's centre on the 786 × 1704 screen
function squircle(c, cx, cy, s) { // iOS-like continuous-corner square
  const h = s / 2, n = 5, steps = 72; c.beginPath();
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
    const x = Math.sign(ca) * Math.abs(ca) ** (2 / n) * h, y = Math.sign(sa) * Math.abs(sa) ** (2 / n) * h;
    i ? c.lineTo(cx + x, cy + y) : c.moveTo(cx + x, cy + y);
  }
  c.closePath();
}
function glyph(c, g, cx, cy, col) {
  c.save(); c.strokeStyle = col; c.fillStyle = col; c.lineWidth = 8; c.lineCap = "round"; c.lineJoin = "round";
  const P = () => c.beginPath();
  switch (g) {
    case "folder": roundRect(c, cx - 40, cy - 26, 80, 56, 9); c.fill(); roundRect(c, cx - 40, cy - 34, 34, 16, 6); c.fill(); c.fillStyle = "rgba(255,255,255,.25)"; roundRect(c, cx - 40, cy - 18, 80, 4, 2); c.fill(); break;
    case "flower": ["#ff9f0a", "#ffd60a", "#30d158", "#64d2ff", "#0a84ff", "#bf5af2", "#ff375f", "#ff453a"].forEach((k, i) => { const a = i * Math.PI / 4; c.fillStyle = k; c.globalAlpha = .9; P(); c.ellipse(cx + Math.cos(a) * 20, cy + Math.sin(a) * 20, 21, 11, a, 0, 7); c.fill(); }); break;
    case "lens": roundRect(c, cx - 42, cy - 26, 84, 58, 12); c.fill(); c.fillStyle = "#1c1c1e"; P(); c.arc(cx, cy + 3, 19, 0, 7); c.fill(); c.fillStyle = col; P(); c.arc(cx, cy + 3, 11, 0, 7); c.fill(); roundRect(c, cx - 18, cy - 34, 24, 10, 4); c.fill(); break;
    case "bag": roundRect(c, cx - 34, cy - 16, 68, 54, 10); c.fill(); P(); c.arc(cx, cy - 16, 17, Math.PI, 0); c.stroke(); break;
    case "bubble": P(); c.ellipse(cx, cy - 4, 42, 34, 0, 0, 7); c.fill(); P(); c.moveTo(cx - 26, cy + 18); c.lineTo(cx - 36, cy + 40); c.lineTo(cx - 6, cy + 27); c.fill(); break;
    case "people": P(); c.arc(cx - 15, cy - 14, 15, 0, 7); c.arc(cx + 20, cy - 10, 12, 0, 7); c.fill(); P(); c.ellipse(cx - 15, cy + 28, 28, 18, 0, Math.PI, 0); c.fill(); P(); c.ellipse(cx + 22, cy + 28, 21, 14, 0, Math.PI, 0); c.fill(); break;
    case "play": roundRect(c, cx - 44, cy - 30, 88, 60, 16); c.fill(); c.fillStyle = "#fff"; P(); c.moveTo(cx - 10, cy - 16); c.lineTo(cx + 18, cy); c.lineTo(cx - 10, cy + 16); c.closePath(); c.fill(); break;
    case "note": P(); c.moveTo(cx - 12, cy + 26); c.lineTo(cx - 12, cy - 30); c.lineTo(cx + 28, cy - 38); c.lineTo(cx + 28, cy + 16); c.stroke(); P(); c.arc(cx - 23, cy + 27, 13, 0, 7); c.fill(); P(); c.arc(cx + 17, cy + 17, 13, 0, 7); c.fill(); break;
    case "pin": P(); c.arc(cx, cy - 10, 24, Math.PI * 0.85, Math.PI * 0.15); c.lineTo(cx, cy + 38); c.closePath(); c.fill(); c.fillStyle = "#1c1c1e"; P(); c.arc(cx, cy - 10, 9, 0, 7); c.fill(); break;
    case "mail": roundRect(c, cx - 42, cy - 28, 84, 56, 10); c.fill(); c.strokeStyle = "#1c1c1e"; c.lineWidth = 6; P(); c.moveTo(cx - 36, cy - 20); c.lineTo(cx, cy + 6); c.lineTo(cx + 36, cy - 20); c.stroke(); break;
    case "lines": roundRect(c, cx - 36, cy - 40, 72, 80, 10); c.fill(); c.strokeStyle = "#1c1c1e"; c.lineWidth = 5; for (let i = 0; i < 4; i++) { P(); c.moveTo(cx - 22, cy - 16 + i * 14); c.lineTo(cx + 22, cy - 16 + i * 14); c.stroke(); } break;
    case "cloud": c.fillStyle = "#ffd60a"; P(); c.arc(cx + 16, cy - 14, 18, 0, 7); c.fill(); c.fillStyle = "#fff"; P(); c.arc(cx - 14, cy + 10, 20, 0, 7); c.arc(cx + 10, cy, 24, 0, 7); c.arc(cx + 28, cy + 14, 15, 0, 7); c.fill(); roundRect(c, cx - 34, cy + 10, 76, 22, 11); c.fill(); break;
    case "cal": c.font = "600 21px Inter"; c.textAlign = "center"; c.fillText("TUE", cx, cy - 22); c.fillStyle = "#fff"; c.font = "300 60px Inter"; c.fillText("22", cx, cy + 32); break;
    case "ring": c.lineWidth = 11; [["#ff375f", 34], ["#30d158", 22], ["#64d2ff", 10]].forEach(([k, r], i) => { c.strokeStyle = k; P(); c.arc(cx, cy, r, -Math.PI / 2, Math.PI * (1.1 + i * 0.2)); c.stroke(); }); break;
    case "paper": roundRect(c, cx - 38, cy - 36, 76, 72, 10); c.fill(); c.fillStyle = "#1c1c1e"; roundRect(c, cx - 28, cy - 26, 28, 24, 4); c.fill(); c.fillRect(cx + 6, cy - 24, 22, 6); c.fillRect(cx + 6, cy - 10, 22, 6); c.fillRect(cx - 28, cy + 6, 56, 6); c.fillRect(cx - 28, cy + 20, 40, 6); break;
    case "bankico": P(); c.moveTo(cx - 42, cy - 14); c.lineTo(cx, cy - 40); c.lineTo(cx + 42, cy - 14); c.closePath(); c.fill(); for (let i = 0; i < 4; i++) c.fillRect(cx - 32 + i * 20, cy - 8, 10, 36); c.fillRect(cx - 42, cy + 30, 84, 8); break;
    case "wallet": roundRect(c, cx - 42, cy - 30, 84, 62, 12); c.fill(); c.fillStyle = "#1c1c1e"; roundRect(c, cx + 8, cy - 10, 40, 24, 8); c.fill(); c.fillStyle = col; P(); c.arc(cx + 22, cy + 2, 5, 0, 7); c.fill(); break;
    case "mic": roundRect(c, cx - 14, cy - 40, 28, 50, 14); c.fill(); P(); c.arc(cx, cy, 26, 0.15 * Math.PI, 0.85 * Math.PI); c.stroke(); P(); c.moveTo(cx, cy + 26); c.lineTo(cx, cy + 40); c.stroke(); break;
    case "clock": P(); c.arc(cx, cy, 42, 0, 7); c.fill(); c.strokeStyle = "#1c1c1e"; c.lineWidth = 6; P(); c.moveTo(cx, cy); c.lineTo(cx, cy - 28); c.moveTo(cx, cy); c.lineTo(cx + 20, cy + 8); c.stroke(); c.strokeStyle = "#ff9f0a"; c.lineWidth = 3; P(); c.moveTo(cx, cy + 12); c.lineTo(cx - 6, cy - 34); c.stroke(); break;
    case "heart": P(); c.moveTo(cx, cy + 34); c.bezierCurveTo(cx - 52, cy, cx - 30, cy - 46, cx, cy - 18); c.bezierCurveTo(cx + 30, cy - 46, cx + 52, cy, cx, cy + 34); c.fill(); break;
    case "book": P(); c.moveTo(cx, cy - 26); c.quadraticCurveTo(cx - 24, cy - 38, cx - 44, cy - 30); c.lineTo(cx - 44, cy + 30); c.quadraticCurveTo(cx - 24, cy + 22, cx, cy + 34); c.quadraticCurveTo(cx + 24, cy + 22, cx + 44, cy + 30); c.lineTo(cx + 44, cy - 30); c.quadraticCurveTo(cx + 24, cy - 38, cx, cy - 26); c.fill(); break;
    case "globe": c.lineWidth = 6; P(); c.arc(cx, cy, 36, 0, 7); c.stroke(); P(); c.ellipse(cx, cy, 15, 36, 0, 0, 7); c.stroke(); P(); c.moveTo(cx - 36, cy); c.lineTo(cx + 36, cy); c.stroke(); break;
    case "pad": roundRect(c, cx - 46, cy - 24, 92, 50, 25); c.fill(); c.fillStyle = "#1c1c1e"; c.fillRect(cx - 30, cy - 3, 20, 6); c.fillRect(cx - 23, cy - 10, 6, 20); P(); c.arc(cx + 20, cy - 6, 5, 0, 7); c.arc(cx + 30, cy + 6, 5, 0, 7); c.fill(); break;
    case "phone": c.lineWidth = 15; P(); c.arc(cx, cy, 28, 0.75, 2.4); c.stroke(); break;
    case "msg": P(); c.ellipse(cx, cy - 2, 42, 34, 0, 0, 7); c.fill(); P(); c.moveTo(cx - 30, cy + 16); c.lineTo(cx - 40, cy + 34); c.lineTo(cx - 14, cy + 26); c.fill(); break;
    case "compass": c.fillStyle = "#fff"; P(); c.arc(cx, cy, 44, 0, 7); c.fill(); c.fillStyle = "#0a84ff"; P(); c.arc(cx, cy, 38, 0, 7); c.fill(); c.fillStyle = "#ff453a"; P(); c.moveTo(cx + 24, cy - 24); c.lineTo(cx + 5, cy - 5); c.lineTo(cx - 5, cy + 5); c.closePath(); c.fill(); c.fillStyle = "#fff"; P(); c.moveTo(cx - 24, cy + 24); c.lineTo(cx - 5, cy + 5); c.lineTo(cx + 5, cy - 5); c.closePath(); c.fill(); break;
    case "gear": c.lineWidth = 9; P(); c.arc(cx, cy, 26, 0, 7); c.stroke(); for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; P(); c.moveTo(cx + Math.cos(a) * 32, cy + Math.sin(a) * 32); c.lineTo(cx + Math.cos(a) * 42, cy + Math.sin(a) * 42); c.stroke(); } P(); c.arc(cx, cy, 8, 0, 7); c.fill(); break;
  }
  c.restore();
}
function tile(c, cx, cy, s, glyphName, col, press = 0) {
  c.save();
  c.translate(cx, cy); c.scale(1 - press * 0.06, 1 - press * 0.06); c.translate(-cx, -cy);
  squircle(c, cx, cy, s); c.save(); c.clip();
  const g = c.createLinearGradient(cx, cy - s / 2, cx, cy + s / 2); g.addColorStop(0, "#2c2c2f"); g.addColorStop(1, "#141416");
  c.fillStyle = g; c.fillRect(cx - s, cy - s, 2 * s, 2 * s);
  c.save(); c.translate(cx, cy); c.scale(s / 128, s / 128); glyph(c, glyphName, 0, 0, col); c.restore();
  c.restore();
  c.strokeStyle = "rgba(255,255,255,.10)"; c.lineWidth = 1.5; squircle(c, cx, cy, s - 1); c.stroke();
  c.restore();
}
function badge(c, x, y, n) {
  c.save(); c.font = "500 27px Inter"; const w = Math.max(44, c.measureText(String(n)).width + 26);
  c.fillStyle = "#ff3b30"; roundRect(c, x - w / 2, y - 22, w, 44, 22); c.fill();
  c.fillStyle = "#fff"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(String(n), x, y + 1); c.restore();
}
let homeBase = null;
async function homeCanvas() { // static part, drawn once
  if (homeBase) return homeBase;
  const cv = document.createElement("canvas"); cv.width = SW; cv.height = SH; const c = cv.getContext("2d");
  // Wallpaper: soft, warm, out-of-focus light.
  c.fillStyle = "#17130f"; c.fillRect(0, 0, SW, SH);
  for (const [x, y, r, col] of [[560, 520, 620, "rgba(150,120,95,.55)"], [180, 1100, 520, "rgba(90,78,70,.55)"], [640, 1350, 460, "rgba(254,114,10,.22)"], [300, 260, 380, "rgba(70,62,58,.6)"]]) {
    const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, col); g.addColorStop(1, "rgba(0,0,0,0)"); c.fillStyle = g; c.fillRect(0, 0, SW, SH);
  }
  const rull = await loadImg("../assets/pwa-512.png");
  HOME_APPS.forEach(([label, g, col, n], i) => {
    const cx = COLS[i % 4], cy = ROWS[Math.floor(i / 4)];
    if (g === "rull") { c.save(); squircle(c, cx, cy, ICON); c.clip(); c.drawImage(rull, cx - ICON / 2, cy - ICON / 2, ICON, ICON); c.restore(); }
    else tile(c, cx, cy, ICON, g, col);
    if (n) badge(c, cx + ICON / 2 - 6, cy - ICON / 2 + 6, n);
    c.fillStyle = "#fff"; c.font = "500 25px Inter"; c.textAlign = "center"; c.textBaseline = "alphabetic";
    c.shadowColor = "rgba(0,0,0,.35)"; c.shadowBlur = 6; c.fillText(label, cx, cy + ICON / 2 + 34); c.shadowBlur = 0;
  });
  // Search pill
  c.fillStyle = "rgba(60,60,64,.55)"; roundRect(c, 393 - 78, 1367, 156, 56, 28); c.fill();
  c.strokeStyle = "rgba(255,255,255,.12)"; c.lineWidth = 1.5; c.stroke();
  c.fillStyle = "#e9e9ec"; c.font = "500 26px Inter"; c.textAlign = "center"; c.fillText("Search", 393 + 14, 1404);
  c.strokeStyle = "#e9e9ec"; c.lineWidth = 3.5; c.beginPath(); c.arc(393 - 44, 1391, 9, 0, 7); c.stroke(); c.beginPath(); c.moveTo(393 - 37, 1398); c.lineTo(393 - 30, 1405); c.stroke();
  // Dock (glass)
  c.fillStyle = "rgba(95,90,86,.38)"; roundRect(c, 26, 1464, 734, 214, 86); c.fill();
  c.strokeStyle = "rgba(255,255,255,.14)"; c.lineWidth = 2; c.stroke();
  [["phone", "#34c759"], ["msg", "#34c759"], ["compass", null], ["gear", "#c7c7cc"]].forEach(([g, col], i) => tile(c, [134, 305, 480, 652][i], 1570, ICON, g, col));
  homeBase = cv; return cv;
}
const homeCtx = (() => { const cv = document.createElement("canvas"); cv.width = SW; cv.height = SH; return cv; })();
// t: scene time. Tap on the RULL icon at HOME.tap; the app opens out of the icon.
const HOME = { tap: 21.8, openA: 22.05, openB: 22.65 };
async function drawHome(t) {
  const c = homeCtx.getContext("2d"), base = await homeCanvas();
  c.drawImage(base, 0, 0);
  const press = Math.sin(Math.PI * clamp01((t - HOME.tap + 0.08) / 0.3));
  if (press > 0.001) { // pressed icon dims and shrinks a touch
    c.save(); squircle(c, RULL_AT.x, RULL_AT.y, ICON * (1 - press * 0.06)); c.fillStyle = `rgba(0,0,0,${(0.3 * press).toFixed(3)})`; c.fill(); c.restore();
  }
  const k = seg(t, HOME.openA, HOME.openB);
  if (k > 0) {
    const app = await loadImg(frameFile("theme", 0.25));
    const w = lerp(ICON, SW, k), h = lerp(ICON, SH, k), x = lerp(RULL_AT.x - ICON / 2, 0, k), y = lerp(RULL_AT.y - ICON / 2, 0, k);
    c.fillStyle = `rgba(0,0,0,${(0.35 * k).toFixed(3)})`; c.fillRect(0, 0, SW, SH);
    c.save(); roundRect(c, x, y, w, h, lerp(30, 0, k)); c.clip();
    c.fillStyle = "#fff"; c.fillRect(x, y, w, h);
    c.globalAlpha = clamp01((k - 0.15) / 0.5); c.drawImage(app, x, y, w, h); c.globalAlpha = 1;
    const icoA = 1 - clamp01(k / 0.35); // the icon fades out as the app grows
    if (icoA > 0) { const r = await loadImg("../assets/pwa-512.png"); c.globalAlpha = icoA; const s = lerp(ICON, ICON * 2.2, k); c.drawImage(r, x + w / 2 - s / 2, y + h / 2 - s / 2, s, s); c.globalAlpha = 1; }
    c.restore();
  }
  return homeCtx;
}

async function layerImage(s, t) {
  if (s.clip === "home") return drawHome(t);
  return loadImg(frameFile(s.clip, clipTime(s, t)));
}
async function drawScreen(t) {
  // Which segment(s) are visible, with a soft crossfade at the joins.
  let i = SEGMENTS.findIndex((s) => t < s.b);
  if (i < 0) i = SEGMENTS.length - 1;
  const cur = SEGMENTS[i];
  const layers = [{ s: cur, alpha: 1 }];
  const prev = SEGMENTS[i - 1];
  if (prev && t < cur.a + XFADE) layers.unshift({ s: prev, alpha: 1 }), (layers[1].alpha = seg(t, cur.a - XFADE, cur.a + XFADE));
  sctx.globalAlpha = 1;
  sctx.fillStyle = "#131315"; sctx.fillRect(0, 0, SW, SH);
  for (const l of layers) { const im = await layerImage(l.s, t); sctx.globalAlpha = l.alpha; sctx.drawImage(im, 0, 0, SW, SH); }
  sctx.globalAlpha = 1;
  for (const l of layers) tapMarks(sctx, l, t);
  if (cur.clip === "home") { // finger tap on the RULL icon
    const dt = t - HOME.tap;
    if (dt > -0.12 && dt < 0.5) {
      sctx.globalAlpha = (dt < 0 ? clamp01((dt + 0.12) / 0.12) : 1 - clamp01(dt / 0.5)) * 0.85;
      sctx.fillStyle = "rgba(255,255,255,0.22)"; sctx.beginPath(); sctx.arc(RULL_AT.x, RULL_AT.y, lerp(30, 76, ease(clamp01((dt + 0.12) / 0.62))), 0, Math.PI * 2); sctx.fill();
      sctx.strokeStyle = "rgba(255,255,255,0.8)"; sctx.lineWidth = 3; sctx.stroke(); sctx.globalAlpha = 1;
    }
  }
  // Status bar ink follows the app's theme (light until the recorded tap on "Dark").
  const lightApp = (cur.clip === "home" && t > HOME.openA + 0.3) || (cur.clip === "theme" && clipTime(cur, t) < 2.14);
  drawStatusBar(sctx, lightApp ? "#111114" : "#ffffff");
  screenTex.needsUpdate = true;
}
function tapMarks(c, l, t) { // touch indicators from the logged events of a recorded clip
  if (!clips[l.s.clip]) return;
  const ct = clipTime(l.s, t), sp = speedOf(l.s);
  for (const e of clips[l.s.clip].events) {
    if (e.type !== "tap") continue;
    const dt = (ct - e.t) / sp;
    if (dt > -0.12 && dt < 0.55) {
      const k = clamp01((dt + 0.12) / 0.67);
      c.globalAlpha = l.alpha * (dt < 0 ? clamp01((dt + 0.12) / 0.12) : 1 - clamp01(dt / 0.55)) * 0.85;
      c.fillStyle = "rgba(255,255,255,0.22)"; c.beginPath(); c.arc(e.x * 2, e.y * 2, lerp(26, 64, ease(k)), 0, Math.PI * 2); c.fill();
      c.strokeStyle = l.s.clip === "theme" && ct < e.t + 0.9 ? "rgba(254,114,10,0.85)" : "rgba(255,255,255,0.75)"; c.lineWidth = 3; c.stroke();
      c.globalAlpha = 1;
    }
  }
}
// Atiqah's phone (couple scene).
const screen2Canvas = document.createElement("canvas"); screen2Canvas.width = SW; screen2Canvas.height = SH;
const s2ctx = screen2Canvas.getContext("2d");
async function drawScreen2(t) {
  const s = SEGMENTS2[0];
  s2ctx.drawImage(await loadImg(frameFile(s.clip, clipTime(s, t))), 0, 0, SW, SH);
  drawStatusBar(s2ctx);
  screen2Tex.needsUpdate = true;
}

// ----------------------------------------------------------------- three ----
const canvas = document.getElementById("gl");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(1080, 1920, false);
renderer.setClearColor(0x000000, 0);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;

const scene = new THREE.Scene();
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.035).texture;

const camera = new THREE.PerspectiveCamera(28, 1080 / 1920, 10, 3000);
camera.position.set(0, 0, 462); // 8 % further than v1: the phone sits clear of the headlines
camera.lookAt(0, 0, 0);

const key = new THREE.DirectionalLight(0xffffff, 2.2); key.position.set(-180, 260, 320); scene.add(key);
const rim = new THREE.DirectionalLight(0xfe720a, 2.6); rim.position.set(260, 60, -220); scene.add(rim);
const fill = new THREE.DirectionalLight(0xb8c4ff, 0.6); fill.position.set(220, -200, 200); scene.add(fill);

// iPhone 15 Pro-like proportions, in millimetres: 70.6 × 146.6 × 8.25.
const W = 70.6, H = 146.6, R = 11.6, DEPTH = 8.25;
function rrShape(w, h, r) {
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.absarc(x + w - r, y + r, r, -Math.PI / 2, 0);
  s.lineTo(x + w, y + h - r); s.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2);
  s.lineTo(x + r, y + h); s.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI);
  s.lineTo(x, y + r); s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5);
  return s;
}
function planarUV(geo) {
  geo.computeBoundingBox();
  const b = geo.boundingBox, pos = geo.attributes.position, uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) - b.min.x) / (b.max.x - b.min.x), (pos.getY(i) - b.min.y) / (b.max.y - b.min.y));
  uv.needsUpdate = true;
  return geo;
}

const titanium = new THREE.MeshPhysicalMaterial({ color: 0x3a3a3f, metalness: 1, roughness: 0.3, clearcoat: 0.35, clearcoatRoughness: 0.25, envMapIntensity: 1.25 });
const backGlass = new THREE.MeshPhysicalMaterial({ color: 0x232327, metalness: 0.35, roughness: 0.55, envMapIntensity: 0.9 });
const frontGlass = new THREE.MeshPhysicalMaterial({ color: 0x050506, metalness: 0, roughness: 0.06, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1 });

const phone = new THREE.Group();
scene.add(phone);
const bevel = 0.9;
const bodyGeo = new THREE.ExtrudeGeometry(rrShape(W - 2 * bevel, H - 2 * bevel, R - bevel), {
  depth: DEPTH - 2 * bevel, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 10, curveSegments: 64,
});
bodyGeo.translate(0, 0, -(DEPTH - 2 * bevel) / 2);
phone.add(new THREE.Mesh(bodyGeo, [backGlass, titanium]));

const front = new THREE.Mesh(new THREE.ShapeGeometry(rrShape(W - 1.2, H - 1.2, R - 0.6), 64), frontGlass);
front.position.z = DEPTH / 2 + 0.02; phone.add(front);

const screenTex = new THREE.CanvasTexture(screenCanvas);
screenTex.colorSpace = THREE.SRGBColorSpace;
screenTex.anisotropy = 8;
const SCR_W = 64.6, SCR_H = 140.0;
const screen = new THREE.Mesh(planarUV(new THREE.ShapeGeometry(rrShape(SCR_W, SCR_H, 9.4), 64)), new THREE.MeshBasicMaterial({ map: screenTex, toneMapped: false }));
screen.position.z = DEPTH / 2 + 0.05; phone.add(screen);
// A faint glass reflection over the display.
const sheen = new THREE.Mesh(new THREE.ShapeGeometry(rrShape(SCR_W, SCR_H, 9.4), 64),
  new THREE.MeshPhysicalMaterial({ color: 0x000000, metalness: 0, roughness: 0.04, transparent: true, opacity: 0.1, envMapIntensity: 1.6 }));
sheen.position.z = DEPTH / 2 + 0.08; phone.add(sheen);

// Side buttons (titanium).
function button(len, x, y) {
  const g = new THREE.CapsuleGeometry(0.75, len, 8, 16);
  const m = new THREE.Mesh(g, titanium); m.position.set(x, y, 0); m.scale.set(1, 1, 2.6); phone.add(m);
}
button(5.5, -W / 2 - 0.15, 44);   // action button
button(11, -W / 2 - 0.15, 29);    // volume up
button(11, -W / 2 - 0.15, 14);    // volume down
button(17, W / 2 + 0.15, 22);     // side button

// Rear camera plateau with three lenses and a flash.
const plateau = new THREE.Mesh(new THREE.ExtrudeGeometry(rrShape(36, 37.5, 8.5), { depth: 0.9, bevelEnabled: true, bevelThickness: 0.35, bevelSize: 0.35, bevelSegments: 4, curveSegments: 32 }),
  new THREE.MeshPhysicalMaterial({ color: 0x2a2a2e, metalness: 0.4, roughness: 0.2, clearcoat: 1, envMapIntensity: 1 }));
plateau.rotation.y = Math.PI; plateau.position.set(W / 2 - 4.5 - 18, H / 2 - 4.5 - 18.75, -DEPTH / 2 - 0.05); phone.add(plateau);
const lensRing = new THREE.MeshPhysicalMaterial({ color: 0x3c3c42, metalness: 1, roughness: 0.25, envMapIntensity: 1.3 });
const lensGlass = new THREE.MeshPhysicalMaterial({ color: 0x07070c, metalness: 0.2, roughness: 0.05, clearcoat: 1, envMapIntensity: 1.5 });
for (const [lx, ly] of [[-8, 8.5], [-8, -8.5], [7.5, 0]]) {
  const ring = new THREE.Mesh(new THREE.CylinderGeometry(6.4, 6.6, 2.2, 48), lensRing);
  ring.rotation.x = Math.PI / 2; ring.position.set(plateau.position.x - lx, plateau.position.y + ly, -DEPTH / 2 - 2.0); phone.add(ring);
  const glass = new THREE.Mesh(new THREE.CircleGeometry(4.6, 48), lensGlass);
  glass.rotation.y = Math.PI; glass.position.set(ring.position.x, ring.position.y, -DEPTH / 2 - 3.12); phone.add(glass);
}
const flash = new THREE.Mesh(new THREE.CircleGeometry(2, 24), new THREE.MeshStandardMaterial({ color: 0xe9e2c8, roughness: 0.4 }));
flash.rotation.y = Math.PI; flash.position.set(plateau.position.x - 7.5, plateau.position.y + 10, -DEPTH / 2 - 1.4); phone.add(flash);

// Phone choreography (pos in mm, rot in radians). Each scene has its own shot —
// Second phone for the couple scene: the same model, its own screen.
const phone2 = phone.clone(true);
const screen2Tex = new THREE.CanvasTexture(screen2Canvas);
screen2Tex.colorSpace = THREE.SRGBColorSpace; screen2Tex.anisotropy = 8;
phone2.traverse((o) => { if (o.isMesh && o.material === screen.material) o.material = new THREE.MeshBasicMaterial({ map: screen2Tex, toneMapped: false }); });
phone2.visible = false; scene.add(phone2);

// v7 framing: the phone sits centred under the headline (top edge ≈ 600 px, bottom ≈ 1760 px,
// about 260 px clear on each side). Every move between scenes is one eased glide.
const STD = [0, -28, -29], NEAR = [0, -27, -16];
const ZOOM = [-((RULL_AT.x / SW) - 0.5) * 64.6, -((0.5 - RULL_AT.y / SH) * 140.0), 300]; // RULL icon at the centre of frame
const SHOTS = [
  [14.4, [140, -330, -200], [0.6, -3.0, 0.28]],   // enters from below, back first
  [15.6, [39, -38, -160], [0.04, -0.24, 0]],      // couple: Hafirull on the right
  [18.7, [39, -36, -150], [0.03, -0.16, 0]],
  [19.6, STD, [0.04, -0.12, 0]],                  // home screen, centred
  [20.95, [0, -28, -24], [0.03, 0.0, 0]],
  [21.65, ZOOM, [0, 0, 0]],                       // push in to the RULL icon
  [22.05, ZOOM, [0, 0, 0]],
  [22.95, STD, [0.04, 0.12, 0]],                  // the app opens, pull back
  [27.05, NEAR, [0.04, -0.12, 0]],                // light → dark
  [27.95, STD, [0.05, 0.2, 0]],                   // dashboard
  [30.55, NEAR, [0.04, 0.07, 0]],
  [31.45, STD, [0.04, -0.22, 0]],                 // accounts
  [34.55, NEAR, [0.03, -0.08, 0]],
  [35.45, STD, [0.05, 0.2, 0]],                   // bills & reminders
  [38.55, NEAR, [0.04, 0.06, 0]],
  [39.45, STD, [0.04, -0.2, 0]],                  // receipts
  [42.55, NEAR, [0.03, -0.06, 0]],
  [43.45, [0, -33, -70], [0.04, 0.22, 0]],        // tax: smaller, under the big number
  [46.55, [0, -32, -60], [0.03, 0.08, 0]],
  [47.45, STD, [0.05, -0.08, 0]],                 // business
  [50.6, [0, -27, -18], [0.04, -0.13, 0]],
];
const SHOTS2 = [
  [14.4, [-140, -330, -200], [0.6, 3.0, -0.28]],
  [15.6, [-39, -38, -160], [0.04, 0.24, 0]],
  [18.7, [-39, -36, -150], [0.03, 0.16, 0]],
  [19.7, [-330, -40, -170], [0.04, 0.9, 0]],      // glides out to the left
];
const WH = 0.3;
const WHIPS = []; // v7: no whip turns
const whipAt = (t) => WHIPS.find(([b]) => t > b - WH && t < b + WH);
function poseFrom(obj, shots, t, floatOn = true) {
  let i = 0; while (i < shots.length - 2 && t > shots[i + 1][0]) i++;
  const [ta, pa, ra] = shots[i], [tb, pb, rb] = shots[i + 1], k = seg(t, ta, tb);
  const close = floatOn ? clamp01(1 - lerp(pa[2], pb[2], k) / 140) : 0;
  const float = Math.sin(t * 0.9) * 0.8 * close, sway = Math.sin(t * 0.6) * 0.006 * close;
  obj.position.set(lerp(pa[0], pb[0], k), lerp(pa[1], pb[1], k) + float, lerp(pa[2], pb[2], k));
  obj.rotation.set(lerp(ra[0], rb[0], k), lerp(ra[1], rb[1], k) + sway, lerp(ra[2], rb[2], k));
}
function posePhone2(t) {
  phone2.visible = t >= SHOTS2[0][0] && t < SHOTS2.at(-1)[0];
  if (phone2.visible) poseFrom(phone2, SHOTS2, t);
}
// Closing: one eased 360° turn. The phone turns 270° (edge-on), then the official
// wordmark turns in through the last 90°, so the phone "becomes" the logo.
const SPIN = { a: 50.6, b: 53.0, p: [0, 3, -140] };
const spinK = (t) => seg(t, SPIN.a, SPIN.b);
// Then the wordmark flips 180° into the favicon (swap at 90°, edge-on).
const FLIP = { a: 54.2, b: 55.0 };
function posePhone(t) {
  const visible = t >= SHOTS[0][0] && spinK(t) < 0.75;
  phone.visible = visible;
  if (!visible) return;
  const last = SHOTS.at(-1);
  if (t > SPIN.a) {
    const m = seg(t, SPIN.a, SPIN.a + 1.4), turn = spinK(t) * Math.PI * 2;
    phone.position.set(0, lerp(last[1][1], SPIN.p[1], m), lerp(last[1][2], SPIN.p[2], m));
    phone.rotation.set(lerp(last[2][0], 0, m), lerp(last[2][1], 0, m) + turn, lerp(last[2][2], 0, m));
    return;
  }
  poseFrom(phone, SHOTS, t, !(t > 20.95 && t < 22.95));
  const w = whipAt(t);
  if (w) {
    const u = clamp01((t - (w[0] - WH)) / (2 * WH)), k = seg(t, w[0] - WH, w[0] + WH);
    if (w[1] === "spin") phone.rotation.y += k * Math.PI * 2 * w[2];
    if (w[1] === "flip") phone.rotation.x += k * Math.PI * 2 * w[2];
    if (w[1] === "zoom") { phone.position.z += 340 * Math.sin(Math.PI * u) ** 2; phone.rotation.z += 0.25 * Math.sin(Math.PI * u); }
    if (w[1] === "glide") { phone.position.y -= 22 * Math.sin(Math.PI * u); phone.rotation.y += 0.35 * Math.sin(Math.PI * u) * w[2]; }
    if (w[1] === "rise") phone.position.y += (u < 0.5 ? 520 * (2 * u) ** 2 : -520 * (1 - (2 * u - 1)) ** 2) * w[2];
    if (w[1] === "slide") phone.position.x += (u < 0.5 ? -700 * (2 * u) ** 2 : 700 * (1 - (2 * u - 1)) ** 2) * w[2];
  }
}

// Receipts scene: four demonstration paper receipts float around the phone, then fly
// into its screen one by one while the app's receipt library scrolls into view.
const PAPERS_V6 = [
  { id: "fuel", p: [-32, 18, 85], r: [0.1, 0.45, 0.2] },
  { id: "dinner", p: [32, 10, 110], r: [-0.08, -0.5, -0.16] },
  { id: "home", p: [-30, -44, 100], r: [0.12, 0.38, -0.12] },
  { id: "breakfast", p: [31, -58, 90], r: [-0.1, -0.32, 0.22] },
];
const PAPERS = []; // v7: no floating paper receipts
const paperGroup = new THREE.Group(); scene.add(paperGroup);
async function loadPapers() {
  const loader = new THREE.TextureLoader();
  for (const pp of PAPERS) {
    const tex = await loader.loadAsync(`../assets/receipt-${pp.id}.png`);
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    const w = 27, h = (w * tex.image.height) / tex.image.width;
    pp.mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false, side: THREE.DoubleSide }));
    paperGroup.add(pp.mesh);
  }
}
const _target = new THREE.Vector3();
function updatePapers(t) {
  paperGroup.visible = t > 34.0 && t < 36.8;
  if (!paperGroup.visible) return;
  PAPERS.forEach((pp, i) => {
    const m = pp.mesh, appear = seg(t, 34.15 + i * 0.12, 34.75 + i * 0.12);
    const fly = seg(t, 35.25 + i * 0.25, 35.95 + i * 0.25);
    const dx = Math.sin(t * 1.1 + i * 1.7) * 4, dy = Math.cos(t * 0.9 + i) * 4;
    _target.set(0, 18 - i * 10, DEPTH / 2 + 1); phone.localToWorld(_target);
    m.position.set(lerp(pp.p[0] + dx, _target.x, fly), lerp(pp.p[1] + dy + (1 - appear) * -40, _target.y, fly), lerp(pp.p[2], _target.z, fly));
    m.rotation.set(lerp(pp.r[0] + Math.sin(t + i) * 0.08, phone.rotation.x, fly), lerp(pp.r[1], phone.rotation.y, fly), lerp(pp.r[2] + Math.cos(t * 0.8 + i) * 0.06, phone.rotation.z, fly));
    m.scale.setScalar(lerp(0.6, 1, appear) * lerp(1, 0.32, fly));
    m.material.opacity = Math.min(appear, 1 - seg(t, 35.75 + i * 0.25, 35.95 + i * 0.25));
  });
}

// Cards that rise out of the screen: a crop of a real recorded frame, lifted towards
// the camera while the screen behind dims. rect = CSS px of the 393 × 852 app view.
const POPS = []; // v7: no cards rising out of the screen
const popGroup = new THREE.Group(); phone.add(popGroup);
const popTex = {}; // one texture per card (a GPU texture cannot change size)
const popMat = new THREE.MeshBasicMaterial({ transparent: true, toneMapped: false });
const popMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), popMat); popGroup.add(popMesh);
const glowCanvas = document.createElement("canvas"); glowCanvas.width = glowCanvas.height = 256;
{
  const g = glowCanvas.getContext("2d"), r = g.createRadialGradient(128, 128, 10, 128, 128, 128);
  r.addColorStop(0, "rgba(254,114,10,0.55)"); r.addColorStop(1, "rgba(254,114,10,0)");
  g.fillStyle = r; g.fillRect(0, 0, 256, 256);
}
const glowMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(glowCanvas), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
popGroup.add(glowMesh); glowMesh.position.z = -0.4;
let popKey = "";
async function updatePop(t) {
  const p = POPS.find((x) => t > x.a && t < x.b);
  const lift = p ? Math.min(seg(t, p.a, p.a + 0.55), 1 - seg(t, p.b - 0.5, p.b)) : 0;
  popGroup.visible = lift > 0.001;
  screen.material.color.setScalar(lerp(1, 0.5, lift));
  if (!p) return;
  const [x, y, w, h] = p.rect;
  if (popKey !== p.clip) {
    const img = await loadImg(frameFile(p.clip, p.ct));
    const popCanvas = document.createElement("canvas");
    popCanvas.width = w * 2; popCanvas.height = h * 2;
    const c = popCanvas.getContext("2d");
    c.clearRect(0, 0, w * 2, h * 2); c.save(); roundRect(c, 2, 2, w * 2 - 4, h * 2 - 4, 34); c.clip();
    c.drawImage(img, x, y, w, h, 0, 0, w * 2, h * 2); c.restore();
    c.strokeStyle = "rgba(254,114,10,0.85)"; c.lineWidth = 3; roundRect(c, 2, 2, w * 2 - 4, h * 2 - 4, 34); c.stroke();
    popTex[p.clip] ??= new THREE.CanvasTexture(popCanvas);
    popTex[p.clip].colorSpace = THREE.SRGBColorSpace; popTex[p.clip].anisotropy = 8;
    popMat.map = popTex[p.clip]; popMat.needsUpdate = true; popKey = p.clip;
  }
  const wm = (w / 393) * SCR_W, hm = (h / 852) * SCR_H;
  popGroup.position.set(((x + w / 2) / 393 - 0.5) * SCR_W, (0.5 - (y + h / 2) / 852) * SCR_H, DEPTH / 2 + 0.3 + lift * 26);
  popGroup.scale.setScalar(1 + 0.12 * lift);
  popGroup.rotation.set(-0.05 * lift, 0, 0);
  popMesh.scale.set(wm, hm, 1); popMat.opacity = Math.min(1, lift * 3);
  glowMesh.scale.set(wm * 1.5, hm * 2.6, 1); glowMesh.material.opacity = lift;
}

// -------------------------------------------------------------------- UI ----
const ui = document.getElementById("ui");
const el = (html, cls, top, extra = "") => {
  const d = document.createElement("div");
  d.className = `abs ${cls}`; d.style.top = `${top}px`; d.style.cssText += extra; d.innerHTML = html; ui.appendChild(d); return d;
};
const show = (node, o, dy = 0, scale = 1, blur = 0) => {
  node.style.opacity = o.toFixed(3);
  node.style.transform = `translateY(${dy.toFixed(2)}px) scale(${scale.toFixed(4)})`;
  node.style.filter = blur > 0.05 ? `blur(${blur.toFixed(2)}px)` : "none";
  node.style.visibility = o < 0.002 ? "hidden" : "visible";
};
/** Fade + rise in, fade + lift out. */
function textAt(node, t, a, b, rise = 34) {
  const kin = seg(t, a, a + 0.7), kout = seg(t, b - 0.5, b);
  show(node, Math.min(kin, 1 - kout), (1 - kin) * rise - kout * 24, 1, (1 - kin) * 8 + kout * 6);
}

const N = {};
function buildUI() {
  // Scene 1 · the problem
  N.line = document.createElement("div"); N.line.id = "line"; ui.appendChild(N.line);
  N.p1 = el("SALARY.", "word", 610); N.p2 = el("BILLS.", "word", 760); N.p3 = el("SAVINGS.", "word", 910); N.p4 = el('TAX.', "word o", 1060);
  N.q1 = el("IT'S TIME TO", "kicker", 820); N.q2 = el("TAKE CONTROL.", "head", 880, "font-size:104px");

  // Scene 2 · the story
  N.story = el("The story behind RULL", "kicker", 640);
  N.n1 = nameLine("HAFIRULL IMAN", 820, [4, 5, 6, 7]);
  N.n2 = nameLine("NURUL ATIQAH", 960, [2, 3, 4]);
  N.target = nameLine("RULL", 870, [0, 1, 2, 3], true);
  N.wordmark = document.createElement("img"); N.wordmark.id = "wordmark"; N.wordmark.src = "../assets/rull-wordmark-dark.png"; ui.appendChild(N.wordmark);
  N.rulLine = el("", "rulline", 1000);
  N.rul = ["REVENUE", "UTILITY", "LIQUIDITY", "LEGACY"].map((w, i) => {
    const d = document.createElement("span"); d.className = "rw";
    d.innerHTML = `${i ? '<i>·</i>' : ""}<b>${w[0]}</b>${w.slice(1)}`; N.rulLine.appendChild(d); return d;
  });

  // v7 feature tour: kicker + two-line headline at the top, phone centred below.
  const H = (k, h, top = 230) => [el(k, "kicker", 168), el(h, "head", top)];
  [N.k1, N.h1] = H("For couples", 'Two of you.<br><span class="o">One RULL.</span>');
  N.s1 = el("Each with your own dashboard and accounts.", "sub", 418);
  N.w1 = el("Atiqah", "who", 1676, "left:0;right:auto;width:540px;padding-left:108px;text-align:left");
  N.w2 = el("Hafirull", "who", 1676, "left:auto;right:0;width:540px;padding-right:108px;text-align:right");
  [N.k2, N.h2] = H("On your iPhone", 'Right on your<br><span class="o">home screen.</span>');
  [N.k3, N.h3] = H("Light &amp; dark", 'Day or night,<br><span class="o">your way.</span>');
  [N.k4, N.h4] = H("Dashboard", 'Everything<br><span class="o">at a glance.</span>');
  [N.k5, N.h5] = H("Accounts", 'Every ringgit,<br><span class="o">every account.</span>');
  N.chips = el(["BANK", "SAVINGS", "CASH", "E-WALLET"].map((x) => `<span class="chip">${x}</span>`).join(""), "chips", 418);
  [N.k6, N.h6] = H("Bills &amp; reminders", 'Never miss<br><span class="o">a bill.</span>');
  [N.k7, N.h7] = H("Receipts", 'Snap it.<br><span class="o">Or upload it.</span>');
  [N.k8, N.h8] = H("Malaysian tax · YA 2025", "Be ready for<br>tax season.");
  N.big = el("", "bignum", 404); N.bigL = el("Estimated refund", "kicker", 548, "font-size:26px");
  [N.k9, N.h9] = H("Business", 'Got a business?<br><span class="o">One tap.</span>');
  N.pill = el('<span class="pill"><span id="pp">PERSONAL</span><span class="o">→</span><span id="pb">BUSINESS</span></span>', "", 418);
  // Only the tour's own text starts hidden (the story's RUL line must keep its container visible).
  for (const k of ["k1", "h1", "s1", "w1", "w2", "k2", "h2", "k3", "h3", "k4", "h4", "k5", "h5", "chips", "k6", "h6", "k7", "h7", "k8", "h8", "big", "bigL", "k9", "h9", "pill"]) N[k].style.opacity = "0";

  // Scene 8 · closing, everything on the vertical centre line (y ≈ 935)
  N.endWrap = document.createElement("div"); N.endWrap.className = "flipwrap"; ui.appendChild(N.endWrap);
  N.endMark = document.createElement("img"); N.endMark.src = "../assets/rull-wordmark-dark.png"; N.endMark.className = "endmark"; N.endWrap.appendChild(N.endMark);
  N.favicon = document.createElement("img"); N.favicon.src = "../assets/pwa-512.png"; N.favicon.className = "favicon"; N.endWrap.appendChild(N.favicon);
  // Lockup: favicon on the left, the official wordmark's RULL letters on the right
  // (same artwork, clipped to its letters; letters span 33.3–98.4 % of its width).
  N.endLetters = document.createElement("img"); N.endLetters.src = "../assets/rull-wordmark-dark.png"; N.endLetters.className = "endmark"; N.endWrap.appendChild(N.endLetters);
}

function nameLine(text, top, keep, big = false) {
  const d = document.createElement("div");
  d.className = "name"; d.style.top = `${top}px`; d.style.left = "0"; d.style.right = "0"; d.style.textAlign = "center";
  if (big) { d.style.fontSize = "150px"; d.style.fontWeight = "800"; d.style.letterSpacing = ".04em"; d.style.visibility = "hidden"; }
  d.innerHTML = [...text].map((ch) => `<span>${ch === " " ? "&nbsp;" : ch}</span>`).join("");
  ui.appendChild(d);
  const spans = [...d.children];
  return { d, spans, keep, rects: null };
}
// Where the official wordmark's "RULL" letters sit (measured on the supplied artwork:
// letters span 33.3–98.4 % of its width and 17.6–83 % of its height).
const WM = { top: 742, left: 540 - 364, width: 728, height: 728 * 144 / 607 };
const LOGO_LETTERS = { cx: WM.left + WM.width * (0.333 + 0.984) / 2, cy: WM.top + WM.height * (0.176 + 0.83) / 2, w: WM.width * (0.984 - 0.333) };
function measure() {
  for (const k of ["n1", "n2", "target"]) N[k].rects = N[k].spans.map((s) => s.getBoundingClientRect());
  const r = N.target.rects;
  N.tgt = { cx: (r[0].left + r[3].right) / 2, cy: (r[0].top + r[0].bottom) / 2, w: r[3].right - r[0].left };
}

function updateUI(t) {
  // ---------- 0–5 s: SALARY. BILLS. SAVINGS. TAX. → IT'S TIME TO TAKE CONTROL.
  const lineIn = seg(t, 0.15, 1.1), lineOut = seg(t, 2.85, 3.3), lineGone = seg(t, 4.55, 5.0);
  N.line.style.opacity = (Math.min(lineIn * 1.2, 1) * (1 - lineGone)).toFixed(3);
  N.line.style.top = `${lerp(1230, 1080, lineOut)}px`;
  N.line.style.transform = `scaleX(${(lerp(0, 1, lineIn) * lerp(1, 0.32, lineOut)).toFixed(4)})`;
  [[N.p1, 0.5], [N.p2, 1.0], [N.p3, 1.5], [N.p4, 2.0]].forEach(([n, a]) => {
    const kin = seg(t, a, a + 0.6), kout = seg(t, 2.75, 3.25);
    show(n, Math.min(kin, 1 - kout), (1 - kin) * 40 - kout * 30, lerp(1.06, 1, kin), (1 - kin) * 10 + kout * 8);
    n.style.letterSpacing = `${lerp(0.14, 0.02, kin).toFixed(3)}em`;
  });
  textAt(N.q1, t, 3.25, 4.95, 24);
  const qin = seg(t, 3.45, 4.2), qout = seg(t, 4.5, 4.98);
  show(N.q2, Math.min(qin, 1 - qout), (1 - qin) * 30, lerp(0.94, 1, qin) * lerp(1, 1.04, qout), (1 - qin) * 10 + qout * 10);

  // ---------- 5–15 s: the names become RULL
  textAt(N.story, t, 5.15, 9.2, 20);
  const nm = [N.n1, N.n2];
  nm.forEach((line, li) => {
    line.d.style.visibility = t > 4.9 && t < 10.9 ? "visible" : "hidden";
    line.spans.forEach((s, i) => {
      const kept = line.keep.includes(i);
      const a = 5.2 + li * 0.35 + i * 0.045;
      const kin = seg(t, a, a + 0.75);
      if (!kept) {
        const kout = seg(t, 6.8 + i * 0.03, 7.75 + i * 0.03);
        s.style.opacity = (kin * (1 - kout)).toFixed(3);
        s.style.transform = `translate(0px, ${((1 - kin) * 30 + kout * (li ? 40 : -40)).toFixed(2)}px)`;
        s.style.filter = kout > 0.01 ? `blur(${(kout * 10).toFixed(2)}px)` : "none";
        s.style.color = "#fff";
        return;
      }
      // Kept letters turn orange, then glide into one RULL.
      const orange = seg(t, 6.7, 7.4);
      s.style.color = `rgb(${Math.round(lerp(255, 254, orange))},${Math.round(lerp(255, 114, orange))},${Math.round(lerp(255, 10, orange))})`;
      const from = line.rects[i];
      const ti = li === 0 ? line.keep.indexOf(i) : line.keep.indexOf(i); // R U L (L) → slots 0..3
      const to = N.target.rects[ti];
      const k = seg(t, 7.85 + (li ? 0.12 : 0), 9.35);
      const sc = lerp(1, to.height / from.height, k);
      const dx = lerp(0, to.left + to.width / 2 - (from.left + from.width / 2), k);
      const dy = lerp(0, to.top + to.height / 2 - (from.top + from.height / 2), k);
      // Slide right to sit on the wordmark's letters, then hand over to the official logo.
      const toLogo = seg(t, 9.55, 10.45);
      const s2 = LOGO_LETTERS.w / N.tgt.w;
      const tcx = to.left + to.width / 2, tcy = to.top + to.height / 2;
      const lx = LOGO_LETTERS.cx + (tcx - N.tgt.cx) * s2 - tcx, ly = LOGO_LETTERS.cy + (tcy - N.tgt.cy) * s2 - tcy;
      s.style.transform = `translate(${(dx + toLogo * lx).toFixed(2)}px, ${(dy + (1 - kin) * 30 + toLogo * ly).toFixed(2)}px) scale(${(sc * lerp(1, s2, toLogo)).toFixed(4)})`;
      s.style.fontWeight = "800";
      const merge = li === 1 ? seg(t, 8.6, 9.4) : 0;
      const handover = seg(t, 10.05, 10.6);
      s.style.opacity = (kin * (1 - merge) * (1 - handover)).toFixed(3);
      s.style.filter = "none";
      s.style.textShadow = `0 0 ${(seg(t, 9.0, 9.4) * (1 - seg(t, 9.6, 10.4)) * 40).toFixed(1)}px rgba(254,114,10,.8)`;
    });
  });
  // Official wordmark: letters cross-fade in, the mark wipes in from the left.
  const wmIn = seg(t, 10.05, 10.7), wmOut = seg(t, 14.1, 14.6);
  N.wordmark.style.top = `${WM.top - wmOut * 60}px`;
  N.wordmark.style.opacity = (wmIn * (1 - wmOut)).toFixed(3);
  N.wordmark.style.clipPath = `inset(0 0 0 ${(lerp(30, 0, seg(t, 10.05, 11.0))).toFixed(2)}%)`;
  N.wordmark.style.visibility = t > 10.0 && t < 14.7 ? "visible" : "hidden";
  N.wordmark.style.transform = `scale(${lerp(0.96, 1, wmIn).toFixed(4)})`;
  N.rul.forEach((d, i) => {
    const a = 10.95 + i * 0.32, kin = seg(t, a, a + 0.65), kout = seg(t, 13.95, 14.5);
    d.style.display = "inline-block";
    show(d, Math.min(kin, 1 - kout), (1 - kin) * 26 - kout * 20, 1, (1 - kin) * 6);
  });

  // ---------- 15–50.6 s: v7 feature tour
  const pair = (k, h, a, b) => { textAt(N[k], t, a, b - 0.05); textAt(N[h], t, a + 0.1, b); };
  pair("k1", "h1", 15.5, 18.85); textAt(N.s1, t, 15.8, 18.8, 20); textAt(N.w1, t, 16.0, 18.7, 14); textAt(N.w2, t, 16.1, 18.7, 14);
  pair("k2", "h2", 19.2, 21.15);
  pair("k3", "h3", 23.6, 27.35);
  pair("k4", "h4", 27.6, 30.85);
  pair("k5", "h5", 31.1, 34.85);
  [...N.chips.children].forEach((c, i) => { // the account types the app groups by
    const kin = seg(t, 31.6 + i * 0.22, 32.0 + i * 0.22), kout = seg(t, 34.4, 34.85);
    c.style.opacity = Math.min(kin, 1 - kout).toFixed(3);
    c.style.transform = `translateY(${((1 - kin) * 22).toFixed(1)}px)`;
  });
  N.chips.style.opacity = t > 31.5 && t < 34.9 ? "1" : "0";
  pair("k6", "h6", 35.1, 38.85);
  pair("k7", "h7", 39.1, 42.85);
  pair("k8", "h8", 43.1, 46.85);
  textAt(N.big, t, 43.3, 46.9, 20); textAt(N.bigL, t, 43.5, 46.85, 14);
  const refund = 2585.67 * seg(t, 43.5, 45.3); // the app's own estimate for the demo data
  N.big.textContent = "RM " + refund.toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  pair("k9", "h9", 47.1, 50.35); textAt(N.pill, t, 47.4, 50.3, 18);
  const biz = seg(t, 48.6, 49.1); // the recorded switch tap lands at ≈48.7 s
  const pp = document.getElementById("pp"), pb = document.getElementById("pb");
  pp.style.color = `rgba(255,255,255,${lerp(1, 0.45, biz).toFixed(3)})`;
  pb.style.color = biz > 0.5 ? "#fe720a" : `rgba(255,255,255,${lerp(0.45, 1, biz * 2).toFixed(3)})`;

  // ---------- 50.6–60 s: phone → wordmark (360° turn) → favicon (flip) → lockup
  const k = spinK(t), deg = k * 360 - 360; // wordmark angle: −90° → 0° over the last quarter turn
  const f = seg(t, FLIP.a, FLIP.b), fdeg = f * 180;
  const wmOn = k >= 0.75 && f < 0.5, favOn = f >= 0.5;
  N.endMark.style.visibility = wmOn ? "visible" : "hidden";
  N.endMark.style.transform = `rotateY(${(f > 0 ? fdeg : deg).toFixed(3)}deg) scale(${lerp(0.88, 1, clamp01((k - 0.75) / 0.25)).toFixed(4)})`;
  N.favicon.style.visibility = favOn ? "visible" : "hidden";
  // Favicon (300 px) → 200 px tile on the left; letters wipe in on the right; lockup centred.
  const L = seg(t, 55.35, 56.25), lw = seg(t, 55.6, 56.45);
  const TILE = 200, GAP = 48, LET_W = 728 * (0.984 - 0.333), x0 = (1080 - (TILE + GAP + LET_W)) / 2;
  const tileDx = x0 + TILE / 2 - 540, lettersDx = x0 + TILE + GAP - 728 * 0.333 - (540 - 364);
  N.favicon.style.transform = `translateX(${(tileDx * L).toFixed(2)}px) rotateY(${(fdeg - 180).toFixed(3)}deg) scale(${lerp(1, TILE / 300, L).toFixed(4)})`;
  N.endLetters.style.visibility = lw > 0.001 ? "visible" : "hidden";
  N.endLetters.style.opacity = Math.min(1, lw * 1.6).toFixed(3);
  N.endLetters.style.transform = `translateX(${(lettersDx + (1 - lw) * 40).toFixed(2)}px)`;
  N.endLetters.style.clipPath = `inset(0 ${lerp(66.7, 1.6, lw).toFixed(2)}% 0 33.3%)`;

  // Glow follows the hero: logo (scene 2/8) or phone.
  const glowLogo = inOut(t, 9.6, 14.6, 1.0, 0.6) * 0.75 + inOut(t, 52.0, 61, 1.0, 0.5) * 0.85;
  const glowPhone = inOut(t, 15.0, 52.2, 1.2, 0.8) * (1 - 0.7 * inOut(t, 20.6, 22.9, 0.5, 0.5)); // dimmer while zoomed in
  document.getElementById("glow").style.opacity = Math.max(glowLogo, glowPhone).toFixed(3);
  document.getElementById("glow").style.top = `${t < 15 ? 860 : lerp(1130, 935, seg(t, SPIN.a, SPIN.b))}px`;
  // Fade in from black at the start, out at the very end.
  document.getElementById("fade").style.opacity = Math.max(1 - seg(t, 0, 0.5), seg(t, 59.55, 60.0)).toFixed(3);
}

// ---------------------------------------------------------------- render ----
let ready;
window.stageReady = (ready = (async () => {
  await Promise.all(["400", "500", "600", "700", "800", "900"].map((w) => document.fonts.load(`${w} 60px "Inter Display"`)));
  await document.fonts.load('600 33px Inter');
  buildUI();
  await Promise.all([...document.images].map((im) => im.decode().catch(() => {})));
  measure();
  await loadClips();
  await loadPapers();
  return true;
})());

window.renderFrame = async (f) => {
  await ready;
  const t = f / FPS;
  posePhone(t); posePhone2(t);
  if (phone.visible) { await drawScreen(t); await updatePop(t); }
  if (phone2.visible) await drawScreen2(t);
  updatePapers(t);
  // Motion blur stand-in during whip turns.
  const w = whipAt(t), blur = w && !["flash", "glide"].includes(w[1]) ? Math.sin(Math.PI * seg(t, w[0] - WH, w[0] + WH)) * 7 : 0;
  const fl = w && w[1] === "flash" ? Math.max(0, 1 - Math.abs(t - w[0]) / 0.28) ** 2 : 0;
  document.getElementById("flash").style.opacity = (fl * 0.92).toFixed(3);
  canvas.style.filter = blur > 0.1 ? `blur(${blur.toFixed(2)}px)` : "none";
  updateUI(t);
  renderer.render(scene, camera);
  return t;
};
window.FPS = FPS;
window.TOTAL_FRAMES = DURATION * FPS;

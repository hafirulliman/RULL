// RULL commercial: deterministic 60 s stage (1080 × 1920, 30 fps).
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
const XFADE = 0.22;
const clips = {};
async function loadClips() {
  SEGMENTS = (await (await fetch("./timeline.json")).json()).segments;
  for (const s of SEGMENTS) {
    const meta = await (await fetch(`../build/footage/${s.clip}/meta.json`)).json();
    // "skip": frames cut from the footage (e.g. the 2-frame flash while a workspace swaps).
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

function drawStatusBar(c) {
  c.save();
  c.fillStyle = "#ffffff";
  c.font = "600 33px Inter";
  c.textBaseline = "alphabetic";
  c.textAlign = "center";
  c.fillText("9:41", 132, 74);
  // signal
  for (let i = 0; i < 4; i++) { const h = 9 + i * 5; roundRect(c, 560 + i * 10, 70 - h, 7, h, 2); c.fill(); }
  // wi-fi (three arcs)
  c.strokeStyle = "#fff"; c.lineWidth = 4.2; c.lineCap = "round";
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

async function drawScreen(t) {
  // Which segment(s) are visible, with a short crossfade at the joins.
  let i = SEGMENTS.findIndex((s) => t < s.b);
  if (i < 0) i = SEGMENTS.length - 1;
  const cur = SEGMENTS[i];
  const layers = [{ s: cur, alpha: 1 }];
  const prev = SEGMENTS[i - 1];
  if (prev && t < cur.a + XFADE) layers.unshift({ s: prev, alpha: 1 }), (layers[1].alpha = seg(t, cur.a - XFADE, cur.a + XFADE));
  const imgs = await Promise.all(layers.map((l) => loadImg(frameFile(l.s.clip, clipTime(l.s, t)))));
  sctx.globalAlpha = 1;
  sctx.fillStyle = "#131315"; sctx.fillRect(0, 0, SW, SH);
  layers.forEach((l, k) => { sctx.globalAlpha = l.alpha; sctx.drawImage(imgs[k], 0, 0, SW, SH); });
  sctx.globalAlpha = 1;
  // Touch indicators and camera flash, from the logged events of the visible clip.
  for (const l of layers) {
    const ct = clipTime(l.s, t), sp = speedOf(l.s);
    for (const e of clips[l.s.clip].events) {
      if (e.type === "tap") {
        const dt = (ct - e.t) / sp; // seconds of screen time since the tap
        if (dt > -0.12 && dt < 0.55) {
          const k = clamp01((dt + 0.12) / 0.67);
          const r = lerp(26, 64, ease(k));
          sctx.globalAlpha = l.alpha * (dt < 0 ? clamp01((dt + 0.12) / 0.12) : 1 - clamp01(dt / 0.55)) * 0.85;
          sctx.fillStyle = "rgba(255,255,255,0.22)"; sctx.beginPath(); sctx.arc(e.x * 2, e.y * 2, r, 0, Math.PI * 2); sctx.fill();
          sctx.strokeStyle = "rgba(255,255,255,0.75)"; sctx.lineWidth = 3; sctx.stroke();
          sctx.globalAlpha = 1;
        }
      }
      if (e.type === "mark" && e.label === "shutter") {
        const dt = (ct - e.t) / sp;
        if (dt > -0.05 && dt < 0.35) { sctx.globalAlpha = l.alpha * (1 - clamp01(dt / 0.35)); sctx.fillStyle = "#fff"; sctx.fillRect(0, 0, SW, SH); sctx.globalAlpha = 1; }
      }
    }
  }
  drawStatusBar(sctx);
  screenTex.needsUpdate = true;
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

// Phone choreography: eased between keyframes (pos in mm, rot in radians).
const KEYS = [
  { t: 14.4, p: [0, -330, -80], r: [0.6, -3.0, 0.28] },
  { t: 16.4, p: [0, -20, 0], r: [0.05, -0.3, 0.0] },
  { t: 22.6, p: [0, -20, 0], r: [0.03, -0.1, 0] },
  { t: 23.7, p: [0, -20, 10], r: [0.05, 0.27, -0.01] },
  { t: 29.6, p: [0, -20, 10], r: [0.04, 0.14, 0] },
  { t: 30.6, p: [0, -22, 22], r: [0.06, -0.21, 0.01] },
  { t: 38.6, p: [0, -22, 22], r: [0.04, -0.08, 0] },
  { t: 39.6, p: [0, -20, 18], r: [0.03, 0.22, 0] },
  { t: 45.6, p: [0, -20, 18], r: [0.03, 0.1, 0] },
  { t: 46.6, p: [0, -20, 12], r: [0.06, -0.24, 0.01] },
  { t: 52.6, p: [0, -20, 12], r: [0.04, -0.13, 0] },
];
// Closing: one eased 360° turn. The phone turns 270° (edge-on), then the official
// wordmark turns in through the last 90°, so the phone "becomes" the logo.
const SPIN = { a: 52.6, b: 55.0, p: [0, 3, -140] };
const spinK = (t) => seg(t, SPIN.a, SPIN.b);
// Then the wordmark flips 180° into the favicon (swap at 90°, edge-on).
const FLIP = { a: 56.2, b: 57.0 };
function posePhone(t) {
  const visible = t >= KEYS[0].t && spinK(t) < 0.75;
  phone.visible = visible;
  if (!visible) return;
  if (t > SPIN.a) {
    const A = KEYS.at(-1), m = seg(t, SPIN.a, SPIN.a + 1.4), turn = spinK(t) * Math.PI * 2;
    phone.position.set(0, lerp(A.p[1], SPIN.p[1], m), lerp(A.p[2], SPIN.p[2], m));
    phone.rotation.set(lerp(A.r[0], 0, m), lerp(A.r[1], 0, m) + turn, lerp(A.r[2], 0, m));
    return;
  }
  let i = 0; while (i < KEYS.length - 2 && t > KEYS[i + 1].t) i++;
  const A = KEYS[i], B = KEYS[i + 1], k = seg(t, A.t, B.t);
  const float = Math.sin(t * 0.9) * 1.6, sway = Math.sin(t * 0.6) * 0.012;
  phone.position.set(lerp(A.p[0], B.p[0], k), lerp(A.p[1], B.p[1], k) + float, lerp(A.p[2], B.p[2], k));
  phone.rotation.set(lerp(A.r[0], B.r[0], k), lerp(A.r[1], B.r[1], k) + sway, lerp(A.r[2], B.r[2], k));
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
  N.p1 = el("PERSONAL.", "word", 700); N.p2 = el("BUSINESS.", "word", 860); N.p3 = el('TAX.', "word o", 1020);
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

  // App scenes
  N.h3 = el("EVERYTHING AT<br>A GLANCE.", "head", 230); N.k3 = el("Dashboard", "kicker", 168);
  N.h4 = el("ONE APP.<br>SEPARATE FINANCES.", "head", 230); N.k4 = el("Workspaces", "kicker", 168);
  N.pill = el('<span class="pill"><span id="pp">PERSONAL</span><span class="o">→</span><span id="pb">BUSINESS</span></span>', "", 418);
  N.h5a = el("EVERY RECEIPT<br>MATTERS.", "head", 230); N.k5 = el("Receipts", "kicker", 168);
  N.h5b = el('CAPTURE. SAVE.<br><span class="o">ORGANISE.</span>', "head", 230);
  N.h6a = el("BE READY FOR<br>TAX SEASON.", "head", 230); N.k6 = el("Malaysian tax · YA 2025", "kicker", 168);
  N.h6b = el('BUILT FOR MALAYSIAN<br><span class="o">FINANCES.</span>', "head", 230);
  N.h7 = el("YOUR NUMBERS.<br>CLEARLY PRESENTED.", "head", 230); N.k7 = el("Reports", "kicker", 168);
  N.s7 = el("Profit &amp; loss · Comparison · Cash flow · PDF / Excel / CSV", "note", 418, "font-size:28px;color:#a4a4ad");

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
  // ---------- 0–5 s: PERSONAL. BUSINESS. TAX. → IT'S TIME TO TAKE CONTROL.
  const lineIn = seg(t, 0.15, 1.1), lineOut = seg(t, 2.85, 3.3), lineGone = seg(t, 4.55, 5.0);
  N.line.style.opacity = (Math.min(lineIn * 1.2, 1) * (1 - lineGone)).toFixed(3);
  N.line.style.top = `${lerp(1230, 1080, lineOut)}px`;
  N.line.style.transform = `scaleX(${(lerp(0, 1, lineIn) * lerp(1, 0.32, lineOut)).toFixed(4)})`;
  [[N.p1, 0.55], [N.p2, 1.2], [N.p3, 1.85]].forEach(([n, a]) => {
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

  // ---------- 15–53 s: app scenes
  textAt(N.k3, t, 15.9, 22.7); textAt(N.h3, t, 16.0, 22.8);
  textAt(N.k4, t, 23.25, 29.7); textAt(N.h4, t, 23.35, 29.8);
  textAt(N.pill, t, 23.8, 29.6, 18);
  const biz = seg(t, 24.7, 25.2);
  const pp = document.getElementById("pp"), pb = document.getElementById("pb");
  pp.style.color = `rgba(255,255,255,${lerp(1, 0.45, biz).toFixed(3)})`;
  pb.style.color = biz > 0.5 ? "#fe720a" : `rgba(255,255,255,${lerp(0.45, 1, biz * 2).toFixed(3)})`;
  textAt(N.k5, t, 30.3, 38.7); textAt(N.h5a, t, 30.4, 34.7); textAt(N.h5b, t, 34.9, 38.8);
  textAt(N.k6, t, 39.3, 45.7); textAt(N.h6a, t, 39.4, 42.8); textAt(N.h6b, t, 43.0, 45.8);
  textAt(N.k7, t, 46.3, 52.4); textAt(N.h7, t, 46.4, 52.5); textAt(N.s7, t, 46.9, 52.3, 18);

  // ---------- 52.6–60 s: phone → wordmark (360° turn) → favicon (flip)
  const k = spinK(t), deg = k * 360 - 360; // wordmark angle: −90° → 0° over the last quarter turn
  const f = seg(t, FLIP.a, FLIP.b), fdeg = f * 180;
  const wmOn = k >= 0.75 && f < 0.5, favOn = f >= 0.5;
  N.endMark.style.visibility = wmOn ? "visible" : "hidden";
  N.endMark.style.transform = `rotateY(${(f > 0 ? fdeg : deg).toFixed(3)}deg) scale(${lerp(0.88, 1, clamp01((k - 0.75) / 0.25)).toFixed(4)})`;
  N.favicon.style.visibility = favOn ? "visible" : "hidden";
  // Favicon (300 px) → 200 px tile on the left; letters wipe in on the right; lockup centred.
  const L = seg(t, 57.35, 58.25), lw = seg(t, 57.6, 58.45);
  const TILE = 200, GAP = 48, LET_W = 728 * (0.984 - 0.333), x0 = (1080 - (TILE + GAP + LET_W)) / 2;
  const tileDx = x0 + TILE / 2 - 540, lettersDx = x0 + TILE + GAP - 728 * 0.333 - (540 - 364);
  N.favicon.style.transform = `translateX(${(tileDx * L).toFixed(2)}px) rotateY(${(fdeg - 180).toFixed(3)}deg) scale(${lerp(1, TILE / 300, L).toFixed(4)})`;
  N.endLetters.style.visibility = lw > 0.001 ? "visible" : "hidden";
  N.endLetters.style.opacity = Math.min(1, lw * 1.6).toFixed(3);
  N.endLetters.style.transform = `translateX(${(lettersDx + (1 - lw) * 40).toFixed(2)}px)`;
  N.endLetters.style.clipPath = `inset(0 ${lerp(66.7, 1.6, lw).toFixed(2)}% 0 33.3%)`;

  // Glow follows the hero: logo (scene 2/8) or phone.
  const glowLogo = inOut(t, 9.6, 14.6, 1.0, 0.6) * 0.75 + inOut(t, 54.0, 61, 1.0, 0.5) * 0.85;
  const glowPhone = inOut(t, 15.0, 54.2, 1.2, 0.8);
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
  return true;
})());

window.renderFrame = async (f) => {
  await ready;
  const t = f / FPS;
  posePhone(t);
  if (phone.visible) await drawScreen(t);
  updateUI(t);
  renderer.render(scene, camera);
  return t;
};
window.FPS = FPS;
window.TOTAL_FRAMES = DURATION * FPS;

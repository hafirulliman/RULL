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
const XFADE = 0.06; // scene joins are hidden by the phone's whip turn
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
  const xf = cur.a === 25 ? 0.12 : XFADE; // the accounts → budgets join is a soft glide with a crossfade
  if (prev && t < cur.a + xf) layers.unshift({ s: prev, alpha: 1 }), (layers[1].alpha = seg(t, cur.a - xf, cur.a + xf));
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
  // Bills: the two bills due this week are spotlit (the rest of the screen dims).
  const spot = inOut(t, 30.35, 32.05, 0.35, 0.3);
  if (spot > 0.001) {
    const y0 = 312 * 2, y1 = lerp(382, 448, seg(t, 30.95, 31.3)) * 2;
    sctx.save();
    const hole = new Path2D(); hole.rect(0, 0, SW, SH); hole.roundRect(30, y0, SW - 60, y1 - y0, 30);
    sctx.fillStyle = `rgba(0,0,0,${(0.62 * spot).toFixed(3)})`; sctx.fill(hole, "evenodd");
    roundRect(sctx, 30, y0, SW - 60, y1 - y0, 30);
    sctx.strokeStyle = `rgba(254,114,10,${spot.toFixed(3)})`; sctx.lineWidth = 5; sctx.shadowColor = "#fe720a"; sctx.shadowBlur = 30 * spot; sctx.stroke();
    sctx.restore();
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

// Phone choreography (pos in mm, rot in radians). Each scene has its own shot —
// push-in, low-angle orbit, macro close-up, phone-on-the-desk, a dive into the screen,
// a high wide shot — and scenes are joined by a fast "whip" turn on the beat.
const SHOTS = [
  [14.4, [0, -330, -80], [0.6, -3.0, 0.28]],   // enters from below, back first
  [16.2, [0, -25, 0], [0.05, -0.28, 0]],        // dashboard: hero
  [19.7, [0, -12, 45], [0.02, 0.14, 0]],        //   slow push-in
  [20.3, [-6, -32, -15], [-0.1, 0.6, 0.03]],    // accounts: low-angle orbit
  [24.7, [6, -30, 5], [-0.08, -0.4, -0.02]],
  [25.3, [0, -34, 30], [0.2, -0.16, 0]],        // budgets: looking down at the bars, whole phone
  [29.7, [0, -30, 52], [0.16, 0.12, 0]],
  [30.3, [8, -28, 0], [0.03, -0.2, 0.01]],     // bills: gentle tracking shot, right to left
  [33.7, [-8, -28, 16], [0.03, 0.16, -0.01]],
  [34.3, [0, -40, -45], [0.04, -0.14, 0]],      // receipts: paper receipts gather into the phone
  [36.4, [0, -36, -25], [0.03, 0.04, 0]],
  [39.7, [0, -30, 8], [0.03, 0.16, 0]],
  [40.3, [0, -40, -75], [0.04, 0.3, 0]],        // tax: wide, under the big number
  [45.7, [0, -36, -50], [0.03, -0.16, 0]],
  [46.3, [0, -34, -12], [0.05, 0, 0]],          // business: straight on
  [50.6, [0, -30, 6], [0.04, -0.13, 0]],
];
const WH = 0.3; // half-length of a whip turn
// A different join at every scene change: spin, push through the lens, slide, flip, flash.
const WHIPS = [[20, "spin", 1], [25, "glide", 1], [30, "slide", 1], [34, "rise", 1], [40, "flash", 1], [46, "spin", -1]];
const whipAt = (t) => WHIPS.find(([b]) => t > b - WH && t < b + WH);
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
  let i = 0; while (i < SHOTS.length - 2 && t > SHOTS[i + 1][0]) i++;
  const [ta, pa, ra] = SHOTS[i], [tb, pb, rb] = SHOTS[i + 1], k = seg(t, ta, tb);
  const close = clamp01(1 - lerp(pa[2], pb[2], k) / 140); // no floating when close to the lens
  const float = Math.sin(t * 0.9) * 0.8 * close, sway = Math.sin(t * 0.6) * 0.006 * close; // kept small: steady while the app scrolls
  phone.position.set(lerp(pa[0], pb[0], k), lerp(pa[1], pb[1], k) + float, lerp(pa[2], pb[2], k));
  phone.rotation.set(lerp(ra[0], rb[0], k), lerp(ra[1], rb[1], k) + sway, lerp(ra[2], rb[2], k));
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
const PAPERS = [
  { id: "fuel", p: [-32, 18, 85], r: [0.1, 0.45, 0.2] },
  { id: "dinner", p: [32, 10, 110], r: [-0.08, -0.5, -0.16] },
  { id: "home", p: [-30, -44, 100], r: [0.12, 0.38, -0.12] },
  { id: "breakfast", p: [31, -58, 90], r: [-0.1, -0.32, 0.22] },
];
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
const POPS = [
  { a: 16.3, b: 17.8, clip: "dashboard", ct: 0.6, rect: [16, 268, 361, 130] }, // back in place before the scroll
  { a: 26.6, b: 29.5, clip: "budgets", ct: 4.0, rect: [16, 507, 361, 93] },
];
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

  // App scenes (personal first; business is one short beat at the end)
  N.k1 = el("Dashboard", "kicker", 168); N.h1 = el("EVERYTHING AT<br>A GLANCE.", "head", 230);
  N.k2 = el("Accounts", "kicker", 168); N.h2 = el('ALL YOUR MONEY.<br><span class="o">ONE PLACE.</span>', "head", 230);
  N.chips = el(["BANK", "SAVINGS", "CASH", "E-WALLET"].map((x) => `<span class="chip">${x}</span>`).join(""), "chips", 400);
  N.k3 = el("Budgets", "kicker", 168); N.h3 = el("KNOW BEFORE YOU<br>OVERSPEND.", "head", 230);
  N.k4 = el("Bills &amp; reminders", "kicker", 168); N.h4 = el('NEVER MISS<br><span class="o">A BILL.</span>', "head", 230);
  N.k5 = el("Receipts", "kicker", 168); N.h5 = el('NO MORE<br><span class="o">LOST RECEIPTS.</span>', "head", 230);
  N.k6 = el("Malaysian tax · YA 2025", "kicker", 168); N.h6 = el("BE READY FOR<br>TAX SEASON.", "head", 230);
  N.big = el("", "bignum", 400); N.bigL = el("Estimated refund", "kicker", 540, "font-size:26px");
  N.k7 = el("Business", "kicker", 168); N.h7 = el('GOT A BUSINESS TOO?<br><span class="o">ONE TAP.</span>', "head", 230);
  N.pill = el('<span class="pill"><span id="pp">PERSONAL</span><span class="o">→</span><span id="pb">BUSINESS</span></span>', "", 418);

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

  // ---------- 15–50.6 s: app scenes
  textAt(N.k1, t, 15.9, 19.85); textAt(N.h1, t, 16.0, 19.9);
  textAt(N.k2, t, 20.2, 24.85); textAt(N.h2, t, 20.3, 24.9);
  // The account types the app groups by, one per beat.
  [...N.chips.children].forEach((c, i) => {
    const kin = seg(t, 21.0 + i * 0.25, 21.4 + i * 0.25), kout = seg(t, 24.4, 24.85);
    c.style.opacity = Math.min(kin, 1 - kout).toFixed(3);
    c.style.transform = `translateY(${((1 - kin) * 26).toFixed(1)}px) scale(${lerp(0.85, 1, kin).toFixed(3)})`;
  });
  N.chips.style.opacity = t > 20.9 && t < 24.9 ? "1" : "0";
  textAt(N.k3, t, 25.2, 29.85); textAt(N.h3, t, 25.3, 29.9);
  textAt(N.k4, t, 30.2, 33.85); textAt(N.h4, t, 30.3, 33.9);
  textAt(N.k5, t, 34.2, 39.85); textAt(N.h5, t, 34.3, 39.9);
  textAt(N.k6, t, 40.2, 45.85); textAt(N.h6, t, 40.3, 45.9);
  textAt(N.big, t, 40.6, 45.9, 20); textAt(N.bigL, t, 40.8, 45.85, 14);
  const refund = 2585.67 * seg(t, 40.8, 42.6); // the app's own estimate for the demo data
  N.big.textContent = "RM " + refund.toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  textAt(N.k7, t, 46.2, 50.3); textAt(N.h7, t, 46.3, 50.4); textAt(N.pill, t, 46.6, 50.3, 18);
  const biz = seg(t, 48.1, 48.6); // the recorded switch tap lands at ≈48.2 s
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
  const glowPhone = inOut(t, 15.0, 52.2, 1.2, 0.8);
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
  posePhone(t);
  if (phone.visible) { await drawScreen(t); await updatePop(t); }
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

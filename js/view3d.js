/* The shot in 3D, with every ball in the row bouncing until it settles. three.js loads the first time
   this opens. Inches, z up. */
import { h, iconButton, button } from "./controls.js";
import { FRAME, KEEP_OUTS, robotTop } from "../engine/index.js";
import { prefs, state } from "./store.js";
import { FIELDS, valueOf } from "./settings.js";

let T = null, gl = null, scene = null, camera = null, world = null, stage = null, balls = [], raf = 0, slow = false, inside = false, geo = null, begun = 0, glide = null, home = null, turned = false, solid = [];
const FAR = { turn: -2.2, lean: 1.05, r: 190 }, orbit = { ...FAR, at: [72, 72, 28] };

const say = h("span", { class: "mute", style: "font-size:12px" });

/* row: what tumble() worked out for this shot, or nothing when there isn't one. */
export async function open3d(dialog, geom, d, row) {
  if (!stage) {
    const close = button("Inside", () => { inside = !inside; close.setAttribute("aria-pressed", String(inside)); aim(); run(); }, { "aria-pressed": "false", title: "Look into the CELL" });
    const pace = button("Slow", () => { slow = !slow; pace.setAttribute("aria-pressed", String(slow)); play(); }, { "aria-pressed": "false", title: "Slow enough to see the spin" });
    stage = h("div", { id: "stage3d", title: "Drag to turn, scroll or pinch to zoom" });
    dialog.append(h("div", { class: "part-head" }, h("h2", {}, "3D"), say, h("span", { class: "gap" }), close, pace, button("Replay", play), iconButton("close", "Close", () => dialog.close())), stage);
    dialog.addEventListener("close", () => cancelAnimationFrame(raf));
    dialog.addEventListener("pointerdown", e => { if (e.target === dialog) dialog.close(); });
  }
  const spin = Math.round(d?.spin || 0);
  say.textContent = row ? (spin ? `${spin < 0 ? "Topspin" : "Backspin"}, ${Math.abs(spin).toLocaleString("en-US")} rpm` : "No spin") : "";
  dialog.showModal();
  try {
    if (!gl && !document.createElement("canvas").getContext("webgl2")) throw new Error("no WebGL");
    T ||= await import("../vendor/three.module.min.js");
    if (!gl) setup();
  } catch {
    gl = null; stage.replaceChildren(h("p", {}, "This browser has 3D graphics (WebGL) turned off. Everything else still works."));
    return;
  }
  build(geom, d, row); size(); play();
}

function setup() {
  gl = new T.WebGLRenderer({ antialias: true, alpha: true });
  gl.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  const el = gl.domElement, fingers = new Map();
  stage.append(el);
  scene = new T.Scene(); camera = new T.PerspectiveCamera(42, 1, 1, 2000); camera.up.set(0, 0, 1);
  scene.add(new T.AmbientLight(0xffffff, 1.4));
  const sun = new T.DirectionalLight(0xffffff, 2); sun.position.set(40, -60, 160); scene.add(sun);
  const zoom = k => { glide = null; orbit.r = Math.min(Math.max(orbit.r * k, 25), 420); draw(); };
  const spread = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
  el.addEventListener("pointerdown", e => { glide = null; fingers.set(e.pointerId, [e.clientX, e.clientY]); el.setPointerCapture(e.pointerId); });
  el.addEventListener("pointermove", e => {
    const was = fingers.get(e.pointerId);
    if (!was) return;
    turned = true;
    if (fingers.size === 2) { const d = spread(); fingers.set(e.pointerId, [e.clientX, e.clientY]); zoom(d / Math.max(spread(), 1)); return; }
    orbit.turn -= (e.clientX - was[0]) * 0.008; orbit.lean = Math.min(Math.max(orbit.lean - (e.clientY - was[1]) * 0.006, 0.1), 1.52);
    fingers.set(e.pointerId, [e.clientX, e.clientY]); draw();
  });
  for (const k of ["pointerup", "pointercancel"]) el.addEventListener(k, e => fingers.delete(e.pointerId));
  el.addEventListener("wheel", e => { e.preventDefault(); zoom(Math.exp(e.deltaY * 0.001)); }, { passive: false });
  new ResizeObserver(() => { size(); draw(); }).observe(stage);
}
function size() {
  const w = stage.clientWidth, t = stage.clientHeight;
  if (!w || !t) return;
  gl.setSize(w, t, false); gl.domElement.style.width = gl.domElement.style.height = "100%";
  camera.aspect = w / t; camera.updateProjectionMatrix();
}

const paint = (color, opacity = 1, more = {}) => new T.MeshStandardMaterial({ color, transparent: opacity < 1, opacity, roughness: 0.8, side: T.DoubleSide, depthWrite: opacity === 1, ...more });
const point = p => new T.Vector3(...p);
const add = (geometry, material, x = 0, y = 0, z = 0) => { const m = new T.Mesh(geometry, material); m.position.set(x, y, z); world.add(m); return m; };
function tube(a, b, r, material) {
  const p = point(a), q = point(b), m = add(new T.CylinderGeometry(r, r, p.distanceTo(q), 10), material);
  m.position.copy(p).add(q).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), q.sub(p).normalize());
}
/* A hollow ball with holes, so its spin shows. */
function makeBall(r) {
  const holes = 26, g = new T.Group(), skin = new T.Mesh(new T.SphereGeometry(r, 28, 18), paint(0xf59e0b));
  const dots = new T.InstancedMesh(new T.CircleGeometry(r * 0.17, 12), paint(0x3b2503), holes), m = new T.Matrix4(), q = new T.Quaternion();
  for (let i = 0; i < holes; i++) {
    const z = 1 - (2 * i + 1) / holes, a = i * 2.39996, out = new T.Vector3(Math.sqrt(1 - z * z) * Math.cos(a), Math.sqrt(1 - z * z) * Math.sin(a), z);
    dots.setMatrixAt(i, m.compose(out.clone().multiplyScalar(r * 1.004), q.setFromUnitVectors(new T.Vector3(0, 0, 1), out), new T.Vector3(1, 1, 1)));
  }
  g.add(skin, dots); world.add(g);
  return g;
}
function build(geom, d, row) {
  if (world) { scene.remove(world); world.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); }); }
  world = new T.Group(); scene.add(world); solid = [];
  const dark = prefs.theme === "dark", red = 0xe11d48, blue = 0x3b5bfd, v = state.vals;
  const tile = new T.PlaneGeometry(23.7, 23.7);
  for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) add(tile, paint(dark ? 0x232733 : 0xd9dde3), 24 * i + 12, 24 * j + 12, 0);
  const wall = paint(dark ? 0x94a3b8 : 0x64748b, 0.14);
  for (const [x, y, w, t] of [[72, 0, 144, 0.5], [72, 144, 144, 0.5], [0, 72, 0.5, 144], [144, 72, 0.5, 144]]) add(new T.BoxGeometry(w, t, 12), wall, x, y, 6);
  for (const [x, y] of KEEP_OUTS.slice(2)) add(new T.CylinderGeometry(3.4, 3.4, 4, 6), paint(0xb08a3e), x, y, 2).rotation.x = Math.PI / 2;
  for (const c of geom.cells) {
    const color = c.hive === "red" ? red : blue, g = new T.BufferGeometry(), idx = [0, 1, 2, 0, 2, 3, 0, 3, 4], all = [...c.inner, ...c.outer], mid = [0, 1, 2].map(m => all.reduce((t, q) => t + q[m], 0) / all.length);
    for (let k = 0; k < 5; k++) { const m = (k + 1) % 5; idx.push(k, m, m + 5, k, m + 5, k + 5); }
    g.setAttribute("position", new T.Float32BufferAttribute(all.flatMap(q => q.map((v, m) => v - mid[m])), 3)); g.setIndex(idx); g.computeVertexNormals();
    const panels = add(g, paint(color, c.target ? 0.38 : 1, { polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }), ...mid);
    // Only the CELL you aim at is see-through, to watch the balls in it. The rest hide what's behind them.
    panels.renderOrder = 1; if (!c.target) solid.push(panels);
    const rim = paint(color);
    for (const f of [c.outer, c.inner]) f.forEach((p, k) => tube(p, f[(k + 1) % 5], c.target && f === c.outer ? 0.5 : 0.25, rim));
  }
  const steel = paint(dark ? 0x64748b : 0x94a3b8);
  for (const b of geom.bars) tube(b.slice(0, 3), b.slice(3, 6), b[6], steel);
  for (const x of [49.5, 94.5]) tube([x, 52.5, 1], [x, 91.5, 1], 1, steel);
  const s = valueOf(FIELDS.robotSize, v), t = robotTop(valueOf(FIELDS.launchH, v)), bot = add(new T.BoxGeometry(s, s, t - 1.5), paint(0x3b82f6, 0.45), state.spot.x, state.spot.y, t / 2 + 0.75);
  bot.rotation.z = (d?.heading ?? 90) * Math.PI / 180; bot.renderOrder = 1;
  // Painted before the see-through CELL and keeping their depth, so it covers only the shots behind it.
  const trace = (p, r, material) => { material.depthWrite = true; const pts = []; for (let i = 0; i < p.length; i += 3) pts.push(point(p.slice(i, i + 3))); if (pts.length > 1) add(new T.TubeGeometry(new T.CatmullRomCurve3(pts), pts.length, r, 6), material); return pts; };
  for (const q of d?.twenty || []) trace(q.path, 0.12, paint(q.end === "in" ? (dark ? 0xf8fafc : 0x334155) : 0xf87171, 0.4));
  balls = [];
  if (d?.path) {
    trace(d.path, 0.3, paint(dark ? 0xf8fafc : 0x0f172a));
    const [first] = row.balls, r = valueOf(FIELDS.ballD, v) / 2, on = [];
    for (let k = Math.ceil((d.path.length / 3 - 1) * 0.008 / FRAME); 6 * k < first.at.length; k += 2) on.push(...first.at.subarray(6 * k, 6 * k + 3));
    trace(on, 0.14, paint(0xf59e0b, 0.55));
    balls = row.balls.map(b => ({ ...b, last: b.at.length / 6 - 1, seen: 0, mesh: makeBall(r) }));
  }
  geo = geom; home = clearest(d?.path); aim(true);
}
const eye = ({ at: [x, y, z], r, lean, turn }) => new T.Vector3(x + r * Math.sin(lean) * Math.cos(turn), y + r * Math.sin(lean) * Math.sin(turn), z + r * Math.cos(lean));
/* The view closest to the usual one that keeps the shot out from behind the other CELLS. */
function clearest(path) {
  const at = [(state.spot.x + geo.mouth[0]) / 2, (state.spot.y + geo.mouth[1]) / 2, 28], usual = { ...FAR, at };
  if (!path) return usual;
  const pts = [], ray = new T.Raycaster();
  for (let i = 0; i < path.length; i += 9) pts.push(point(path.slice(i, i + 3)));
  world.updateMatrixWorld(true);
  let best = usual, least = Infinity;
  for (const lean of [FAR.lean, 0.8, 0.55, 0.3]) for (let k = -4; k <= 4; k++) {
    const view = { ...usual, lean, turn: FAR.turn + k * 0.4 }, from = eye(view);
    const hidden = pts.filter(p => { const to = p.clone().sub(from); ray.far = to.length(); ray.set(from, to.normalize()); return ray.intersectObjects(solid).length; }).length;
    const cost = hidden / pts.length + 0.01 * Math.abs(k) + 0.05 * (FAR.lean - lean);
    if (cost < least) { least = cost; best = view; }
  }
  return best;
}
/* Turns the camera to the whole shot, or in through the CELL's mouth. A new shot keeps the way it was turned. */
function aim(keep) {
  const to = { ...home };
  if (inside) {
    const c = geo.cells.find(q => q.target), mid = f => [0, 1, 2].map(m => f.reduce((t, p) => t + p[m], 0) / f.length), a = mid(c.inner), b = mid(c.outer);
    // From the side the balls don't come from, so they don't fly through the picture.
    const face = Math.atan2(b[1] - a[1], b[0] - a[0]), side = Math.sin(Math.atan2(state.spot.y - b[1], state.spot.x - b[0]) - face);
    Object.assign(to, { turn: face + (side < -0.1 ? 0.75 : -0.75), lean: 1, r: 58, at: a.map((q, m) => (q + b[m]) / 2) });
  }
  if (keep) { glide = null; if (turned) orbit.at = to.at; else Object.assign(orbit, to); return; }
  to.turn += 2 * Math.PI * Math.round((orbit.turn - to.turn) / (2 * Math.PI));
  glide = { from: { ...orbit }, to, t0: performance.now() };
}
function gliding(now) {
  if (!glide) return;
  const x = matchMedia("(prefers-reduced-motion: reduce)").matches ? 1 : Math.min(Math.max((now - glide.t0) / 900, 0), 1), k = x * x * (3 - 2 * x), { from, to } = glide, mix = (a, b) => a + (b - a) * k;
  for (const q of ["turn", "lean", "r"]) orbit[q] = mix(from[q], to[q]);
  orbit.at = from.at.map((a, m) => mix(a, to.at[m]));
  if (x === 1) glide = null;
}
/* Puts a ball where it is `t` seconds in, turned by all the spin since it was last drawn. */
const turn = { by: null, axis: null };
function place(b, t) {
  const f = Math.min(Math.max((t - b.from) / FRAME, 0), b.last), k = Math.min(Math.floor(f), b.last - 1), at = b.at;
  b.mesh.visible = t >= b.from;
  b.mesh.position.set(...[0, 1, 2].map(m => at[6 * k + m] + (f - k) * (at[6 * k + 6 + m] - at[6 * k + m])));
  if (f < b.seen) { b.seen = 0; b.mesh.quaternion.identity(); }
  while (b.seen < f - 1e-9) {
    const i = Math.min(Math.floor(b.seen + 1e-9), b.last), next = Math.min(i + 1, f);
    turn.axis.fromArray(at, 6 * i + 3);
    const w = turn.axis.length();
    if (w > 1e-6) b.mesh.quaternion.premultiply(turn.by.setFromAxisAngle(turn.axis.divideScalar(w), w * (next - b.seen) * FRAME));
    b.seen = next;
  }
}
function play() {
  turn.by ||= new T.Quaternion(); turn.axis ||= new T.Vector3();
  begun = performance.now(); run();
}
function run() {
  cancelAnimationFrame(raf);
  const rate = slow ? 1 / 12000 : 1 / 2000, end = Math.max(0, ...balls.map(b => b.from + b.last * FRAME));      // half speed, or a twelfth
  const step = now => {
    const t = Math.max(now - begun, 0) * rate;
    gliding(now);
    for (const b of balls) place(b, t);
    draw();
    if (t < end || glide) raf = requestAnimationFrame(step);
  };
  raf = requestAnimationFrame(step);
}
function draw() {
  if (!gl) return;
  camera.position.copy(eye(orbit)); camera.lookAt(...orbit.at);
  gl.render(scene, camera);
}

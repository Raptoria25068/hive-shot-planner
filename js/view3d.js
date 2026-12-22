/* The shot in 3D. three.js loads the first time this opens. Inches, z up. */
import { h, iconButton, button } from "./controls.js";
import { KEEP_OUTS } from "../engine/index.js";
import { prefs, state } from "./store.js";
import { FIELDS, valueOf } from "./settings.js";

let T = null, gl = null, scene = null, camera = null, world = null, stage = null, ball = null, path = null, raf = 0;
const orbit = { turn: -2.2, lean: 1.05, r: 190, at: [72, 72, 28] };

export async function open3d(dialog, geom, d) {
  if (!stage) {
    stage = h("div", { id: "stage3d" });
    dialog.append(h("div", { class: "part-head" }, h("h2", {}, "3D"), h("span", { class: "mute", style: "font-size:12px" }, "Drag to turn, scroll or pinch to zoom"), h("span", { class: "gap" }), button("Replay", play), iconButton("close", "Close", () => dialog.close())), stage);
    dialog.addEventListener("close", () => cancelAnimationFrame(raf));
    dialog.addEventListener("pointerdown", e => { if (e.target === dialog) dialog.close(); });
  }
  dialog.showModal();
  try {
    if (!gl && !document.createElement("canvas").getContext("webgl2")) throw new Error("no WebGL");
    T ||= await import("../vendor/three.module.min.js");
    if (!gl) setup();
  } catch {
    gl = null; stage.replaceChildren(h("p", {}, "This browser has 3D graphics (WebGL) turned off. Everything else still works."));
    return;
  }
  build(geom, d); size(); play();
}

function setup() {
  gl = new T.WebGLRenderer({ antialias: true, alpha: true });
  gl.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  const el = gl.domElement, fingers = new Map();
  stage.append(el);
  scene = new T.Scene(); camera = new T.PerspectiveCamera(42, 1, 1, 2000); camera.up.set(0, 0, 1);
  scene.add(new T.AmbientLight(0xffffff, 1.4));
  const sun = new T.DirectionalLight(0xffffff, 2); sun.position.set(40, -60, 160); scene.add(sun);
  const zoom = k => { orbit.r = Math.min(Math.max(orbit.r * k, 50), 420); draw(); };
  const spread = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
  el.addEventListener("pointerdown", e => { fingers.set(e.pointerId, [e.clientX, e.clientY]); el.setPointerCapture(e.pointerId); });
  el.addEventListener("pointermove", e => {
    const was = fingers.get(e.pointerId);
    if (!was) return;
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
function build(geom, d) {
  if (world) { scene.remove(world); world.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); }); }
  world = new T.Group(); scene.add(world);
  const dark = prefs.theme === "dark", red = 0xe11d48, blue = 0x3b5bfd, v = state.vals;
  const tile = new T.PlaneGeometry(23.7, 23.7);
  for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) add(tile, paint(dark ? 0x232733 : 0xd9dde3), 24 * i + 12, 24 * j + 12, 0);
  const wall = paint(dark ? 0x94a3b8 : 0x64748b, 0.14);
  for (const [x, y, w, t] of [[72, 0, 144, 0.5], [72, 144, 144, 0.5], [0, 72, 0.5, 144], [144, 72, 0.5, 144]]) add(new T.BoxGeometry(w, t, 12), wall, x, y, 6);
  for (const [x, y] of KEEP_OUTS.slice(2)) add(new T.CylinderGeometry(3.4, 3.4, 4, 6), paint(0xb08a3e), x, y, 2).rotation.x = Math.PI / 2;
  for (const c of geom.cells) {
    const color = c.hive === "red" ? red : blue, g = new T.BufferGeometry(), idx = [0, 1, 2, 0, 2, 3, 0, 3, 4];
    for (let k = 0; k < 5; k++) { const m = (k + 1) % 5; idx.push(k, m, m + 5, k, m + 5, k + 5); }
    g.setAttribute("position", new T.Float32BufferAttribute([...c.inner, ...c.outer].flat(), 3)); g.setIndex(idx); g.computeVertexNormals();
    add(g, paint(color, c.target ? 0.38 : 0.2, { polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }));
    const rim = paint(color);
    for (const f of [c.outer, c.inner]) f.forEach((p, k) => tube(p, f[(k + 1) % 5], c.target && f === c.outer ? 0.5 : 0.25, rim));
  }
  const steel = paint(dark ? 0x64748b : 0x94a3b8);
  for (const b of geom.bars) tube(b.slice(0, 3), b.slice(3, 6), b[6], steel);
  for (const x of [49.5, 94.5]) tube([x, 52.5, 1], [x, 91.5, 1], 1, steel);
  const s = valueOf(FIELDS.robotSize, v), t = Math.max(4, Math.min(valueOf(FIELDS.launchH, v) - 1, 18)), bot = add(new T.BoxGeometry(s, s, t - 1.5), paint(0x3b82f6, 0.45), state.spot.x, state.spot.y, t / 2 + 0.75);
  bot.rotation.z = (d?.heading ?? 90) * Math.PI / 180;
  path = ball = null;
  const trace = (p, r, material) => { const pts = []; for (let i = 0; i < p.length; i += 3) pts.push(point(p.slice(i, i + 3))); if (pts.length > 1) add(new T.TubeGeometry(new T.CatmullRomCurve3(pts), pts.length, r, 6), material); return pts; };
  for (const q of d?.twenty || []) trace(q.path, 0.12, paint(q.end === "in" ? (dark ? 0xf8fafc : 0x334155) : 0xf87171, 0.4));
  if (d?.path) {
    path = trace(d.path, 0.3, paint(dark ? 0xf8fafc : 0x0f172a));
    const r = valueOf(FIELDS.ballD, v) / 2;
    ball = add(new T.SphereGeometry(r, 20, 14), paint(0xf59e0b));
  }
  orbit.at = [(state.spot.x + geom.mouth[0]) / 2, (state.spot.y + geom.mouth[1]) / 2, 28];
}
function play() {
  cancelAnimationFrame(raf);
  if (!ball || path.length < 2) { draw(); return; }
  const t0 = performance.now(), time = path.length * 16;      // half speed
  const step = now => {
    const f = Math.min(Math.max((now - t0) / time, 0), 1) * (path.length - 1), k = Math.min(Math.floor(f), path.length - 2);
    ball.position.lerpVectors(path[k], path[k + 1], f - k); draw();
    if (f < path.length - 1) raf = requestAnimationFrame(step);
  };
  raf = requestAnimationFrame(step);
}
function draw() {
  if (!gl) return;
  const [x, y, z] = orbit.at, { r, lean, turn } = orbit, across = r * Math.sin(lean);
  camera.position.set(x + across * Math.cos(turn), y + across * Math.sin(turn), z + r * Math.cos(lean)); camera.lookAt(x, y, z);
  gl.render(scene, camera);
}

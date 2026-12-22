/* The shot from the side: along the ground toward where the robot aims, and up. The field, the HIVES
   and every path are seen square on, so heights are true. Also runs the replay. */
import { $, css, fit } from "./controls.js";
import { prefs, state } from "./store.js";
import { FIELDS, valueOf } from "./settings.js";

const TEAM = { red: "#e11d48", blue: "#3b5bfd" };
let geom = null, spot = null, ball = null, onBall = () => {};
export const sideGeometry = g => { geom = g; drawSide(); };
export const sideSpot = d => { spot = d; stop(); drawSide(); };
export const watchBall = fn => { onBall = fn; };

export function drawSide() {
  const el = $("side");
  if (!el || !el.clientWidth) return;
  const g = fit(el), dark = prefs.theme === "dark", ink = dark ? "#f8fafc" : "#0f172a", mute = css("--mute");
  if (!geom) return;
  const { x, y } = state.spot, dir = (spot?.heading ?? Math.atan2(geom.mouth[1] - y, geom.mouth[0] - x) * 180 / Math.PI) * Math.PI / 180, ux = Math.cos(dir), uy = Math.sin(dir);
  const along = (px, py) => (px - x) * ux + (py - y) * uy, size = valueOf(FIELDS.robotSize, state.vals), h = valueOf(FIELDS.launchH, state.vals);
  // Everything that matters fits: the robot, the HIVES and the top of the arc.
  let a = -size / 2 - 4, b = along(geom.mouth[0], geom.mouth[1]) + 16, top = 72;
  for (const c of geom.cells) if (c.own) for (const p of [...c.inner, ...c.outer]) { a = Math.min(a, along(p[0], p[1]) - 3); b = Math.max(b, along(p[0], p[1]) + 3); }
  if (spot?.path) for (let i = 0; i < spot.path.length; i += 3) top = Math.max(top, spot.path[i + 2] + 5);
  const s = Math.min((g.w - 38) / (b - a), (g.h - 24) / top), X = u => 32 + (u - a) * s, Y = z => g.h - 16 - z * s;
  g.font = "11px Roboto, sans-serif"; g.textAlign = "right"; g.lineWidth = 1;
  for (let z = 0; z <= top; z += prefs.cm ? 50 / 2.54 : 24) {
    g.strokeStyle = z ? css("--line") : css("--edge"); g.beginPath(); g.moveTo(30, Math.round(Y(z)) + 0.5); g.lineTo(g.w - 4, Math.round(Y(z)) + 0.5); g.stroke();
    g.fillStyle = mute; g.fillText(z ? Math.round(prefs.cm ? z * 2.54 : z) : prefs.cm ? "0 cm" : "0 in", 26, Y(z) + 4);
  }
  g.lineJoin = "round";
  const face = pts => { g.beginPath(); pts.forEach(p => g.lineTo(X(along(p[0], p[1])), Y(p[2]))); g.closePath(); };
  g.strokeStyle = dark ? "#475569" : "#cbd5e1"; g.lineWidth = Math.max(1.5, 1.5 * s);
  for (const k of geom.bars) { g.beginPath(); g.moveTo(X(along(k[0], k[1])), Y(k[2])); g.lineTo(X(along(k[3], k[4])), Y(k[5])); g.stroke(); }
  for (const c of [...geom.cells].sort((p, q) => p.own - q.own)) {
    g.globalAlpha = c.own ? 1 : 0.35; g.strokeStyle = TEAM[c.hive]; g.fillStyle = TEAM[c.hive]; g.lineWidth = 1.25;
    for (let k = 0; k < 5; k++) { const m = (k + 1) % 5; face([c.inner[k], c.inner[m], c.outer[m], c.outer[k]]); g.save(); g.globalAlpha *= 0.09; g.fill(); g.restore(); g.stroke(); }
    if (c.target) { face(c.outer); g.lineWidth = 2.5; g.stroke(); }
    g.globalAlpha = 1;
  }
  g.fillStyle = dark ? "rgb(59 130 246 / .35)" : "rgb(37 99 235 / .25)"; g.strokeStyle = "#3b82f6"; g.lineWidth = 1.5;
  const tall = Math.max(4, Math.min(h - 1, 18)); g.beginPath(); g.rect(X(-size / 2), Y(tall), size * s, (tall - 1.5) * s); g.fill(); g.stroke();
  const flight = p => { g.beginPath(); for (let i = 0; i < p.length; i += 3) g.lineTo(X(along(p[i], p[i + 1])), Y(p[i + 2])); g.stroke(); };
  if (spot?.twenty) { g.lineWidth = 1; for (const t of spot.twenty) { g.strokeStyle = t.end === "in" ? (dark ? "rgb(248 250 252 / .22)" : "rgb(15 23 42 / .22)") : "rgb(248 113 113 / .75)"; flight(t.path); } }
  if (spot?.path) { g.strokeStyle = ink; g.lineWidth = 2; if (spot.end !== "in") g.setLineDash([5, 4]); flight(spot.path); g.setLineDash([]); }
  if (ball) { g.beginPath(); g.arc(X(along(ball.x, ball.y)), Y(ball.z), Math.max(3.5, ball.r * s), 0, 7); g.fillStyle = "#f59e0b"; g.fill(); }
}

/* ---------- replay ---------- */
let frame = 0;
function stop() { cancelAnimationFrame(frame); if (ball) { ball = null; onBall(null); } }
/* Plays the shot at half speed, then what the ball does inside the CELL. inside: points with times. */
export function replay(d, inside, radius) {
  stop();
  const p = d.path, n = p.length / 3 - 1, flight = d.end === "in" ? d.time : n * 0.008, t0 = performance.now();
  const pts = Array.from({ length: n + 1 }, (_, i) => ({ t: flight * i / n, x: p[3 * i], y: p[3 * i + 1], z: p[3 * i + 2] })).concat(d.end === "in" && inside ? inside.filter(q => q.t < d.time + 1.2) : []);
  let k = 0;
  const step = now => {
    const t = Math.max(0, now - t0) / 2000;
    while (k < pts.length - 2 && pts[k + 1].t < t) k++;
    const a = pts[k], b = pts[k + 1], f = Math.min(Math.max((t - a.t) / Math.max(b.t - a.t, 1e-6), 0), 1);
    ball = { r: radius, x: a.x + f * (b.x - a.x), y: a.y + f * (b.y - a.y), z: a.z + f * (b.z - a.z) };
    onBall(ball); drawSide();
    if (t < pts.at(-1).t + 0.25) frame = requestAnimationFrame(step); else { stop(); drawSide(); }
  };
  frame = requestAnimationFrame(step);
}

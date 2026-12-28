/* Every ball of a row, from the shooter until they settle, for watching. Flights and bounces follow the
   chance's own rules. What it adds: balls knock into each other in the CELL, and a miss carries on off
   the HIVES, the frame, the robot, the walls and the tiles. */
import { IN, FIELD, GRAV, robotTop } from "./season.js";
import { launch, fly, STEP, MAX_POINTS } from "./flight.js";
import { bounce, toCell, fromCell, insidePanels, offSolids, offRobot, firstTouch } from "./hive.js";
import { planeCoords, insetsFor } from "./chance.js";
import { evalCell } from "./solve.js";

const DT = 0.001, EVERY = 4;          // seconds a step, and steps between the frames kept
export const FRAME = DT * EVERY;
const TAIL = 2.5, WALL = 12 * IN;     // seconds watched after the last ball gets there

/* One flight up to where it goes in or hits something: { path, n, t, b, clean }. */
function flight(c, L) {
  const path = new Float64Array(3 * MAX_POINTS), tr = fly(c, L, "mouth", { path });
  const touch = firstTouch(c, path, tr.n), hit = touch !== null;
  let n = hit ? Math.floor(touch) : tr.n;
  if (!hit && tr.crossed) {
    const [s, h] = planeCoords(c, tr.x, tr.y, tr.z), v = [tr.vx, tr.vy, tr.vz], sp = Math.hypot(...v), ins = insetsFor(c, v.map(x => x / sp));
    if (c.edges.every((E, k) => E[0] * s + E[1] * h - E[2] >= ins[k])) return { path, n, t: tr.t, clean: true, b: { p: [tr.x, tr.y, tr.z], v, w: [L.wx, L.wy, L.wz] } };
  }
  n = Math.max(hit ? n : n - 2, 0);      // short of the rim, so it can be hit
  const p = k => [path[3 * k], path[3 * k + 1], path[3 * k + 2]], a = p(n), z = p(n + 1), v = a.map((x, k) => (z[k] - x) / STEP);
  return { path, n, t: n * STEP, b: { p: a, v, w: [L.wx, L.wy, L.wz] } };
}

/* Two balls of one size and weight that touch. */
function knock(a, b, r, e) {
  const d = [0, 1, 2].map(k => b.p[k] - a.p[k]), far = Math.hypot(...d);
  if (far >= 2 * r || far < 1e-9) return;
  const n = d.map(x => x / far), lap = (2 * r - far) / 2, into = n.reduce((s, x, k) => s + x * (a.v[k] - b.v[k]), 0), j = into > 0 ? (1 + e) / 2 * into : 0;
  for (let k = 0; k < 3; k++) { a.p[k] -= lap * n[k]; b.p[k] += lap * n[k]; a.v[k] -= j * n[k]; b.v[k] += j * n[k]; }
}

/* A step outside the CELL. Returns whether the ball just went in. */
function outside(c, b, e, bot) {
  const q = c.tq, r = c.r, F = FIELD * IN, { p, v } = b, deep = () => toCell(c, b).p[1] - q.a2, was = deep(), drag = c.kd * Math.hypot(...v);
  for (let k = 0; k < 3; k++) { v[k] -= (drag * v[k] + (k === 2 ? GRAV : 0)) * DT; p[k] += v[k] * DT; }
  offSolids(c, b, e);
  if (bot) offRobot(c, b, e, bot);
  if (p[2] < r) { p[2] = r; bounce(b, 0, 0, 1, r, e, c.mu); }
  if (p[2] < WALL) for (const k of [0, 1]) for (const [side, n] of [[r - p[k], 1], [p[k] - F + r, -1]]) if (side > 0 && side < 2 * r) { p[k] += n * side; bounce(b, k ? 0 : n, k ? n : 0, 0, r, e, c.mu); }
  if (was <= 0 || deep() > 0) return false;
  const [s, , h] = toCell(c, b).p;
  return c.edges.every(([ns, nw, d]) => ns * s + nw * h > d);
}

/* balls: launches, `gap` seconds apart. bot: the robot, if it's in the way. Returns { balls: [{ from, end, at }] }, where `at` holds
   x, y, z in inches and the spin around each in radians a second, for every FRAME since its launch. */
export function tumble(c, launches, gap = c.gap, bot = null) {
  const all = launches.map((L, i) => ({ start: i * gap, f: flight(c, L), at: [], state: "flying", b: null }));
  const q = c.tq, e = c.cor, ga = -GRAV * q.u[2], gh = -GRAV * q.w[2], stop = Math.max(...all.map(a => a.start + a.f.t)) + TAIL, steps = Math.round(stop / DT);
  let calm = 0;
  for (let i = 0; i <= steps; i++) {
    const now = i * DT;
    for (const a of all) {
      if (a.state === "flying" && now >= a.start + a.f.t) {
        a.state = a.f.clean ? "in" : "out"; a.b = a.f.clean ? toCell(c, a.f.b) : a.f.b;
      } else if (a.state === "in") {
        const { p, v } = a.b;
        v[1] += ga * DT; v[2] += gh * DT; p[0] += v[0] * DT; p[1] += v[1] * DT; p[2] += v[2] * DT;
      } else if (a.state === "out" && outside(c, a.b, e, bot)) { a.state = "in"; a.b = toCell(c, a.b); }
    }
    const inside = all.filter(a => a.state === "in");
    inside.forEach((a, k) => { for (const o of inside.slice(k + 1)) knock(a.b, o.b, c.r, e); });
    for (const a of inside) { insidePanels(c, a.b, e); if (a.b.p[1] > q.a2 + c.r) { a.b = fromCell(c, a.b); a.state = "out"; } }
    if (i % EVERY) continue;
    let busy = false;
    for (const a of all) {
      if (now < a.start - 1e-9) { busy = true; continue; }
      let p, w;
      if (a.state === "flying") {
        busy = true;
        const at = Math.min((now - a.start) / a.f.t * a.f.n, a.f.n - 1e-6), k = Math.max(Math.floor(at), 0), x = a.f.path;
        p = [0, 1, 2].map(m => x[3 * k + m] + (at - k) * (x[3 * k + 3 + m] - x[3 * k + m])); w = a.f.b.w;
      } else {
        ({ p, w } = a.state === "in" ? fromCell(c, a.b) : a.b);
        if (Math.hypot(...a.b.v) > 0.05 || c.r * Math.hypot(...w) > 0.05) busy = true;
      }
      a.at.push(...p.map(x => x / IN), ...w);
    }
    calm = busy ? 0 : calm + 1;
    if (calm * FRAME > 0.1) break;
  }
  return { balls: all.map(a => ({ from: a.start, end: a.state, at: Float32Array.from(a.at) })) };
}

/* The best shot from a spot, fired as many times in a row as the settings say. */
export function rowOf(c, x, y) {
  const r = evalCell(c, x * IN, y * IN), b = r.best;
  if (!b) return null;
  const bot = { x: r.S.cx, y: r.S.cy, turn: b.psi, half: c.half, top: robotTop(c.P.launchH) * IN };
  return tumble(c, c.ballSpeeds(b.v / c.vPerRpm).map(share => launch(c, r.S, b.alpha, b.v * share, b.psi, c.lead)), c.gap, bot);
}

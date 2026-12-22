/* Everything the page shows about one spot, in inches, degrees and rpm. */
import { IN, DEG } from "./season.js";
import { launch, fly, MAX_POINTS } from "./flight.js";
import { closestPass, capture } from "./hive.js";
import { planeCoords, insetsFor } from "./chance.js";
import { evalCell } from "./solve.js";

const deg360 = r => ((r / DEG) % 360 + 360) % 360;

/* Flies one ball for real. Returns { path, end }: in, rim, short, blocked or out (bounced out). */
const scratch = new Float64Array(3 * MAX_POINTS);
function shootOne(c, L, opt = {}, keepPath = true) {
  const buf = scratch, t = fly(c, L, "mouth", { ...opt, path: buf });
  let end = "in", n = t.n;
  for (const [, solid] of c.solids) {
    const at = closestPass(c, solid, buf, t.n);
    if (at && at.gap < 0 && at.at < n) { end = "blocked"; n = at.at + 1; }
  }
  if (end === "in") {
    if (!t.crossed) end = "short";
    else {
      const [s, w] = planeCoords(c, t.x, t.y, t.z), sp = Math.hypot(t.vx, t.vy, t.vz), ins = insetsFor(c, [t.vx / sp, t.vy / sp, t.vz / sp]);
      if (!c.edges.every((E, k) => E[0] * s + E[1] * w - E[2] >= ins[k])) end = "rim";
      else if (!capture(c, t, c.cor, 0.8).captured) end = "out";
    }
  }
  return { end, path: keepPath && Array.from(buf.subarray(0, 3 * (n + 1)), v => Math.round(v / IN * 100) / 100) };
}

/* The hood, speed and heading that still score with everything else dead on, found by flying them. */
function room(c, S, b) {
  const rpm = b.v / c.vPerRpm;
  const works = (dh, dr, dp) => shootOne(c, launch(c, S, b.alpha + dh * DEG, (rpm + dr) * c.vPerRpm, b.psi + dp * DEG, c.lead), {}, false).end === "in";
  const reach = (f, step, max) => {
    let ok = 0, bad = step;
    while (bad <= max && f(bad)) { ok = bad; bad += step; }
    if (bad > max) return max;
    for (let i = 0; i < 7; i++) { const m = (ok + bad) / 2; if (f(m)) ok = m; else bad = m; }
    return ok;
  };
  return works(0, 0, 0) && {
    hood: [reach(d => works(-d, 0, 0), 1, 15), reach(d => works(d, 0, 0), 1, 15)],
    rpm: [reach(d => works(0, -d, 0), 40, 1000), reach(d => works(0, d, 0), 40, 1000)],
    heading: [reach(d => works(0, 0, -d), 1, 15), reach(d => works(0, 0, d), 1, 15)],
  };
}

/* Twenty shots with every error drawn from its bell curve, spread evenly so they look the way twenty
   usually do. The same every time. */
const N = 20;
const NORMAL = [-1.96, -1.44, -1.15, -0.93, -0.76, -0.6, -0.45, -0.32, -0.19, -0.06, 0.06, 0.19, 0.32, 0.45, 0.6, 0.76, 0.93, 1.15, 1.44, 1.96];
function twenty(c, S, b) {
  let seed = 11;
  const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const deck = () => { const a = NORMAL.slice(); for (let i = N - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const d = Array.from({ length: 14 }, deck), e = c.err, share = c.ballSpeeds(b.v / c.vPerRpm);
  return NORMAL.map((_, i) => {
    const z = k => d[k][i], v = (b.v * share[i % c.balls] + z(0) * e.rpm * c.vPerRpm) * (1 + z(1) * e.spd);
    const R = { ...S, cx: S.cx + z(2) * e.pos + z(3) * e.field, cy: S.cy + z(4) * e.pos + z(5) * e.field };
    if (c.lead) { R.vrx += z(6) * e.vel; R.vry += z(7) * e.vel; R.om += z(8) * e.rot; R.cx += S.vrx * z(9) * e.time; R.cy += S.vry * z(9) * e.time; }
    else if (c.anyWay) { const a = 2 * Math.PI * (i + 0.5) / N; R.vrx = c.speed * Math.cos(a); R.vry = c.speed * Math.sin(a); R.om = i % 2 ? c.om : -c.om; }
    const L = launch(c, R, b.alpha + z(10) * e.hood, v, b.psi + z(11) * e.head + (c.lead ? c.om * z(9) * e.time : 0), c.moving);
    L.ez += z(9) * e.field;
    return shootOne(c, L, { drag: 1 + z(12) * e.aero, lift: 1 + z(13) * e.aero });
  });
}

/* Each kind of error's share of the spread toward the nearest edge, biggest first. */
function blame(c, b) {
  let edge = 0, least = Infinity;
  c.edges.forEach((E, k) => { const z = (E[0] * b.s + E[1] * b.w - E[2] - b.ins[k]) / b.edgeSpread[k]; if (z < least) { least = z; edge = k; } });
  const sum = {};
  let all = 0;
  for (const e of b.errors) { const v = e.m[edge] ** 2; sum[e.name] = (sum[e.name] || 0) + v; all += v; }
  return Object.entries(sum).map(([name, v]) => ({ name, share: all ? v / all : 0 })).sort((p, q) => q.share - p.share);
}
export const biggestError = (c, b) => blame(c, b)[0]?.name ?? null;

export function spotDetail(c, x, y, { quick = false } = {}) {
  const r = evalCell(c, x * IN, y * IN), out = { x, y, chance: r.chance, why: r.why }, b = r.best, S = r.S;
  if (!b) return out;
  const { L, tr } = b, rpm = b.v / c.vPerRpm, sp = Math.hypot(tr.vx, tr.vy, tr.vz);
  const main = shootOne(c, L);
  let turn = deg360(b.psi - Math.atan2(c.M0[1] - S.cy, c.M0[0] - S.cx));
  if (turn > 180) turn -= 360;
  Object.assign(out, {
    hood: b.deg, rpm, heading: deg360(b.psi), lead: turn, exit: [L.ex / IN, L.ey / IN, L.ez / IN],
    speed: b.v, spin: c.roll * b.v / c.re * 30 / Math.PI, dip: rpm * c.dip, back: refill(c, rpm),
    time: tr.t, apex: tr.apex / IN, distance: b.D / IN, entrySpeed: sp, entryAngle: Math.atan2(-tr.vz, Math.hypot(tr.vx, tr.vy)) / DEG,
    land: [b.s / IN, b.w / IN], each: b.each, wheel: c.ballSpeeds(rpm).map(k => k * rpm), hit: b.closest && b.closest.chance > 0.01 ? { what: b.closest.what, chance: b.closest.chance } : null,
    kept: b.kept, path: main.path, end: main.end, blame: blame(c, b),
  });
  if (!quick) { out.room = room(c, S, b); out.twenty = twenty(c, S, b); }
  return out;
}

/* Seconds until the wheel is back at its set speed after one ball. */
function refill(c, rpm) {
  let lo = 0, hi = 10;
  for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; if (c.after(rpm * (1 - c.dip), m, rpm) >= rpm - 1) hi = m; else lo = m; }
  return hi;
}

/* The inside of the CELL, for the replay: where the ball goes after it crosses the opening. */
export function insideTrace(c, x, y) {
  const b = evalCell(c, x * IN, y * IN).best;
  if (!b || !b.tr.crossed) return null;
  return capture(c, b.tr, c.cor, 0.8, true).trace.map(p => ({ t: b.tr.t + p.t, x: p.x / IN, y: p.y / IN, z: p.z / IN }));
}

/* The HIVES and the frame, in inches, for drawing. */
export function geometry(c) {
  const cells = c.cells.map(q => {
    const face = a => c.pent.map(([s, h]) => [q.px + s, q.py + a * q.u[1] + (h - q.drop) * q.w[1], q.pz + a * q.u[2] + (h - q.drop) * q.w[2]].map(v => v / IN));
    return { hive: q.hive, own: q.own, target: q.target, raised: q.raised, inner: face(q.a1), outer: face(q.a2) };
  });
  return { cells, bars: c.bars.map(b => b.map(v => v / IN)), mouth: c.M0.map(v => v / IN), side: c.sig };
}

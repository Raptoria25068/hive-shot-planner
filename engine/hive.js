/* The HIVEs as solids: where the raised opening is, how close a ball passes to everything else, and
   whether a ball that gets in stays in. SI units. */
import { IN, DEG, GRAV, HIVE, FIELD } from "./season.js";

/* The opening's five edges as [ns, nw, c], floor first; inside means ns*s + nw*w - c >= 0.
   s runs across the opening, w up it from the floor. */
function openingEdges(W, Hs, Hp) {
  const L = Math.hypot(W / 2, Hp - Hs), a = (Hp - Hs) / L, b = W / 2 / L;
  return [[0, 1, 0], [-1, 0, -W / 2], [1, 0, -W / 2], [-a, -b, -a * W / 2 - b * Hs], [a, -b, -a * W / 2 - b * Hs]];
}

export function buildHives(c, P) {
  const g = {};
  for (const k of Object.keys(HIVE)) g[k] = P[k] === undefined ? HIVE[k] : P[k];
  const lift = (P.hiveUp || 0) * IN, t = g.tilt * DEG, ct = Math.cos(t), st = Math.sin(t);
  const pz = g.pivotZ * IN + lift, a1 = g.cellGap / 2 * IN, a2 = a1 + g.cellDepth * IN;
  const drop = (pz + a2 * st - (g.mouthZ * IN + lift)) / ct;      // floor of a CELL below its arm's line
  const W = g.openW * IN, Hs = g.openShoulder * IN, Hp = Math.max(g.openPeak, g.openShoulder + 0.01) * IN;
  const mid = FIELD / 2 * IN, half = g.hiveSep / 2 * IN, tube = g.tubeR * IN;
  const pent = [[-W / 2, 0], [W / 2, 0], [W / 2, Hs], [0, Hp], [-W / 2, Hs]];
  Object.assign(c, { W, Hs, Hp, pent, edges: openingEdges(W, Hs, Hp), kr: (W / 2) / Math.hypot(W / 2, Hp - Hs), rim: g.rim * IN });
  const mine = P.raised === "far" ? 1 : -1, other = P.otherRaised === "same" ? mine : -mine;
  c.cells = []; c.bars = [];
  for (const [hive, x] of [["red", mid - half], ["blue", mid + half]]) {
    const own = hive === P.hive, sig = own ? mine : other;
    const w = [0, -sig * st, ct], up = [0, sig * ct, st], down = [0, -sig * ct, -st], hub = g.hubR * IN;
    for (const [u, raised] of [[up, true], [down, false]]) {
      const cell = { hive, raised, target: own && raised, own, px: x, py: mid, pz, u, w, a1, a2, drop };
      c.cells.push(cell);
      const under = a => [x, mid + a * u[1] - (drop + hub) * w[1], pz + a * u[2] - (drop + hub) * w[2]];
      c.bars.push([...under(a1), ...under(a2), hub]);
      if (cell.target) {
        c.tq = cell; c.sig = sig; c.sH = [1, 0, 0]; c.wH = w; c.nH = up;
        c.M0 = [x + a2 * up[0] - drop * w[0], mid + a2 * up[1] - drop * w[1], pz + a2 * up[2] - drop * w[2]];
      }
    }
    // The arm between the CELLS, then the frame's two legs on this side.
    c.bars.push([x, mid + a1 * down[1], pz + a1 * down[2], x, mid + a1 * up[1], pz + a1 * up[2], tube]);
    const foot = mid + Math.sign(x - mid) * g.frameW / 2 * IN, fd = g.frameD / 2 * IN;
    for (const s of [-1, 1]) c.bars.push([foot, mid + s * fd, 0, x, mid, pz, tube]);
  }
  c.bars.push([mid - half, mid, g.crossbarZ * IN + lift, mid + half, mid, g.crossbarZ * IN + lift, tube]);
  c.tubes = c.bars.map(([x, y, z, x2, y2, z2, r]) => { const len = Math.hypot(x2 - x, y2 - y, z2 - z); return { x, y, z, ux: (x2 - x) / len, uy: (y2 - y) / len, uz: (z2 - z) / len, len, r }; });
}

/* Direction from the nearest surface to the point last measured. */
export const near = { x: 0, y: 0, z: 0 };

/* Distance from a point to a CELL's outside, negative inside it. */
function cellDistance(c, q, x, y, z) {
  const rx = x - q.px, ry = y - q.py, rz = z - q.pz;
  const a = ry * q.u[1] + rz * q.u[2], h = ry * q.w[1] + rz * q.w[2] + q.drop, s = rx;
  const along = a > q.a2 ? a - q.a2 : a < q.a1 ? a - q.a1 : 0;      // signed, past either end
  const P = c.pent, E = c.edges;
  let inside = true, best = Infinity, bs = 0, bh = 0, dep = -Infinity, de = 0;
  for (let e = 0; e < 5; e++) { const d = -(E[e][0] * s + E[e][1] * h - E[e][2]); if (d > 0) inside = false; if (d > dep) { dep = d; de = e; } }
  if (inside) { best = -dep; bs = -E[de][0]; bh = -E[de][1]; }
  else {
    for (let e = 0; e < 5; e++) {
      const p = P[e], n = P[(e + 1) % 5], ds = n[0] - p[0], dh = n[1] - p[1];
      let u = ((s - p[0]) * ds + (h - p[1]) * dh) / (ds * ds + dh * dh); u = u < 0 ? 0 : u > 1 ? 1 : u;
      const es = s - p[0] - u * ds, eh = h - p[1] - u * dh, d = es * es + eh * eh;
      if (d < best) { best = d; bs = es; bh = eh; }
    }
    best = Math.sqrt(best); bs /= best || 1; bh /= best || 1;
  }
  let d2 = inside ? -best : best;
  d2 -= c.rim;
  let ns = bs, nh = bh, na = 0, dist = d2;
  if (along !== 0) {
    // In front of the target's opening only the rim is solid, not the hole.
    const hole = q.target && inside && along > 0, m = hole ? best : Math.max(d2, 0);
    if (hole) { bs = -bs; bh = -bh; }
    const D = Math.sqrt(m * m + along * along);
    na = along / D; ns = bs * m / D; nh = bh * m / D; dist = D;
  } else if (inside) {
    const back = q.a1 - a, front = a - q.a2, end = Math.max(back, front);
    if (end > d2) { dist = end; ns = nh = 0; na = back > front ? -1 : 1; }
  }
  near.x = ns; near.y = na * q.u[1] + nh * q.w[1]; near.z = na * q.u[2] + nh * q.w[2];
  return dist;
}
/* The same for the closest of several round tubes with flat ends. */
function tubeDistance(tubes, x, y, z) {
  let best = Infinity, of = null, way = 0;
  for (const b of tubes) {
    const px = x - b.x, py = y - b.y, pz = z - b.z, a = px * b.ux + py * b.uy + pz * b.uz;
    const side = Math.sqrt(Math.max(px * px + py * py + pz * pz - a * a, 0)) - b.r, past = a > b.len ? a - b.len : a < 0 ? a : 0;
    const D = past ? Math.sqrt((side > 0 ? side * side : 0) + past * past) : side;
    if (D < best) { best = D; of = b; way = a; }
  }
  const px = x - of.x - way * of.ux, py = y - of.y - way * of.uy, pz = z - of.z - way * of.uz, d = Math.sqrt(px * px + py * py + pz * pz) || 1e-9;
  const past = way > of.len ? way - of.len : way < 0 ? way : 0, k = (past ? Math.max(d - of.r, 0) / best : 1) / d, e = past / (best || 1);
  near.x = px * k + of.ux * e; near.y = py * k + of.uy * e; near.z = pz * k + of.uz * e;
  return best;
}

/* The ball's closest pass to one solid along a recorded path of n steps, less its radius: below zero is
   a hit. Steps too far away to matter are skipped. A ball coming in at the target's opening doesn't
   count here, since the rim is judged on its own. One on its way up past the front does. Returns { gap, at (step), f, nx, ny, nz } or null. */
export function closestPass(c, solid, path, n, quick = true) {
  const cell = solid.u ? solid : null, measure = (x, y, z) => cell ? cellDistance(c, cell, x, y, z) : tubeDistance(solid, x, y, z);
  const coming = j => cell && cell.target && (path[j + 4] - path[j + 1]) * cell.u[1] + (path[j + 5] - path[j + 2]) * cell.u[2] <= 0;
  const front = (y, z) => (y - cell.py) * cell.u[1] + (z - cell.pz) * cell.u[2] >= cell.a2 - 1e-9;
  let best = null, gap = Infinity, free = 0, cap = Infinity;
  // A few points along the way first: anything farther off than the closest of them isn't worth a closer look.
  for (let i = 3; quick && i <= n; i += 4) {
    const j = 3 * i, y = path[j + 1], z = path[j + 2];
    if (!(coming(j - 3) && front(y, z))) cap = Math.min(cap, measure(path[j], y, z) - c.r + 1e-9);
  }
  for (let i = 0; i < n; i++) {
    const j = 3 * i, x = path[j], y = path[j + 1], z = path[j + 2], dx = path[j + 3] - x, dy = path[j + 4] - y, dz = path[j + 5] - z;
    const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (free > len) { free -= len; continue; }
    free = 0;
    const parts = Math.max(1, Math.ceil(len / (c.r / 3))), inward = coming(j);
    for (let k = i === 0 ? 0 : 1; k <= parts; k++) {
      const f = k / parts, qx = x + f * dx, qy = y + f * dy, qz = z + f * dz;
      const d = measure(qx, qy, qz) - c.r;
      if (d < gap && !(inward && front(qy, qz))) { gap = d; best = { gap, at: i, f, nx: near.x, ny: near.y, nz: near.z }; }
      const least = Math.min(gap, cap);
      if (d - least > len) { free = d - least - (1 - f) * len; break; }
    }
  }
  // Distance can jump where a tube ends, and what was skipped may have mattered.
  return gap > cap ? closestPass(c, solid, path, n, false) : best;
}

/* How far along the path, in steps, the ball first touches anything, or null if it never does. The closest
   pass is no use for that: by then the ball is deep inside what it hit. */
const piece = new Float64Array(6);
export function firstTouch(c, path, n) {
  const hits = (p, k) => c.solids.some(([, solid]) => closestPass(c, solid, p, k)?.gap < 0);
  if (!hits(path, n)) return null;
  // A path that hits something still does when it goes on longer, so halve down to the step, then within it.
  let lo = 0, hi = n;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (hits(path, m)) hi = m; else lo = m; }
  let clear = 0, touching = 1;
  for (let i = 0; i < 10; i++) {
    const f = (clear + touching) / 2;
    for (let k = 0; k < 3; k++) { piece[k] = path[3 * lo + k]; piece[k + 3] = piece[k] + f * (path[3 * lo + 3 + k] - piece[k]); }
    if (hits(piece, 1)) touching = f; else clear = f;
  }
  return lo + clear;
}

/* ---------- after a hit ---------- */
/* One hit on a surface facing n. The ball keeps `e` of its speed into it. Friction works against the slip
   where they touch, so it changes speed along the surface and spin together: backspin checks the ball,
   topspin kicks it on. `mu` is their friction. Both balls are hollow, and for a thin shell 2/5 of the slip speed stops all slip.
   b: { p, v, w }, place, speed and spin, 3 numbers each. Returns the speed it hit with, or 0. */
export function bounce(b, n0, n1, n2, r, e, mu) {
  const v = b.v, w = b.w, vn = v[0] * n0 + v[1] * n1 + v[2] * n2;
  if (vn >= 0) return 0;
  const u0 = v[0] - vn * n0 - r * (w[1] * n2 - w[2] * n1), u1 = v[1] - vn * n1 - r * (w[2] * n0 - w[0] * n2), u2 = v[2] - vn * n2 - r * (w[0] * n1 - w[1] * n0);
  const slip = Math.sqrt(u0 * u0 + u1 * u1 + u2 * u2), k = slip > 1e-9 ? -Math.min(0.4 * slip, -mu * (1 + e) * vn) / slip : 0;
  const j0 = k * u0, j1 = k * u1, j2 = k * u2, back = (1 + e) * vn, t = -1.5 / r;
  v[0] += j0 - back * n0; v[1] += j1 - back * n1; v[2] += j2 - back * n2;
  w[0] += t * (n1 * j2 - n2 * j1); w[1] += t * (n2 * j0 - n0 * j2); w[2] += t * (n0 * j1 - n1 * j0);
  return -vn;
}

/* The raised CELL's own directions: across the opening, out along its arm, up from its floor. On the
   audience side they are a mirror image of the field's, which turns spin around. */
const turn = (q, a) => [a[0], a[1] * q.u[1] + a[2] * q.u[2], a[1] * q.w[1] + a[2] * q.w[2]];
const unturn = (q, a) => [a[0], a[1] * q.u[1] + a[2] * q.w[1], a[1] * q.u[2] + a[2] * q.w[2]];
const flip = (c, a) => a.map(x => x * c.sig);
export function toCell(c, b) {
  const q = c.tq, p = turn(q, [b.p[0] - q.px, b.p[1] - q.py, b.p[2] - q.pz]);
  p[2] += q.drop;
  return { p, v: turn(q, b.v), w: flip(c, turn(q, b.w)) };
}
export function fromCell(c, b) {
  const q = c.tq, p = unturn(q, [b.p[0], b.p[1], b.p[2] - q.drop]);
  return { p: [p[0] + q.px, p[1] + q.py, p[2] + q.pz], v: unturn(q, b.v), w: unturn(q, flip(c, b.w)) };
}

const HIT = 0.25;       // slower than this is rolling, not a bounce
/* Keeps a ball inside the CELL's panels, bouncing off any it has reached. Returns how many it hit. */
export function insidePanels(c, b, e, mu = c.mu) {
  const R = c.r, E = c.edges, p = b.p, back = c.tq.a1 + R;
  let hits = 0;
  for (let k = 0; k < 5; k++) {
    const n0 = E[k][0], n2 = E[k][1], pen = n0 * p[0] + n2 * p[2] - E[k][2] - R;
    if (pen >= 0) continue;
    p[0] -= pen * n0; p[2] -= pen * n2;
    if (bounce(b, n0, 0, n2, R, e, mu) > HIT) hits++;
  }
  if (p[1] < back) { p[1] = back; if (bounce(b, 0, 1, 0, R, e, mu) > HIT) hits++; }
  return hits;
}

/* How many steps a ball in the air has before it could touch a panel or leave. */
function clearSteps(c, p, v, ga, gh, dt) {
  const E = c.edges, R = c.r, p0 = p[0], p2 = p[2], v0 = v[0], v2 = v[2];
  let first = meet(p[1] - c.tq.a1 - R, v[1], ga, dt, 1);
  for (let k = 0; first >= 2 * dt && k < 5; k++) { const e = E[k]; first = meet(e[0] * p0 + e[1] * p2 - e[2] - R, e[0] * v0 + e[1] * v2, e[1] * gh, dt, first); }
  if (first >= 2 * dt) first = meet(c.tq.a2 + R - p[1], -v[1], -ga, dt, first);
  return Math.max(Math.floor(first / dt) - 1, 0);
}
/* When d + s t + g t² / 2 gets to zero, or `first` if that's sooner. */
function meet(d, s, g, dt, first) {
  s += g * dt / 2;
  if (d <= 0) return 0;
  const q = s * s - 2 * g * d;
  if (q < 0 || (s >= 0 && g >= 0)) return first;
  const t = 2 * d / (Math.sqrt(q) - s);
  return t > 0 && t < first ? t : first;
}

/* Bounces around inside the raised CELL until the ball settles or climbs back out of the opening.
   tr: where it crossed the opening, with its speed and spin. */
export function capture(c, tr, e, wantTrace, mu = c.mu) {
  const q = c.tq, R = c.r, dt = 0.001, trace = wantTrace ? [] : null, b = toCell(c, { p: [tr.x, tr.y, tr.z], v: [tr.vx, tr.vy, tr.vz], w: [tr.wx || 0, tr.wy || 0, tr.wz || 0] });
  const { p, v, w } = b, ga = -GRAV * q.u[2], gh = -GRAV * q.w[2];
  // Half its speed squared, with the part held in its spin.
  const energy = () => (v[0] * v[0] + v[1] * v[1] + v[2] * v[2]) / 2 + R * R * (w[0] * w[0] + w[1] * w[1] + w[2] * w[2]) / 3;
  const note = t => { if (trace) { const [x, y, z] = fromCell(c, b).p; trace.push({ t, x, y, z, energy: energy() + GRAV * z }); } };
  let bounces = 0, still = 0;
  // Along the floor is the lowest way out. A ball without the energy to climb it is in for good.
  const out = -((q.a2 + R) * ga + R * gh);
  // Nor can spin push one that has stopped bouncing up the sloped floor, unless the grip beats the slope. It
  // coasts up at worst, or runs down to the back, bounces off that and coasts up from there.
  const up = -ga + mu * gh, down = -ga - mu * gh, long = q.a2 + R, back = q.a1 + R;
  const stuck = () => {
    if (up <= 0 || p[2] > R + 1e-9 || v[2] > HIT) return false;
    const s = Math.abs(v[1]) + mu * (1 + e) * Math.abs(v[0]), k = s * s / 2;
    return k < 0.8 * up * (long - p[1]) && e * e * (k + down * (p[1] - back)) < 0.8 * up * (long - back);
  };
  note(0);
  for (let t = dt; t < 2.5; t += dt) {
    // Nothing happens in the air, so all of those steps are taken at once.
    const n = trace ? 0 : clearSteps(c, p, v, ga, gh, dt);
    if (n > 1) { const f = n * (n + 1) / 2 * dt * dt; p[0] += n * dt * v[0]; p[1] += n * dt * v[1] + f * ga; p[2] += n * dt * v[2] + f * gh; v[1] += n * dt * ga; v[2] += n * dt * gh; t += (n - 1) * dt; still = 0; continue; }
    v[1] += ga * dt; v[2] += gh * dt; p[0] += v[0] * dt; p[1] += v[1] * dt; p[2] += v[2] * dt;
    bounces += insidePanels(c, b, e, mu);
    note(t);
    if (!trace && (energy() - p[1] * ga - p[2] * gh < out || stuck())) return { captured: true, bounces, t, trace };
    if (p[1] > q.a2 + R) return { captured: false, bounces, t, trace };
    still = energy() < 0.015 ? still + 1 : 0;
    if (still > 60) return { captured: true, bounces, t, trace };
  }
  return { captured: true, bounces, t: 2.5, trace };
}

/* Bounces a ball off the outside of the HIVES and the frame. */
export function offSolids(c, b, e) {
  for (const [, solid] of c.solids) {
    const [x, y, z] = b.p, d = (solid.u ? cellDistance(c, solid, x, y, z) : tubeDistance(solid, x, y, z)) - c.r;
    if (d >= 0) continue;
    const { x: n0, y: n1, z: n2 } = near;
    b.p[0] -= d * n0; b.p[1] -= d * n1; b.p[2] -= d * n2;
    bounce(b, n0, n1, n2, c.r, e, c.mu);
  }
}

/* Bounces a ball off the robot, a box standing on the tiles. bot: { x, y, turn, half, top }. */
export function offRobot(c, b, e, bot) {
  const { p } = b, r = c.r, k = Math.cos(bot.turn), m = Math.sin(bot.turn), dx = p[0] - bot.x, dy = p[1] - bot.y;
  const at = [dx * k + dy * m, dy * k - dx * m, p[2]], lim = v => Math.min(Math.max(v, -bot.half), bot.half);
  const out = [at[0] - lim(at[0]), at[1] - lim(at[1]), Math.max(at[2] - bot.top, 0)], far = Math.hypot(...out);
  if (far >= r) return;
  let n, d = far - r;
  if (far > 1e-9) n = out.map(v => v / far);
  else {
    // Its middle got in: out through the nearest side, or the top.
    const deep = [bot.half - Math.abs(at[0]), bot.half - Math.abs(at[1]), bot.top - at[2]], i = deep.indexOf(Math.min(...deep));
    n = [0, 0, 0]; n[i] = i < 2 ? Math.sign(at[i]) || 1 : 1; d = -deep[i] - r;
  }
  const n0 = n[0] * k - n[1] * m, n1 = n[0] * m + n[1] * k, n2 = n[2];
  p[0] -= d * n0; p[1] -= d * n1; p[2] -= d * n2;
  bounce(b, n0, n1, n2, r, e, c.mu);
}
